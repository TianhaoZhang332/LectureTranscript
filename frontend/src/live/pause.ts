/** Store only the last three seconds of voice/quiet decisions. Never retain PCM. */
export const PAUSE_MS = 450
export const OBSERVE_MS = 550

export class PauseWindow {
  private frames: { start: number; end: number; quiet: boolean }[] = []
  private floor = 0.002

  observe(chunk: ArrayBuffer, start: number, end: number) {
    const samples = new Int16Array(chunk)
    if (!samples.length || end <= start) return
    // Use ~20 ms windows even when the worklet sends a 100 ms packet.
    const size = Math.max(1, Math.round(20 * samples.length / (end - start)))
    const time = (i: number) => start + i * (end - start) / samples.length
    for (let i = 0; i < samples.length; i += size) {
      const stop = Math.min(i + size, samples.length)
      let power = 0
      for (let j = i; j < stop; j++) power += samples[j] * samples[j]
      const rms = Math.sqrt(power / (stop - i)) / 32768
      const quiet = rms < Math.min(0.02, Math.max(0.005, 2.5 * this.floor))
      if (quiet) this.floor = this.floor * 0.98 + rms * 0.02
      this.frames.push({ start: time(i), end: time(stop), quiet })
    }
    while (this.frames.length && this.frames[0].end < end - 3000) this.frames.shift()
  }

  /** Ask STT to finalize before the next phrase starts. Silence alone never submits a translation. */
  canEndTurn(firstWordMs: number) {
    let voiced = 0
    let trailing = 0
    for (const frame of this.frames) {
      if (frame.end <= firstWordMs) continue
      if (frame.quiet) trailing += frame.end - frame.start
      else {
        voiced += frame.end - frame.start
        trailing = 0
      }
    }
    return voiced >= 800 && trailing >= 260
  }

  after(wordEnd: number): 'PAUSE' | 'CONTINUE' | undefined {
    if (!this.frames.length || wordEnd < this.frames[0].start - 1) return undefined
    let quietMs = 0
    for (const frame of this.frames) {
      if (frame.start < wordEnd - 1) continue
      if (!frame.quiet) return 'CONTINUE'
      quietMs += frame.end - frame.start
      if (quietMs >= PAUSE_MS) return 'PAUSE'
    }
    return undefined
  }
}
