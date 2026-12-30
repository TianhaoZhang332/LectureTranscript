// 从「开始上课」进入时直接开始听。只记在内存里，刷新页面不会自动打开麦克风。
let pending: number | undefined
export const requestAutostart = (lectureId: number) => { pending = lectureId }
export function takeAutostart(lectureId: number) {
  if (pending !== lectureId) return false
  pending = undefined
  return true
}
