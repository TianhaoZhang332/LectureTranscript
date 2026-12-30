import { flushSync } from 'react-dom'

/** 让一次页面内的切换柔和过渡，浏览器不支持时直接切换。动画写在 index.css。 */
export function softly(update: () => void) {
  if (!document.startViewTransition) return update()
  // 连续切换时上一次过渡会被跳过，这不算出错。
  document.startViewTransition(() => flushSync(update)).ready.catch(() => {})
}
