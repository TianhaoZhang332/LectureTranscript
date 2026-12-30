import { QueryCache, QueryClient, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { api, ApiError, isUnauthorized } from './api'
import type { Lecture, LectureDetail } from './types'

export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    // 会话失效后清掉当前账号，RequireAuth 会转到登录页。
    onError: (error) => {
      if (isUnauthorized(error)) queryClient.setQueryData(['me'], null)
    },
  }),
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: (count, error) => count < 2 && error instanceof ApiError && (error.status === 0 || error.status >= 500),
    },
  },
})

export const useMe = () =>
  useQuery({
    queryKey: ['me'],
    queryFn: () => api.me().catch((error) => {
      if (isUnauthorized(error)) return null
      throw error
    }),
    staleTime: Infinity,
  })
export const coursesQuery = { queryKey: ['courses'], queryFn: api.courses }
export const semestersQuery = { queryKey: ['semesters'], queryFn: api.semesters }
/** 包括已归档的课程，显示前按需过滤。 */
export const useCourses = () => useQuery(coursesQuery)
export const useSemesters = () => useQuery(semestersQuery)

export const useOngoing = () => useQuery({ queryKey: ['lectures', 'ongoing'], queryFn: api.ongoing })
export const useArchived = () => useInfiniteQuery({
  queryKey: ['lectures', 'archived'],
  initialPageParam: undefined as number | undefined,
  queryFn: ({ pageParam }) => api.archived(pageParam),
  getNextPageParam: (last) => last.hasMore ? last.items.at(-1)?.id : undefined,
})
export const refreshLectures = () => queryClient.invalidateQueries({ queryKey: ['lectures'] })
export const useLectures = (courseId: number | undefined) =>
  useQuery({ queryKey: ['lectures', courseId], queryFn: () => api.lectures(courseId!), enabled: courseId !== undefined })
export const useTerms = (courseId: number | undefined) =>
  useQuery({ queryKey: ['terms', courseId], queryFn: () => api.terms(courseId!), enabled: courseId !== undefined })
export const useLecture = (id: number | undefined) =>
  useQuery({
    queryKey: ['lecture', id],
    queryFn: () => api.lecture(id!).catch((error) => {
      if (error instanceof ApiError && error.status === 404) return null
      throw error
    }),
    enabled: id !== undefined,
  })

export function syncLecture(id: number, lecture: Lecture | null) {
  const queryKey = ['lecture', id]
  const detail = queryClient.getQueryData<LectureDetail | null>(queryKey)
  if (!detail) return
  const previous = detail.lecture
  if (lecture && (previous.endedAt && !lecture.endedAt ||
    previous.title === lecture.title && previous.endedAt === lecture.endedAt && previous.archived === lecture.archived)) return
  void queryClient.cancelQueries({ queryKey })
  queryClient.setQueryData(queryKey, lecture ? { ...detail, lecture } : null)
  void refreshLectures()
  if (!lecture) {
    void queryClient.invalidateQueries({ queryKey: ['courses'] })
    void queryClient.invalidateQueries({ queryKey: ['semesters'] })
  }
}
