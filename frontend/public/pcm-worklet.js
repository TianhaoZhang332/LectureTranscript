// 把麦克风的浮点音频降到 16 kHz 左右的 16 位 PCM，每 100 毫秒发一块。
class PcmWorklet extends AudioWorkletProcessor {
  constructor(options) {
    super()
    this.factor = options.processorOptions.factor
    this.chunk = new Int16Array(options.processorOptions.chunkSize)
    this.filled = 0
    this.sum = 0
    this.count = 0
  }

  process(inputs) {
    const channel = inputs[0][0]
    if (!channel) return true
    for (const sample of channel) {
      this.sum += sample
      if (++this.count < this.factor) continue
      const value = Math.max(-1, Math.min(1, this.sum / this.factor))
      this.sum = 0
      this.count = 0
      this.chunk[this.filled++] = value * 32767
      if (this.filled === this.chunk.length) {
        const full = this.chunk
        this.chunk = new Int16Array(full.length)
        this.filled = 0
        this.port.postMessage(full.buffer, [full.buffer])
      }
    }
    return true
  }
}
registerProcessor('pcm-worklet', PcmWorklet)
