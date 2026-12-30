import { QueryClientProvider } from '@tanstack/react-query'
import { createBrowserRouter, Navigate, Outlet, useLocation } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { ErrorNotice } from './components/ErrorNotice'
import { queryClient, useMe } from './lib/queries'
import { CoursePage } from './pages/CoursePage'
import { LoginPage } from './pages/LoginPage'
import { EditCoursePage } from './pages/EditCoursePage'
import { NewCoursePage } from './pages/NewCoursePage'
import { HomePage } from './pages/HomePage'

function RequireAuth() {
  const me = useMe()
  const location = useLocation()
  if (me.isPending) return null
  if (me.isError) return <ErrorNotice title="连不上服务器" onRetry={() => me.refetch()} />
  if (!me.data) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Outlet />
}

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireAuth />,
    hydrateFallbackElement: <></>,
    errorElement: <ErrorNotice title="页面没有加载出来" onRetry={() => window.location.reload()} />,
    children: [
      {
        lazy: async () => ({ Component: (await import('./components/Shell')).Shell }),
        children: [
          { path: '/', element: <HomePage /> },
          { path: '/courses/new', element: <NewCoursePage /> },
          { path: '/courses/:courseId', element: <CoursePage /> },
          { path: '/courses/:courseId/edit', element: <EditCoursePage /> },
          { path: '/archive', lazy: async () => ({ Component: (await import('./pages/ArchivePage')).ArchivePage }) },
          { path: '/lectures/:lectureId', lazy: async () => ({ Component: (await import('./live/LecturePage')).LecturePage }) },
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
