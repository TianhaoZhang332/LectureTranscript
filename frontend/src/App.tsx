import { QueryClientProvider } from '@tanstack/react-query'
import { createBrowserRouter, Navigate, Outlet, useLocation } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { ErrorNotice } from './components/ErrorNotice'
import { Shell } from './components/Shell'
import { LecturePage } from './live/LecturePage'
import { queryClient, useCourses, useMe } from './lib/queries'
import { CoursePage } from './pages/CoursePage'
import { LoginPage } from './pages/LoginPage'
import { NewCoursePage } from './pages/NewCoursePage'

function RequireAuth() {
  const me = useMe()
  const location = useLocation()
  if (me.isPending) return null
  if (me.isError) return <ErrorNotice title="连不上服务器" onRetry={() => me.refetch()} />
  if (!me.data) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Outlet />
}

function Home() {
  const courses = useCourses()
  if (courses.isPending) return null
  if (courses.isError) return <ErrorNotice title="课程没有加载出来" onRetry={() => courses.refetch()} />
  return <Navigate to={courses.data.length ? `/courses/${courses.data[0].id}` : '/courses/new'} replace />
}

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <Shell />,
        children: [
          { path: '/', element: <Home /> },
          { path: '/courses/new', element: <NewCoursePage /> },
          { path: '/courses/:courseId', element: <CoursePage /> },
          { path: '/lectures/:lectureId', element: <LecturePage /> },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
])

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}
