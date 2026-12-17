class AudioCapture extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super()
    this.chunkSize = sampleRate * (processorOptions?.chunkSeconds ?? 3)
    this.samples = new Float32Array(this.chunkSize)
    this.offset = 0
  }

  process(inputs) {
    const channel = inputs[0]?.[0]
    if (!channel) return true

    const count = Math.min(channel.length, this.samples.length - this.offset)
    this.samples.set(channel.subarray(0, count), this.offset)
    this.offset += count

    if (this.offset === this.samples.length) {
      this.port.postMessage(this.samples, [this.samples.buffer])
      this.samples = new Float32Array(this.chunkSize)
      this.samples.set(channel.subarray(count))
      this.offset = channel.length - count
    }
    return true
  }
}

registerProcessor('audio-capture', AudioCapture)
