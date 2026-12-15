"""Train an offline isolated-gloss classifier on AEC and optional DGI156 clips."""

import argparse
from collections import Counter
import csv
import io
import json
from pathlib import Path, PurePosixPath
import pickle
import pickletools
import re
import subprocess
import tarfile
from tempfile import NamedTemporaryFile
import unicodedata

import numpy as np


GLOSSES = ("bien", "cómo", "no", "sí", "tú", "ver", "yo")
FRAMES = 12
POSE_POINTS = (0, 11, 12, 13, 14, 15, 16)
POINT_COUNT = len(POSE_POINTS) + 42
MAX_PICKLE_BYTES = 8 * 1024 * 1024
DATA_OPCODES = {
    "PROTO", "FRAME", "STOP", "MARK", "MEMOIZE", "BINGET", "LONG_BINGET",
    "EMPTY_DICT", "SETITEM", "SETITEMS", "EMPTY_LIST", "APPEND", "APPENDS",
    "SHORT_BINUNICODE", "BINUNICODE", "BINFLOAT", "BININT", "BININT1", "BININT2",
    "NONE", "NEWTRUE", "NEWFALSE",
}


class DataOnlyUnpickler(pickle.Unpickler):
    def find_class(self, module, name):
        raise pickle.UnpicklingError("Objects and functions are not allowed")

    def persistent_load(self, identifier):
        raise pickle.UnpicklingError("Persistent references are not allowed")


def decode_frames(data):
    # AEC stores only Python containers and numbers. Reject executable opcodes
    # before handing the byte stream to the restricted unpickler.
    try:
        for opcode, _, _ in pickletools.genops(data):
            if opcode.name not in DATA_OPCODES:
                raise ValueError(f"Unsupported pickle opcode: {opcode.name}")
        frames = DataOnlyUnpickler(io.BytesIO(data)).load()
    except (pickle.UnpicklingError, IndexError, OverflowError) as error:
        raise ValueError("Invalid AEC keypoint serialization") from error
    if not isinstance(frames, list) or not frames:
        raise ValueError("Expected a nonempty list of frames")
    return frames


def coordinates(frame, part, count):
    if not isinstance(frame, dict):
        raise ValueError("Expected a dictionary of keypoint groups")
    group = frame.get(part)
    if not group:
        return np.full((count, 2), np.nan)
    if not isinstance(group, dict):
        raise ValueError(f"Invalid {part} keypoint group")
    try:
        xy = np.asarray([group["x"], group["y"]], dtype=float).T
    except (KeyError, TypeError, ValueError) as error:
        raise ValueError(f"Invalid {part} coordinates") from error
    if xy.shape != (count, 2):
        raise ValueError(f"Unexpected {part} landmark count")
    visible = np.isfinite(xy).all(axis=1) & (xy != 0).any(axis=1)
    return np.where(visible[:, None], xy, np.nan)


def temporal_features(frames):
    points = np.stack([
        np.concatenate([
            coordinates(frame, "pose", 33)[list(POSE_POINTS)],
            coordinates(frame, "left_hand", 21),
            coordinates(frame, "right_hand", 21),
        ])
        for frame in frames
    ])
    shoulders = points[:, 1:3]
    shoulder_width = np.linalg.norm(shoulders[:, 1] - shoulders[:, 0], axis=1)
    valid_shoulders = np.isfinite(shoulder_width) & (shoulder_width > 0.001)
    if len(points) < 2 or not valid_shoulders.any() or not np.isfinite(points[:, 7:]).any():
        return None

    scale = np.median(shoulder_width[valid_shoulders])
    center = np.median(shoulders[valid_shoulders].mean(axis=1), axis=0)
    points = (points - center) / scale
    # Keep relative order while allowing clips performed at different speeds.
    # Nearest-frame sampling preserves the observed missing-landmark mask.
    indices = np.rint(np.linspace(0, len(points) - 1, FRAMES)).astype(int)
    points = points[indices]
    visible = np.isfinite(points).all(axis=2)
    features = np.concatenate([np.where(visible[..., None], points, 0), visible[..., None]], axis=2)
    return features.reshape(-1)


