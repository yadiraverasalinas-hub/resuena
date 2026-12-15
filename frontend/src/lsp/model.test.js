import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { extractModelFeatures, extractSignFrame, loadSignModel, predictSign } from './model.js'

const preprocessing = {
  frames: 12,
  point_count: 49,
  pose_indices: [0, 11, 12, 13, 14, 15, 16],
}

function landmarks(count, x, y) {
  return Array.from({ length: count }, () => ({ x, y }))
}

function sampleResult() {
  const pose = landmarks(33, 0.5, 0.5)
  pose[0] = { x: 0.5, y: 0.25 }
  pose[11] = { x: 0.25, y: 0.5 }
  pose[12] = { x: 0.75, y: 0.5 }
  return {
    poseLandmarks: [pose],
    leftHandLandmarks: [landmarks(21, 0.25, 0.25)],
    rightHandLandmarks: [],
  }
}

test('builds the same normalized 12-frame feature layout used by training', () => {
  const frame = extractSignFrame(sampleResult(), preprocessing.pose_indices)
  assert.equal(frame.length, preprocessing.point_count)
  assert.equal(frame[7 + 21], null)

  const features = extractModelFeatures(Array.from({ length: 12 }, () => frame), preprocessing)
  assert.equal(features.length, 12 * 49 * 3)
  assert.deepEqual(Array.from(features.slice(0, 6)), [0, -0.5, 1, -0.5, 0, 1])
  assert.deepEqual(Array.from(features.slice((7 + 21) * 3, (7 + 21) * 3 + 3)), [0, 0, 0])
})

test('does not classify a window without visible hands and shoulder reference points', () => {
  const noHands = sampleResult()
  noHands.leftHandLandmarks = []
  const noHandFrame = extractSignFrame(noHands, preprocessing.pose_indices)
  assert.equal(extractModelFeatures(Array.from({ length: 12 }, () => noHandFrame), preprocessing), null)

  const noShoulders = sampleResult()
  noShoulders.poseLandmarks[0][11] = { x: 0, y: 0 }
  noShoulders.poseLandmarks[0][12] = { x: 0, y: 0 }
  const noShoulderFrame = extractSignFrame(noShoulders, preprocessing.pose_indices)
  assert.equal(extractModelFeatures(Array.from({ length: 12 }, () => noShoulderFrame), preprocessing), null)
})

test('loads and evaluates the multiclass ridge model', () => {
  const featureCount = 12 * 49 * 3
  const weights = Array.from({ length: featureCount }, () => Array(7).fill(0))
  weights[0][3] = 2
  const model = loadSignModel({
    version: 1,
    type: 'multiclass_ridge',
    glosses: ['bien', 'cómo', 'no', 'sí', 'tú', 'ver', 'yo'],
    preprocessing,
    center: Array(featureCount).fill(0),
    scale: Array(featureCount).fill(1),
    weights,
    bias: Array(7).fill(0),
  })

  const features = new Float64Array(featureCount)
  features[0] = 1
  assert.equal(predictSign(features, model), 3)
  assert.throws(() => loadSignModel({}), /formato esperado/)
})

test('enhanced model pools relative hand shape and rejects ambiguous scores', () => {
  const frameWidth = 49 * 3
  const featureCount = 3 * (frameWidth + 84)
  const weights = Array.from({ length: featureCount }, () => Array(7).fill(0))
  // Only the middle knuckle's relative X in the first segment affects the score.
  weights[frameWidth + 9 * 2][3] = 2
  const model = loadSignModel({
    version: 2,
    type: 'multiclass_ridge',
    glosses: ['bien', 'cómo', 'no', 'sí', 'tú', 'ver', 'yo'],
    preprocessing,
    center: Array(featureCount).fill(0),
    scale: Array(featureCount).fill(1),
    weights,
    bias: Array(7).fill(0),
    minimum_margin: 0.75,
  })
  const features = new Float64Array(12 * frameWidth)
  assert.equal(predictSign(features, model), null)
  const setHand = frame => {
    const wrist = frame * frameWidth + 7 * 3
    features.set([0.5, 0.5, 1], wrist)
    features.set([0.625, 0.5, 1], wrist + 9 * 3)
  }
  setHand(0)
  setHand(4)
  assert.equal(predictSign(features, model), null)
  setHand(1)
  assert.equal(predictSign(features, model), 3)
})

test('bundled LSP pilot has the enhanced schema and the seven supported glosses', () => {
  const modelData = JSON.parse(readFileSync(new URL('../../public/models/lsp-pilot.json', import.meta.url), 'utf8'))
  const model = loadSignModel(modelData)
  assert.equal(model.enhanced, true)
  assert.ok(model.minimumMargin > 0)
  assert.deepEqual(model.glosses, ['bien', 'cómo', 'no', 'sí', 'tú', 'ver', 'yo'])
})
