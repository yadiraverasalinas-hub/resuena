const requiredPoseIndices = [0, 11, 12, 13, 14, 15, 16]
const requiredClassCount = 7
const temporalSegments = 3
const handPoints = 21

function isFiniteVector(values, length) {
  return Array.isArray(values) && values.length === length && values.every(Number.isFinite)
}

export function loadSignModel(data) {
  const preprocessing = data?.preprocessing
  const glosses = data?.glosses
  if ((data?.version !== 1 && data?.version !== 2) || data.type !== 'multiclass_ridge' ||
      preprocessing?.frames !== 12 || preprocessing?.point_count !== 49 ||
      !Array.isArray(glosses) || glosses.length !== requiredClassCount ||
      glosses.some(gloss => typeof gloss !== 'string') ||
      !Array.isArray(preprocessing.pose_indices) ||
      preprocessing.pose_indices.length !== requiredPoseIndices.length ||
      preprocessing.pose_indices.some((index, position) => index !== requiredPoseIndices[position])) {
    throw new Error('El modelo LSP no tiene el formato esperado.')
  }

  const enhanced = data.version === 2
  const frameWidth = preprocessing.point_count * 3
  const featureCount = enhanced
    ? temporalSegments * (frameWidth + 2 * handPoints * 2)
    : preprocessing.frames * frameWidth
  if (!isFiniteVector(data.center, featureCount) || !isFiniteVector(data.scale, featureCount) ||
      !Array.isArray(data.weights) || data.weights.length !== featureCount ||
      data.weights.some(row => !isFiniteVector(row, glosses.length)) ||
      !isFiniteVector(data.bias, glosses.length) ||
      data.scale.some(value => value <= 0) ||
      (enhanced && (!Number.isFinite(data.minimum_margin) || data.minimum_margin < 0))) {
    throw new Error('El modelo LSP contiene parámetros inválidos.')
  }

  return {
    glosses,
    preprocessing,
    enhanced,
    minimumMargin: enhanced ? data.minimum_margin : null,
    center: Float64Array.from(data.center),
    scale: Float64Array.from(data.scale),
    weights: Float64Array.from(data.weights.flat()),
    bias: Float64Array.from(data.bias),
  }
}

function getPoint(landmarks, index) {
  const point = landmarks?.[index]
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
      (point.x === 0 && point.y === 0)) return null
  return [point.x, point.y]
}

export function extractSignFrame(result, poseIndices = requiredPoseIndices) {
  const pose = result.poseLandmarks?.[0]
  const leftHand = result.leftHandLandmarks?.[0]
  const rightHand = result.rightHandLandmarks?.[0]
  return [
    ...poseIndices.map(index => getPoint(pose, index)),
    ...Array.from({ length: 21 }, (_, index) => getPoint(leftHand, index)),
    ...Array.from({ length: 21 }, (_, index) => getPoint(rightHand, index)),
  ]
}

function median(values) {
  const ordered = values.slice().sort((first, second) => first - second)
  const middle = Math.floor(ordered.length / 2)
  return ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2
}

export function extractModelFeatures(frames, preprocessing) {
  if (!Array.isArray(frames) || frames.length !== preprocessing.frames ||
      frames.some(frame => !Array.isArray(frame) || frame.length !== preprocessing.point_count)) return null

  const shoulderWidths = []
  const shoulderCenters = []
  let hasHandLandmarks = false
  for (const points of frames) {
    const leftShoulder = points[1]
    const rightShoulder = points[2]
    if (leftShoulder && rightShoulder) {
      const width = Math.hypot(rightShoulder[0] - leftShoulder[0], rightShoulder[1] - leftShoulder[1])
      if (Number.isFinite(width) && width > 0.001) {
        shoulderWidths.push(width)
        shoulderCenters.push([(leftShoulder[0] + rightShoulder[0]) / 2, (leftShoulder[1] + rightShoulder[1]) / 2])
      }
    }
    if (points.slice(7).some(Boolean)) hasHandLandmarks = true
  }
  if (!shoulderWidths.length || !hasHandLandmarks) return null

  const scale = median(shoulderWidths)
  const center = [
    median(shoulderCenters.map(point => point[0])),
    median(shoulderCenters.map(point => point[1])),
  ]
  const features = new Float64Array(preprocessing.frames * preprocessing.point_count * 3)
  let featureIndex = 0
  for (const points of frames) {
    for (const point of points) {
      const visible = point !== null
      features[featureIndex++] = visible ? (point[0] - center[0]) / scale : 0
      features[featureIndex++] = visible ? (point[1] - center[1]) / scale : 0
      features[featureIndex++] = visible ? 1 : 0
    }
  }
  return features
}

function poolHandShapeFeatures(features, preprocessing) {
  const frameWidth = preprocessing.point_count * 3
  const framesPerSegment = preprocessing.frames / temporalSegments
  const segmentWidth = frameWidth + 2 * handPoints * 2
  const pooled = new Float64Array(temporalSegments * segmentWidth)
  for (let frame = 0; frame < preprocessing.frames; frame += 1) {
    const source = frame * frameWidth
    const destination = Math.floor(frame / framesPerSegment) * segmentWidth
    for (let index = 0; index < frameWidth; index += 1) {
      pooled[destination + index] += features[source + index] / framesPerSegment
    }
    for (let hand = 0; hand < 2; hand += 1) {
      const wrist = source + (preprocessing.pose_indices.length + hand * handPoints) * 3
      if (!features[wrist + 2]) continue
      const middleKnuckle = wrist + 9 * 3
      const palm = features[middleKnuckle + 2]
        ? Math.hypot(features[middleKnuckle] - features[wrist], features[middleKnuckle + 1] - features[wrist + 1])
        : 0
      const handScale = Math.max(palm, 0.035)
      for (let point = 0; point < handPoints; point += 1) {
        const offset = wrist + point * 3
        if (!features[offset + 2]) continue
        const output = destination + frameWidth + hand * handPoints * 2 + point * 2
        for (let axis = 0; axis < 2; axis += 1) {
          const relative = (features[offset + axis] - features[wrist + axis]) / handScale
          pooled[output + axis] += Math.max(-3, Math.min(3, relative)) / framesPerSegment
        }
      }
    }
  }
  return pooled
}

export function predictSign(features, model) {
  if (!features || features.length !== model.preprocessing.frames * model.preprocessing.point_count * 3) return null
  const input = model.enhanced ? poolHandShapeFeatures(features, model.preprocessing) : features
  const scores = model.bias.slice()
  for (let featureIndex = 0; featureIndex < input.length; featureIndex += 1) {
    const normalized = (input[featureIndex] - model.center[featureIndex]) / model.scale[featureIndex]
    const weightOffset = featureIndex * model.glosses.length
    for (let classIndex = 0; classIndex < scores.length; classIndex += 1) {
      scores[classIndex] += normalized * model.weights[weightOffset + classIndex]
    }
  }
  let bestIndex = 0
  let secondScore = -Infinity
  for (let classIndex = 1; classIndex < scores.length; classIndex += 1) {
    if (scores[classIndex] > scores[bestIndex]) {
      secondScore = scores[bestIndex]
      bestIndex = classIndex
    } else {
      secondScore = Math.max(secondScore, scores[classIndex])
    }
  }
  if (model.minimumMargin !== null && scores[bestIndex] - secondScore <= model.minimumMargin) return null
  return bestIndex
}