def read_features(archive, member):
    if not 0 < member.size <= MAX_PICKLE_BYTES:
        raise ValueError(f"Unexpected keypoint file size: {member.name}")
    with archive.extractfile(member) as member_file:
        return temporal_features(decode_frames(member_file.read()))


def load_examples(index_path, archive_path, glosses):
    index = json.loads(index_path.read_text(encoding="utf-8"))
    references = {}
    for entry in index.values():
        for row in entry["instances"]:
            group = row["source_video_name"]
            filename = PurePosixPath(row["keypoints_path"]).name
            archive_name = f"Keypoints/pkl/{group}/{filename}"
            if archive_name in references:
                raise ValueError(f"Duplicate index key: {archive_name}")
            references[archive_name] = (entry["gloss"], group)

    inventory = Counter(indexed_clips=len(references), indexed_glosses=len(index))
    examples = []
    seen = set()
    # libarchive reads the RAR and streams PAX to Python. No member is
    # extracted to disk and archive filenames are never used as local paths.
    command = ["tar", "-cf", "-", "--format=pax", f"@{archive_path}"]
    with subprocess.Popen(command, stdout=subprocess.PIPE) as tar_process:
        try:
            with tarfile.open(fileobj=tar_process.stdout, mode="r|") as archive:
                for member in archive:
                    if not member.isfile() or member.name not in references:
                        continue
                    if member.name in seen:
                        raise ValueError(f"Duplicate archive key: {member.name}")
                    seen.add(member.name)
                    label, group = references[member.name]
                    if label not in glosses:
                        continue
                    features = read_features(archive, member)
                    if features is None:
                        inventory["selected_clips_without_usable_pose_or_hands"] += 1
                        continue
                    examples.append((features, label, group))
            # Consume any bytes that follow the TAR end marker before waiting.
            while tar_process.stdout.read(65536):
                pass
        except BaseException:
            tar_process.kill()
            raise
        if tar_process.wait() != 0:
            raise RuntimeError("Could not read the archive with libarchive tar (bsdtar)")

    inventory["matched_clips"] = len(seen)
    inventory["missing_clips"] = len(references) - len(seen)
    inventory["selected_missing_clips"] = sum(
        label in glosses and name not in seen for name, (label, _) in references.items()
    )
    return examples, dict(inventory)


def normalized_label(label):
    return unicodedata.normalize("NFC", label.strip().casefold())


def recording_key(name):
    return re.sub(r"[^\w]+", "_", name).strip("_")


def load_dgi(folder, glosses):
    labels = {normalized_label(label): label for label in glosses}
    with (folder / "recordings.tab").open(encoding="utf-8-sig", newline="") as table:
        participants = {}
        recordings = {}
        for row in csv.DictReader(table, delimiter="\t"):
            recording = recording_key(row["Nombre Video"])
            participant = row["Participante"].strip()
            if not participant or recording in recordings:
                raise ValueError("Missing participant or duplicate recording in DGI156 metadata")
            # Only the group number appears in model reports.
            recordings[recording] = participants.setdefault(participant, len(participants) + 1)

    annotations = Counter()
    with tarfile.open(folder / "SRT.tar") as archive:
        for member in archive:
            path = PurePosixPath(member.name)
            if not member.isfile() or path.parent.name != "SRT_SEGMENTED_SIGN" or path.suffix != ".srt":
                continue
            with archive.extractfile(member) as subtitles:
                text = subtitles.read().decode("utf-8-sig")
            for block in re.split(r"\n\s*\n", text):
                lines = block.splitlines()
                if len(lines) >= 3 and "-->" in lines[1]:
                    label = normalized_label(" ".join(lines[2:]))
                    if label in labels:
                        annotations[recording_key(path.stem), label] += 1

    clips = Counter()
    examples = []
    with tarfile.open(folder / "Keypoints.tar") as archive:
        for member in archive:
            path = PurePosixPath(member.name)
            if not member.isfile() or path.suffix != ".pkl":
                continue
            stem, separator, instance = path.stem.rpartition("_")
            label = normalized_label(stem)
            if not separator or not instance.isdecimal() or label not in labels:
                continue
            recording = path.parent.name
            if recording not in recordings:
                raise ValueError(f"DGI156 recording missing participant metadata: {recording}")
            clips[recording, label] += 1
            features = read_features(archive, member)
            if features is not None:
                examples.append((features, labels[label], f"dgi-{recordings[recording]:02d}"))
    if clips - annotations:
        raise ValueError("DGI156 has more clips than matching annotations for a recording and gloss")
    return examples, {
        "recordings": len(recordings),
        "participants": len(participants),
        "matching_annotations": sum(annotations.values()),
        "matching_clips": sum(clips.values()),
        "usable_clips": len(examples),
    }


