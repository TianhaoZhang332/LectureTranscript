import { QueryCache, QueryClient, useQuery } from '@tanstack/react-query'
import { api, ApiError } from './api'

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
export const useCourses = () => useQuery({ queryKey: ['courses'], queryFn: api.courses })
export const useLectures = (courseId: number | undefined) =>
  useQuery({ queryKey: ['lectures', courseId], queryFn: () => api.lectures(courseId!), enabled: courseId !== undefined })
export const useTerms = (courseId: number | undefined) =>
  useQuery({ queryKey: ['terms', courseId], queryFn: () => api.terms(courseId!), enabled: courseId !== undefined })
export const useLecture = (id: number | undefined) =>
  useQuery({ queryKey: ['lecture', id], queryFn: () => api.lecture(id!), enabled: id !== undefined })
