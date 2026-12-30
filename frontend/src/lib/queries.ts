import { QueryCache, QueryClient, useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { api, ApiError } from './api'
import type { Course, Lecture } from './types'

const isUnauthorized = (error: unknown) => error instanceof ApiError && error.status === 401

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

const flatten = (results: UseQueryResult<Lecture[]>[]) => results.flatMap((r) => r.data ?? [])
/** 多门课的全部课次。 */
export const useLecturesOf = (courses: Course[]) =>
  useQueries({
    queries: courses.map((c) => ({ queryKey: ['lectures', c.id], queryFn: () => api.lectures(c.id) })),
    combine: flatten,
  })
export const useLectures = (courseId: number | undefined) =>
  useQuery({ queryKey: ['lectures', courseId], queryFn: () => api.lectures(courseId!), enabled: courseId !== undefined })
export const useTerms = (courseId: number | undefined) =>
  useQuery({ queryKey: ['terms', courseId], queryFn: () => api.terms(courseId!), enabled: courseId !== undefined })
export const useLecture = (id: number | undefined) =>
  useQuery({ queryKey: ['lecture', id], queryFn: () => api.lecture(id!), enabled: id !== undefined })