def fit(x, y, class_count):
    center = x.mean(axis=0)
    scale = np.maximum(x.std(axis=0), 0.1)
    normalized = (x - center) / scale
    targets = np.eye(class_count)[y]
    counts = np.bincount(y, minlength=class_count)
    sample_weights = np.sqrt(len(y) / (class_count * counts[y]))
    target_center = np.average(targets, axis=0, weights=sample_weights ** 2)
    feature_center = np.average(normalized, axis=0, weights=sample_weights ** 2)
    weighted = (normalized - feature_center) * sample_weights[:, None]
    dual = weighted @ weighted.T + np.eye(len(y)) * 25.0
    weights = weighted.T @ np.linalg.solve(dual, (targets - target_center) * sample_weights[:, None])
    bias = target_center - feature_center @ weights
    return center, scale, weights, bias


def predict(x, model):
    center, scale, weights, bias = model
    return np.argmax(((x - center) / scale) @ weights + bias, axis=1)


def metrics(expected, predicted, glosses):
    matrix = np.zeros((len(glosses), len(glosses)), dtype=int)
    np.add.at(matrix, (expected, predicted), 1)
    correct = matrix.diagonal()
    support = matrix.sum(axis=1)
    denominator = support + matrix.sum(axis=0)
    f1 = np.divide(2 * correct, denominator, out=np.zeros(len(glosses)), where=denominator != 0)
    return {
        "samples": int(support.sum()),
        "accuracy": float(correct.sum() / support.sum()),
        "macro_f1": float(f1.mean()),
        "per_gloss": {
            label: {"samples": int(support[i]), "correct": int(correct[i]), "f1": float(f1[i])}
            for i, label in enumerate(glosses)
        },
        "confusion_matrix": matrix.tolist(),
    }


def train(examples, glosses):
    if not examples:
        raise ValueError("No usable clips match the requested glosses")
    features, labels, groups = zip(*examples)
    x = np.asarray(features)
    y = np.asarray([glosses.index(label) for label in labels])
    group_array = np.asarray(groups)
    group_names = sorted(set(groups))
    if len(group_names) < 2:
        raise ValueError("At least two source recordings are needed")
    class_count = len(glosses)
    predictions = np.empty(len(y), dtype=int)
    folds = {}
    for group in group_names:
        test = group_array == group
        missing = [label for i, label in enumerate(glosses) if not np.any(y[test] == i)]
        if missing:
            raise ValueError(f"Recording {group} has no usable clips for: {', '.join(missing)}")
        predictions[test] = predict(x[test], fit(x[~test], y[~test], class_count))
        folds[group] = {"training_samples": int((~test).sum()), **metrics(y[test], predictions[test], glosses)}
    return fit(x, y, class_count), {
        "split": "leave_one_source_recording_out",
        "folds": folds,
        "aggregate": metrics(y, predictions, glosses),
    }


