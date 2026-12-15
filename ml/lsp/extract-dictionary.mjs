// Run from the repository root with Node 24 and a Chromium executable.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile, mkdtemp, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const [browser] = process.argv.slice(2)
if (!browser) throw new Error('Pass the path to Chrome or Chromium')
const names = ['bien', 'no', 'ver', 'yo']
const folder = 'datasets/pucp-dictionary-tests'
const vision = 'node_modules/@mediapipe/tasks-vision'
const assets = new Map([
  ['/vision.mjs', [`${vision}/vision_bundle.mjs`, 'text/javascript']],
  ['/holistic.task', ['datasets/lsp-source-catalogs/holistic_landmarker.task', 'application/octet-stream']],
  ...names.map(name => [`/${name}.mp4`, [`${folder}/${name}.mp4`, 'video/mp4']]),
])
for (const stem of ['vision_wasm_internal', 'vision_wasm_module_internal']) {
  assets.set(`/${stem}.js`, [`${vision}/wasm/${stem}.js`, 'text/javascript'])
  assets.set(`/${stem}.wasm`, [`${vision}/wasm/${stem}.wasm`, 'application/wasm'])
}
const server = createServer(async (request, response) => {
  if (request.url === '/') {
    response.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>Local LSP extraction</title>')
    return
  }
  const asset = assets.get(request.url)
  if (!asset) return response.writeHead(404).end()
  try {
    const data = await readFile(asset[0])
    response.writeHead(200, { 'Content-Type': asset[1], 'Content-Length': data.length }).end(data)
  } catch {
    response.writeHead(500).end()
  }
})

async function extract(glosses) {
  const { FilesetResolver, HolisticLandmarker } = await import('/vision.mjs')
  const files = await FilesetResolver.forVisionTasks(location.origin)
  const options = {
    baseOptions: { modelAssetPath: '/holistic.task', delegate: 'CPU' },
    runningMode: 'VIDEO',
    minFaceDetectionConfidence: 0.5,
    minPoseDetectionConfidence: 0.5,
    minHandLandmarksConfidence: 0.5,
  }
  const result = {}
  let timestamp = 0
  const coordinates = points => points?.length
    ? { x: points.map(point => point.x), y: points.map(point => point.y) }
    : null
  for (const gloss of glosses) {
    const landmarker = await HolisticLandmarker.createFromOptions(files, options)
    try {
      const video = document.createElement('video')
      const loaded = new Promise((resolve, reject) => {
        video.addEventListener('loadeddata', resolve, { once: true })
        video.addEventListener('error', () => reject(new Error(`Cannot decode ${gloss}`)), { once: true })
      })
      video.src = URL.createObjectURL(await (await fetch(`/${gloss}.mp4`)).blob())
      await loaded
      const frames = []
      const count = Math.max(2, Math.ceil(video.duration * 10))
      for (let i = 0; i < count; i += 1) {
        const time = (i + 0.5) * video.duration / count
        const seeked = new Promise(resolve => video.addEventListener('seeked', resolve, { once: true }))
        video.currentTime = time
        await seeked
        timestamp += 100
        landmarker.detectForVideo(video, timestamp, detection => frames.push({
          pose: coordinates(detection.poseLandmarks?.[0]),
          left_hand: coordinates(detection.leftHandLandmarks?.[0]),
          right_hand: coordinates(detection.rightHandLandmarks?.[0]),
        }))
      }
      result[gloss] = frames
      URL.revokeObjectURL(video.src)
    } finally {
      landmarker.close()
    }
  }
  return result
}

server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = `http://127.0.0.1:${server.address().port}/`
const profile = await mkdtemp(`${folder}/chromium-`)
const chrome = spawn(browser, [
  '--headless', '--no-first-run', '--disable-background-networking', '--remote-debugging-port=0',
  `--user-data-dir=${resolve(profile)}`, origin,
], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
let socket
try {
  const debugPort = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Chromium did not start')), 15000)
    chrome.on('error', reject)
    chrome.stderr.on('data', chunk => {
      const match = chunk.toString().match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/)
      if (match) {
        clearTimeout(timeout)
        resolve(match[1])
      }
    })
  })
  const target = await (await fetch(`http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent(origin)}`, {
    method: 'PUT',
  })).json()
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await once(socket, 'open')
  const evaluate = async (id, expression, awaitPromise = false) => {
    const reply = new Promise(resolve => {
      const onMessage = event => {
        const message = JSON.parse(event.data)
        if (message.id !== id) return
        socket.removeEventListener('message', onMessage)
        resolve(message)
      }
      socket.addEventListener('message', onMessage)
    })
    socket.send(JSON.stringify({
      id, method: 'Runtime.evaluate', params: { expression, awaitPromise, returnByValue: true },
    }))
    return Promise.race([reply, delay(45000, null, { ref: false }).then(() => {
      throw new Error('Chromium evaluation timed out')
    })])
  }
  let ready = false
  for (let id = 1; id <= 50 && !ready; id += 1) {
    const state = await evaluate(id, 'document.title')
    ready = state.result?.result?.value === 'Local LSP extraction'
    if (!ready) await delay(100)
  }
  if (!ready) throw new Error('Local extraction page did not load')
  const message = await evaluate(51, `(${extract})(${JSON.stringify(names)})`, true)
  if (message.error || message.result.exceptionDetails) {
    throw new Error(JSON.stringify(message.error ?? message.result.exceptionDetails))
  }
  const frames = message.result.result.value
  await writeFile(`${folder}/holistic-frames.json`, JSON.stringify(frames))
  console.log(Object.fromEntries(Object.entries(frames).map(([label, values]) => [label, values.length])))
} finally {
  socket?.close()
  chrome.kill()
  server.close()
}
