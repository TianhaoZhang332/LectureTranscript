import { useEffect, useMemo, useReducer, useState } from 'react'
import { syncLecture } from '@/lib/queries'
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
    return { sink, controller: new LiveController(lecture, username, keyterms,
      (action) => sink.dispatch(action), (updated) => syncLecture(lecture.id, updated)) }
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
  useEffect(() => {
    if (lecture.endedAt) controller.synchronize(lecture)
  }, [controller, lecture])

  const [streamLost, setStreamLost] = useState(false)
  // A review tab can still receive pending translations, renames or a deletion from another device.
  useEffect(() => {
    return watchTranslations(lecture.id, (rows) => dispatch({ type: 'rows', rows }), setStreamLost,
      (updated) => controller.synchronize(updated), () => controller.sessionExpired())
  }, [controller, lecture.id])

  const sentences = useMemo(() => displaySentences(state.segments), [state.segments])
  return { state: { ...state, segments: sentences }, controller, streamLost }
}
