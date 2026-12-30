import { useEffect, useMemo, useReducer, useState } from 'react'
import type { LectureDetail } from '@/lib/types'
import { takeAutostart } from './autostart'
import { LiveController } from './controller'
import { displaySentences, initialState, liveReducer, type LiveAction } from './state'
import { watchTranslations } from './translation-stream'

export function useLiveLecture(detail: LectureDetail, username: string, keyterms: () => string[]) {
  const { lecture, segments: rows } = detail
  // dispatch 要先于控制器存在，控制器又提供未保存的句子作为初始状态，所以用一个可变的转发口。
  const [{ controller, sink }] = useState(() => {
    const sink = { dispatch: (_: LiveAction) => {} }
    return { sink, controller: new LiveController(lecture, username, keyterms, (action) => sink.dispatch(action)) }
  })
  const [state, dispatch] = useReducer(liveReducer, null, () => initialState(lecture, rows, controller.outbox.pending))
  sink.dispatch = dispatch

  useEffect(() => {
    const detach = controller.attach()
    // 延后一拍，StrictMode 的第一次试挂载不会重复申请令牌。
    const timer = setTimeout(() => {
      if (takeAutostart(lecture.id)) void controller.start()
    })
    return () => {
      clearTimeout(timer)
      detach()
    }
  }, [controller, lecture.id])

  // 重新进入页面时先用缓存显示，后台刷新到的句子再合并进来。
  useEffect(() => dispatch({ type: 'rows', rows }), [rows])

  const [streamLost, setStreamLost] = useState(false)
  const pending = state.segments.some((s) => s.translation === 'PENDING' || s.translation === 'PROCESSING'
    || (s.translation === null && !s.rejected))
  // Closing a lecture must not drop translations that are still in flight.
  const subscribe = !lecture.endedAt || pending
  useEffect(() => {
    if (!subscribe) return
    return watchTranslations(lecture.id, (rows) => dispatch({ type: 'rows', rows }), setStreamLost)
  }, [lecture.id, subscribe])

  const sentences = useMemo(() => displaySentences(state.segments), [state.segments])
  return { state: { ...state, segments: sentences }, controller, streamLost: subscribe && streamLost }
}