def evaluate_dgi(aec, dgi, glosses):
    if len({group for _, _, group in dgi}) < 2:
        raise ValueError("At least two DGI156 participants with usable clips are needed")
    features, labels, groups = zip(*(aec + dgi))
    x = np.asarray(features)
    y = np.asarray([glosses.index(label) for label in labels])
    group_array = np.asarray(groups)
    class_count = len(glosses)
    dgi_slice = slice(len(aec), None)
    baseline = predict(x[dgi_slice], fit(x[:len(aec)], y[:len(aec)], class_count))
    predictions = np.empty(len(y), dtype=int)
    participants = {}
    for group in sorted(set(groups[dgi_slice])):
        test = group_array == group
        predictions[test] = predict(x[test], fit(x[~test], y[~test], class_count))
        participants[group] = {
            "samples": int(test.sum()),
            "correct": int(np.count_nonzero(y[test] == predictions[test])),
        }
    return fit(x, y, class_count), {
        "aec_only": metrics(y[dgi_slice], baseline, glosses),
        "aec_plus_dgi": metrics(y[dgi_slice], predictions[dgi_slice], glosses),
        "split": "leave_one_dgi_participant_out_with_aec_in_training",
        "participants": participants,
    }


def save_json(path, data):
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as file:
        temp_path = Path(file.name)
        json.dump(data, file, ensure_ascii=False, allow_nan=False, indent=2)
        file.write("\n")
    temp_path.replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--index", type=Path, default=Path("datasets/XXXX_LSP_peru1235_dict.json"))
    parser.add_argument("--keypoints", type=Path, default=Path("datasets/XXXX_LSP_peru1235_keypoints.rar"))
    parser.add_argument("--output", type=Path, help="Output folder for model.json and report.json")
    parser.add_argument("--dgi", type=Path, help="Folder containing PUCP-DGI156 TAR files and recordings.tab")
    parser.add_argument("--glosses", nargs="+", default=GLOSSES)
    args = parser.parse_args()
    glosses = tuple(args.glosses)
    if len(set(glosses)) != len(glosses) or len(glosses) < 2:
        parser.error("Specify at least two distinct glosses")
    try:
        examples, inventory = load_examples(args.index, args.keypoints, set(glosses))
        model, report = train(examples, glosses)
        dataset = "PeruSIL Aprendo En Casa 2020"
        if args.dgi:
            dgi, dgi_inventory = load_dgi(args.dgi, glosses)
            model, dgi_report = evaluate_dgi(examples, dgi, glosses)
            report["dgi"] = {"inventory": dgi_inventory, **dgi_report}
            dataset += " + PUCP-DGI156"
    except (OSError, KeyError, ValueError, RuntimeError, tarfile.TarError) as error:
        parser.exit(1, f"{error}\n")

    output = args.output or Path("datasets/lsp-pilot" if args.dgi else "datasets/lsp-baseline")
    output.mkdir(parents=True, exist_ok=True)
    center, scale, weights, bias = model
    save_json(output / "model.json", {
        "version": 1,
        "dataset": dataset,
        "type": "multiclass_ridge",
        "glosses": glosses,
        "preprocessing": {
            "frames": FRAMES,
            "pose_indices": POSE_POINTS,
            "point_count": POINT_COUNT,
            "point_groups": ["pose", "left_hand", "right_hand"],
            "point_features": ["x", "y", "visible"],
            "normalization": "clip_median_shoulder_center_and_width",
        },
        "center": center.tolist(),
        "scale": scale.tolist(),
        "weights": weights.tolist(),
        "bias": bias.tolist(),
    })
    save_json(output / "report.json", {"glosses": glosses, "inventory": inventory, **report})
    summary = report["aggregate"]
    print(f"AEC: {summary['samples']} clips | accuracy {summary['accuracy']:.1%} | macro F1 {summary['macro_f1']:.3f}")
    if args.dgi:
        summary = report["dgi"]["aec_plus_dgi"]
        print(f"DGI156: {summary['samples']} clips | accuracy {summary['accuracy']:.1%} | macro F1 {summary['macro_f1']:.3f}")
    print(f"Model and report: {output}")


if __name__ == "__main__":
    main()
