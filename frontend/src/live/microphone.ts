export interface Microphone { sampleRate: number; close(): void }

export async function openMicrophone(onChunk: (chunk: ArrayBuffer) => void, onLost: () => void): Promise<Microphone> {
  // 老师离得远，回声消除和降噪容易把远处的人声一起压掉。
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true },
  })
  const context = new AudioContext()
  const close = () => {
    stream.getTracks().forEach((track) => track.stop())
    void context.close().catch(() => {})
  }
  try {
    await context.audioWorklet.addModule('/pcm-worklet.js')
  } catch (error) {
    close()
    throw error
  }
  const factor = Math.max(1, Math.floor(context.sampleRate / 16000))
  const sampleRate = Math.round(context.sampleRate / factor)
  const node = new AudioWorkletNode(context, 'pcm-worklet', {
    numberOfOutputs: 0,
    channelCount: 1,
    channelCountMode: 'explicit',
    processorOptions: { factor, chunkSize: Math.round(sampleRate / 10) },
  })
  node.port.onmessage = (event) => onChunk(event.data)
  context.createMediaStreamSource(stream).connect(node)
  void context.resume()
  // 只有设备被拔掉或权限被收回才会触发，主动 stop() 不会。
  stream.getAudioTracks()[0].onended = onLost
  return { sampleRate, close }
}
