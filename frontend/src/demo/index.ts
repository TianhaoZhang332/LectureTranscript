import { DemoEventSource, handle } from './server'
import { DemoSttSocket } from './stt'

/** 把请求、推送、识别连接和麦克风都换成浏览器里的模拟，应用代码不用区分。 */
export function installDemo() {
  document.title = 'LectureLive 演示'

  const realFetch = window.fetch
  window.fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input)
    if (!url.startsWith('/api/')) return realFetch(input, init)
    await new Promise((resolve) => setTimeout(resolve, 60))
    const { body } = init ?? {}
    const data = body instanceof URLSearchParams ? Object.fromEntries(body) : body ? JSON.parse(String(body)) : undefined
    return handle(init?.method ?? 'GET', url.slice(4), data)
  }

  window.EventSource = DemoEventSource as unknown as typeof EventSource
  // 开发服务器的热更新也用 WebSocket，只拦识别服务。
  window.WebSocket = new Proxy(window.WebSocket, {
    construct: (target, args) => (String(args[0]).includes('streaming.assemblyai.com') ? new DemoSttSocket() : new target(args[0], args[1])),
  })
  // 给一段静音，不请求麦克风权限。
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia: async () => new AudioContext().createMediaStreamDestination().stream },
  })
}
