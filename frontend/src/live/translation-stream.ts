import { api, ApiError, isUnauthorized } from '@/lib/api'
import type { Lecture, SegmentDto } from '@/lib/types'

/** A new connection subscribes before fetching its snapshot. Row revisions resolve response races. */
export function watchTranslations(
  lectureId: number,
  receive: (rows: SegmentDto[]) => void,
  disconnected: (lost: boolean) => void,
  onLecture?: (lecture: Lecture | null) => void,
  onExpired?: () => void,
) {
  let active = true
  let offline = navigator.onLine === false
  let current: EventSource | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let attempts = 0

  function stop() {
    active = false
    window.removeEventListener('online', onOnline)
    window.removeEventListener('offline', onOffline)
    clearTimeout(retry)
    current?.close()
    current = undefined
  }

  function missing() {
    stop()
    onLecture?.(null)
  }

  function failed(error: unknown) {
    if (error instanceof ApiError && error.status === 404) return missing()
    if (isUnauthorized(error)) onExpired?.()
  }

  function reconnect(stream: EventSource) {
    if (!active || current !== stream) return
    current = undefined
    stream.close()
    disconnected(true)
    if (offline) return
    // Native EventSource stops reconnecting on certain HTTP failures, including expired sessions.
    retry = setTimeout(connect, Math.min(15000, 1000 * 2 ** Math.min(attempts++, 4)))
  }

  function connect() {
    if (!active || current || offline) return
    clearTimeout(retry)
    const stream = new EventSource('/api/lectures/' + lectureId + '/events')
    current = stream
    let changed = false
    stream.onerror = () => {
      if (stream !== current) return
      reconnect(stream)
      // EventSource hides HTTP status. A deleted lecture can return 404 before sending ready.
      if (onLecture && !offline) {
        void api.lectureStatus(lectureId).then(
          (lecture) => { if (active && !current) onLecture(lecture) },
          (error) => { if (active && !current) failed(error) },
        )
      }
    }
    stream.addEventListener('deleted', () => {
      if (stream === current) missing()
    })
    stream.addEventListener('lecture', (event) => {
      if (stream !== current) return
      try {
        const lecture: Lecture = JSON.parse(event.data)
        if (lecture.id !== lectureId) return reconnect(stream)
        changed = true
        onLecture?.(lecture)
      } catch {
        reconnect(stream)
      }
    })
    stream.addEventListener('segments', (event) => {
      if (stream !== current) return
      try {
        const rows: SegmentDto[] = JSON.parse(event.data)
        if (!Array.isArray(rows)) return reconnect(stream)
        receive(rows)
      } catch {
        reconnect(stream)
      }
    })
    stream.addEventListener('ready', async () => {
      if (stream !== current) return
      try {
        // One catch-up per connection, including the gap between initial page load and subscription.
        const detail = await api.lecture(lectureId)
        if (stream !== current) return
        if (!changed) onLecture?.(detail.lecture)
        receive(detail.segments)
        attempts = 0
        disconnected(false)
      } catch (error) {
        if (current !== stream) return
        failed(error)
        reconnect(stream)
      }
    })
  }

  const onOffline = () => {
    offline = true
    clearTimeout(retry)
    if (current) reconnect(current)
  }
  const onOnline = () => {
    offline = false
    connect()
  }
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
  if (offline) disconnected(true)
  else connect()
  return stop
}
