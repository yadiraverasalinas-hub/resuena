"""Train an offline isolated-gloss classifier on AEC and optional DGI156 clips."""

import argparse
from collections import Counter
import csv
import hashlib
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


def load_dgi(folder, glosses, include_unknown=False):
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
                    if label in labels or include_unknown:
                        annotations[recording_key(path.stem), label] += 1

    clips = Counter()
    examples = []
    unknown = []
    with tarfile.open(folder / "Keypoints.tar") as archive:
        for member in archive:
            path = PurePosixPath(member.name)
            if not member.isfile() or path.suffix != ".pkl":
                continue
            stem, separator, instance = path.stem.rpartition("_")
            label = normalized_label(stem)
            if not separator or not instance.isdecimal():
                continue
            recording = path.parent.name
            is_known = label in labels
            if not is_known:
                # Sample actual annotated signs outside the vocabulary, with
                # reproducible selection independent of archive member order.
                if not include_unknown or not annotations[recording, label] or not label.isalpha():
                    continue
                if hashlib.sha256(path.as_posix().encode()).digest()[0] >= 32:
                    continue
            if recording not in recordings:
                raise ValueError(f"DGI156 recording missing participant metadata: {recording}")
            if is_known:
                clips[recording, label] += 1
            features = read_features(archive, member)
            if features is not None:
                group = f"dgi-{recordings[recording]:02d}"
                if is_known:
                    examples.append((features, labels[label], group))
                else:
                    unknown.append((features, group))
    if clips - annotations:
        raise ValueError("DGI156 has more clips than matching annotations for a recording and gloss")
    return examples, {
        "recordings": len(recordings),
        "participants": len(participants),
        "matching_annotations": sum(count for (_, label), count in annotations.items() if label in labels),
        "matching_clips": sum(clips.values()),
        "usable_clips": len(examples),
    }, unknown


def fit(x, y, class_count, regularization=25, balance_power=1):
    center = x.mean(axis=0)
    scale = np.maximum(x.std(axis=0), 0.1)
    normalized = (x - center) / scale
    targets = np.eye(class_count)[y]
    counts = np.bincount(y, minlength=class_count)
    balance = 1 / counts[y] ** balance_power
    sample_weights = np.sqrt(balance / balance.mean())
    target_center = np.average(targets, axis=0, weights=sample_weights ** 2)
    feature_center = np.average(normalized, axis=0, weights=sample_weights ** 2)
    weighted = (normalized - feature_center) * sample_weights[:, None]
    dual = weighted @ weighted.T + np.eye(len(y)) * regularization
    weights = weighted.T @ np.linalg.solve(dual, (targets - target_center) * sample_weights[:, None])
    bias = target_center - feature_center @ weights
    return center, scale, weights, bias


def score(x, model):
    center, scale, weights, bias = model
    return ((x - center) / scale) @ weights + bias


def predict(x, model):
    return np.argmax(score(x, model), axis=1)


