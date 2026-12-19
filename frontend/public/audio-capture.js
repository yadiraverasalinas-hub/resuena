class AudioCapture extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super()
    this.chunkSize = Math.round(sampleRate * (processorOptions?.chunkSeconds ?? 2.5))
    this.hopSize = Math.round(sampleRate * (processorOptions?.hopSeconds ?? 1))
    this.samples = new Float32Array(this.chunkSize)
    this.offset = 0
  }

  process(inputs) {
    const channel = inputs[0]?.[0]
    if (!channel) return true

    let inputOffset = 0
    while (inputOffset < channel.length) {
      const count = Math.min(channel.length - inputOffset, this.samples.length - this.offset)
      this.samples.set(channel.subarray(inputOffset, inputOffset + count), this.offset)
      this.offset += count
      inputOffset += count

      if (this.offset === this.samples.length) {
        const emitted = this.samples.slice()
        this.port.postMessage(emitted, [emitted.buffer])

        const tailSize = Math.max(0, this.chunkSize - this.hopSize)
        const next = new Float32Array(this.chunkSize)
        if (tailSize > 0) next.set(this.samples.subarray(this.hopSize))
        this.samples = next
        this.offset = tailSize
      }
    }
    return true
  }
}

registerProcessor('audio-capture', AudioCapture)
