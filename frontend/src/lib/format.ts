const pad = (n: number) => String(n).padStart(2, '0')

/** 课内时间，例如 24:06 或 1:05:03。 */
export function formatOffset(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor(total / 60) % 60
  return h ? `${h}:${pad(m)}:${pad(total % 60)}` : `${m}:${pad(total % 60)}`
}

const dateFormat = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' })
const timeFormat = new Intl.DateTimeFormat('zh-CN', { hour: 'numeric', minute: '2-digit', hour12: false })
export const formatDate = (iso: string) => dateFormat.format(new Date(iso))
export const formatTime = (iso: string) => timeFormat.format(new Date(iso))
export function formatShortDate(iso: string) {
  const d = new Date(iso)
  return `${d.getMonth() + 1}/${d.getDate()}`
}
export function formatDuration(from: string, to: string) {
  const minutes = Math.round((Date.parse(to) - Date.parse(from)) / 60000)
  return minutes < 1 ? '不到 1 分钟' : `${minutes} 分钟`
}