def hand_shape_features(x):
    frames = x.reshape(-1, FRAMES, POINT_COUNT, 3)
    shapes = []
    for start in (len(POSE_POINTS), len(POSE_POINTS) + 21):
        hand = frames[:, :, start:start + 21]
        wrist = hand[:, :, :1]
        relative = (hand[..., :2] - wrist[..., :2]) * hand[..., 2:] * wrist[..., 2:]
        palm = np.linalg.norm(relative[:, :, 9], axis=-1)
        shapes.append(np.clip(relative / np.maximum(palm[..., None, None], 0.035), -3, 3))
    enriched = np.concatenate([x.reshape(-1, FRAMES, POINT_COUNT * 3),
                               *(shape.reshape(-1, FRAMES, 42) for shape in shapes)], axis=2)
    return enriched.reshape(len(x), 3, FRAMES // 3, -1).mean(axis=2).reshape(len(x), -1)


def margins(scores):
    top = np.sort(scores, axis=1)[:, -2:]
    return top[:, 1] - top[:, 0]


def evaluate_enhanced(aec, dgi, unknown, glosses):
    if not unknown:
        raise ValueError("No annotated out-of-vocabulary clips for rejection calibration")
    features, labels, groups = zip(*(aec + dgi))
    unknown_features, unknown_groups = zip(*unknown)
    x = hand_shape_features(np.asarray(features))
    outside = hand_shape_features(np.asarray(unknown_features))
    y = np.asarray([glosses.index(label) for label in labels])
    groups = np.asarray(groups)
    unknown_groups = np.asarray(unknown_groups)
    aec_slice = np.arange(len(aec) + len(dgi)) < len(aec)
    dgi_groups = np.unique(np.concatenate([groups[~aec_slice], unknown_groups]))

    def train_subset(training):
        return fit(x[training], y[training], len(glosses), regularization=35, balance_power=0.5)

    def calibrate(eligible):
        # Score unknown signs only with classifiers that never saw their
        # participant. The outer test participant is absent from all four folds.
        calibration = []
        for fold in range(4):
            held_out = eligible[fold::4]
            test = np.isin(unknown_groups, held_out)
            if test.any():
                training = aec_slice | np.isin(groups, np.setdiff1d(eligible, held_out))
                calibration.extend(margins(score(outside[test], train_subset(training))))
        if not calibration:
            raise ValueError("Cannot calibrate rejection without grouped unknown clips")
        return float(np.quantile(calibration, 0.8, method="higher"))

    predictions = np.empty(len(y), dtype=int)
    accepted = np.zeros(len(y), dtype=bool)
    unknown_accepted = 0
    for group in dgi_groups:
        test = groups == group
        unknown_test = unknown_groups == group
        model = train_subset(~test)
        threshold = calibrate(dgi_groups[dgi_groups != group])
        scores = score(x[test], model)
        predictions[test] = scores.argmax(axis=1)
        accepted[test] = margins(scores) > threshold
        unknown_accepted += int(np.count_nonzero(margins(score(outside[unknown_test], model)) > threshold))
    accepted_count = int(accepted.sum())
    correct = int(np.count_nonzero(y[accepted] == predictions[accepted]))
    return train_subset(np.ones(len(y), dtype=bool)), calibrate(dgi_groups), {
        "closed_set": metrics(y[~aec_slice], predictions[~aec_slice], glosses),
        "rejection": {
            "known_samples": len(dgi),
            "known_accepted": accepted_count,
            "known_accepted_correct": correct,
            "accuracy_when_accepted": correct / accepted_count if accepted_count else None,
            "unknown_samples": len(unknown),
            "unknown_accepted": unknown_accepted,
        },
    }


def load_dictionary_clips(path, glosses):
    clips = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(clips, dict):
        raise ValueError("Expected dictionary clips indexed by gloss")
    examples = []
    rejected = []
    for label, frames in clips.items():
        if label not in glosses:
            raise ValueError(f"Dictionary gloss outside the selected vocabulary: {label}")
        if not isinstance(frames, list) or len(frames) < 2:
            raise ValueError(f"Expected at least two frames for dictionary gloss {label}")
        features = temporal_features(frames)
        if features is None:
            rejected.append(label)
            continue
        examples.append((features, label, "pucp-dictionary"))
    if not examples:
        raise ValueError("No usable dictionary clips")
    return examples, rejected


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
    parser.add_argument("--enhanced", action="store_true", help="Add pooled hand-shape features and rejection")
    parser.add_argument("--dictionary", type=Path, help="Locally extracted PUCP dictionary clips for research")
    parser.add_argument("--glosses", nargs="+", default=GLOSSES)
    args = parser.parse_args()
    glosses = tuple(args.glosses)
    if len(set(glosses)) != len(glosses) or len(glosses) < 2:
        parser.error("Specify at least two distinct glosses")
    if args.enhanced and not args.dgi:
        parser.error("--enhanced requires --dgi for grouped evaluation")
    if args.dictionary and not args.enhanced:
        parser.error("--dictionary requires --enhanced for comparison")
    threshold = None
    try:
        examples, inventory = load_examples(args.index, args.keypoints, set(glosses))
        model, report = train(examples, glosses)
        dataset = "PeruSIL Aprendo En Casa 2020"
        if args.dgi:
            dgi, dgi_inventory, unknown = load_dgi(args.dgi, glosses, args.enhanced)
            model, dgi_report = evaluate_dgi(examples, dgi, glosses)
            report["dgi"] = {"inventory": dgi_inventory, **dgi_report}
            dataset += " + PUCP-DGI156"
            if args.enhanced:
                model, threshold, report["enhanced"] = evaluate_enhanced(examples, dgi, unknown, glosses)
            if args.dictionary:
                extra, rejected = load_dictionary_clips(args.dictionary, glosses)
                model, threshold, experiment = evaluate_enhanced(examples + extra, dgi, unknown, glosses)
                report["dictionary_experiment"] = {
                    "accepted_glosses": [label for _, label, _ in extra],
                    "unusable_glosses": rejected,
                    **experiment,
                }
                dataset += " + PUCP dictionary test clips (research only)"
    except (OSError, KeyError, ValueError, RuntimeError, tarfile.TarError) as error:
        parser.exit(1, f"{error}\n")

    default_folder = "lsp-baseline"
    if args.dgi:
        default_folder = "lsp-pilot"
    if args.enhanced:
        default_folder = "lsp-enhanced"
    if args.dictionary:
        default_folder = "lsp-dictionary-experiment"
    output = args.output or Path("datasets") / default_folder
    output.mkdir(parents=True, exist_ok=True)
    center, scale, weights, bias = model
    save_json(output / "model.json", {
        "version": 2 if args.enhanced else 1,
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
        **({"minimum_margin": threshold} if args.enhanced else {}),
    })
    save_json(output / "report.json", {"glosses": glosses, "inventory": inventory, **report})
    summary = report["aggregate"]
    print(f"AEC: {summary['samples']} clips | accuracy {summary['accuracy']:.1%} | macro F1 {summary['macro_f1']:.3f}")
    if args.dgi:
        summary = report["dgi"]["aec_plus_dgi"]
        print(f"DGI156: {summary['samples']} clips | accuracy {summary['accuracy']:.1%} | macro F1 {summary['macro_f1']:.3f}")
    if args.enhanced:
        summary = report["enhanced"]["closed_set"]
        print(f"Enhanced: {summary['samples']} clips | accuracy {summary['accuracy']:.1%} | macro F1 {summary['macro_f1']:.3f}")
    if args.dictionary:
        summary = report["dictionary_experiment"]["closed_set"]
        print(f"Dictionary experiment: {summary['samples']} clips | accuracy {summary['accuracy']:.1%} | macro F1 {summary['macro_f1']:.3f}")
    print(f"Model and report: {output}")


if __name__ == "__main__":
    main()
