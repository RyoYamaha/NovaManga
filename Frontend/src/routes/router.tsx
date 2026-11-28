import { createBrowserRouter, Navigate } from 'react-router'
import { ProtectedRoute } from './ProtectedRoute'
import { PublisherRoute } from './PublisherRoute'
import { ReaderAccessRoute, ReaderHomeRoute, SupportAccessRoute } from './AccessRoutes'
import RouteError from '@/components/common/RouteError'
import NotFound from '@/app/NotFound'



import { MainLayout } from '@/components/layout/MainLayout'
import { AuthorLayout } from '@/components/layout/AuthorLayout'
import { PublisherLayout } from '@/components/layout/PublisherLayout'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { BareLayout } from '@/components/layout/BareLayout'
import { AuthLayout } from '@/components/layout/AuthLayout'


import { Login } from '@/features/auth/pages/Login'
import { Register } from '@/features/auth/pages/Register'



const lazyPage = <T extends Record<string, unknown>>(
  loader: () => Promise<T>,
  name: keyof T,
) => ({
  lazy: async () => ({ Component: (await loader())[name] as React.ComponentType }),
})



export const router = createBrowserRouter([


  {
    element: <AuthLayout />, //layout hiển thị
    errorElement: <RouteError />,
    children: [ //chứa các trang con
      { path: 'login', element: <Login /> },
      { path: 'register', element: <Register /> },
    ],
  },



  {
    path: 'onboarding',
    element: <ProtectedRoute />, // kiểm tra đăng nhập
    errorElement: <RouteError />,
    children: [
      {
        element: <ReaderAccessRoute />, //kiểm tra quyền reader
        children: [

          { index: true, ...lazyPage(() => import('@/features/catalog/pages/Onboarding'), 'Onboarding') },
        ],
      },
    ],
  },


  {
    path: '/',
    element: <MainLayout />,
    errorElement: <RouteError />,
    children: [ //tất cả các trang con dùng main layout
      {
        element: <ReaderHomeRoute />,
        children: [
          { index: true, ...lazyPage(() => import('@/features/catalog/pages/Home'), 'Home') },
          { path: 'manga', ...lazyPage(() => import('@/features/catalog/pages/Home'), 'Home') },
          { path: 'novel', ...lazyPage(() => import('@/features/catalog/pages/Home'), 'Home') },
        ],
      },
      { path: 'content/:id', ...lazyPage(() => import('@/features/content/pages/ContentDetail'), 'ContentDetail') },
      { path: 'profile/:id', ...lazyPage(() => import('@/features/profile/pages/Profile'), 'Profile') },
      { path: 'content/:id/read-manga/:chapterId', ...lazyPage(() => import('@/features/reader/pages/ReadManga'), 'ReadManga') },
      { path: 'content/:id/read-novel/:chapterId', ...lazyPage(() => import('@/features/reader/pages/ReadNovel'), 'ReadNovel') },
      {
        element: <ProtectedRoute />,

        children: [
          { path: 'library', ...lazyPage(() => import('@/features/library/pages/Library'), 'Library') },
          { path: 'history', ...lazyPage(() => import('@/features/reading-history/pages/History'), 'History') },
          { path: 'settings/preferences', ...lazyPage(() => import('@/features/catalog/pages/GenrePreferences'), 'GenrePreferences') },
          { path: 'inbox', ...lazyPage(() => import('@/features/notifications/pages/Inbox'), 'Inbox') },
          { path: 'earnings', ...lazyPage(() => import('@/features/creator/pages/shared/Earnings'), 'Earnings') },
          {
            element: <ReaderAccessRoute />,

            children: [
              { path: 'wallet', ...lazyPage(() => import('@/features/wallet/pages/Wallet'), 'Wallet') },
              { path: 'my-reports', ...lazyPage(() => import('@/features/reports/pages/MyReports'), 'MyReports') },
            ],
          },
          {
            element: <SupportAccessRoute />,

            children: [
              { path: 'support', ...lazyPage(() => import('@/features/support/pages/SupportTickets'), 'SupportTickets') },
              { path: 'support/:id', ...lazyPage(() => import('@/features/support/pages/SupportDetail'), 'SupportDetail') },
            ],
          },
          { path: 'assistant', ...lazyPage(() => import('@/features/ai/pages/AiAssistant'), 'AiAssistant') },
          { path: 'assistant/:contentId', ...lazyPage(() => import('@/features/ai/pages/AiAssistant'), 'AiAssistant') },
        ],
      },
    ],
  },


  {
    path: 'author',
    element: <ProtectedRoute />,
    errorElement: <RouteError />,
    children: [
      {
        element: <AuthorLayout />,
        children: [
          { index: true, element: <Navigate to="dashboard" replace /> },
          { path: 'dashboard', ...lazyPage(() => import('@/features/creator/pages/author/Dashboard'), 'AuthorDashboard') },
          { path: 'create', ...lazyPage(() => import('@/features/creator/pages/shared/CreateStory'), 'CreateStory') },
          { path: 'upload/manga', ...lazyPage(() => import('@/features/creator/pages/author/UploadManga'), 'UploadManga') },
          { path: 'upload/novel', ...lazyPage(() => import('@/features/creator/pages/author/UploadNovel'), 'UploadNovel') },
          { path: 'upload/translation', ...lazyPage(() => import('@/features/creator/pages/author/UploadTranslation'), 'UploadTranslation') },

          { path: 'content/:id/chapters/new', ...lazyPage(() => import('@/features/creator/pages/shared/UploadChapter'), 'SharedUploadChapter') },
          { path: 'content/:id/chapters/:chapterId/edit', ...lazyPage(() => import('@/features/creator/pages/shared/EditChapter'), 'SharedEditChapter') },
          { path: 'content/:id/edit', ...lazyPage(() => import('@/features/creator/pages/shared/EditStory'), 'SharedEditStory') },
        ],
      },
    ],
  },


  {
    path: 'publisher',
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Navigate to="catalog" replace /> },
      {
        element: <ProtectedRoute />,
        children: [

          {
            element: <BareLayout />,
            children: [
              { path: 'register', ...lazyPage(() => import('@/features/creator/pages/publisher/Register'), 'PublisherRegister') },
              { path: 'status', ...lazyPage(() => import('@/features/creator/pages/publisher/Status'), 'PublisherStatus') },
            ],
          },

          {
            element: <PublisherRoute />,
            children: [
              {
                element: <PublisherLayout />,
                children: [
                  { path: 'dashboard', element: <Navigate to="/publisher/catalog" replace /> },
                  { path: 'create', ...lazyPage(() => import('@/features/creator/pages/shared/CreateStory'), 'CreateStory') },
                  { path: 'catalog', ...lazyPage(() => import('@/features/creator/pages/publisher/SeriesCatalog'), 'SeriesCatalog') },
                  { path: 'translations', ...lazyPage(() => import('@/features/creator/pages/publisher/PublisherTranslations'), 'PublisherTranslations') },
                  { path: 'catalog/:id/resubmit', ...lazyPage(() => import('@/features/creator/pages/publisher/ResubmitSeries'), 'ResubmitSeries') },
                  { path: 'compliance', ...lazyPage(() => import('@/features/creator/pages/publisher/Compliance'), 'Compliance') },
                  { path: 'upload/manga', ...lazyPage(() => import('@/features/creator/pages/publisher/UploadManga'), 'PublisherUploadManga') },
                  { path: 'upload/novel', ...lazyPage(() => import('@/features/creator/pages/publisher/UploadNovel'), 'PublisherUploadNovel') },

                  { path: 'content/:id/chapters/new', ...lazyPage(() => import('@/features/creator/pages/shared/UploadChapter'), 'SharedUploadChapter') },
                  { path: 'content/:id/chapters/:chapterId/edit', ...lazyPage(() => import('@/features/creator/pages/shared/EditChapter'), 'SharedEditChapter') },
                  { path: 'content/:id/edit', ...lazyPage(() => import('@/features/creator/pages/shared/EditStory'), 'SharedEditStory') },
                ],
              },
            ],
          },
        ],
      },
    ],
  },


  {
    path: 'admin',
    element: <ProtectedRoute />,
    errorElement: <RouteError />,
    children: [
      {
        element: <AdminLayout />,
        children: [
          { index: true, element: <Navigate to="dashboard" replace /> },
          { path: 'dashboard', ...lazyPage(() => import('@/features/admin/pages/Dashboard'), 'AdminDashboard') },
          { path: 'review-queue', element: <Navigate to="/admin/content/unpublished" replace /> },
          { path: 'content/published', ...lazyPage(() => import('@/features/admin/pages/ContentManagement'), 'ContentManagement') },
          { path: 'content/unpublished', ...lazyPage(() => import('@/features/admin/pages/ReviewQueue'), 'ReviewQueue') },
          { path: 'chapters/pending', ...lazyPage(() => import('@/features/admin/pages/ChapterReviewQueue'), 'ChapterReviewQueue') },
          { path: 'chapters/:id', ...lazyPage(() => import('@/features/admin/pages/ChapterReview'), 'ChapterReview') },
          { path: 'content/:id', ...lazyPage(() => import('@/features/admin/pages/ContentDetail'), 'ContentDetail') },
          { path: 'reports', ...lazyPage(() => import('@/features/admin/pages/Reports'), 'Reports') },
          { path: 'comments', ...lazyPage(() => import('@/features/admin/pages/AdminComments'), 'AdminComments') },
          { path: 'novel-moderation', element: <Navigate to="/admin/content/unpublished" replace /> },
          { path: 'users', ...lazyPage(() => import('@/features/admin/pages/Users'), 'Users') },
          { path: 'tickets', ...lazyPage(() => import('@/features/admin/pages/AdminTickets'), 'AdminTickets') },
          { path: 'payments', ...lazyPage(() => import('@/features/admin/pages/Payments'), 'Payments') },
          { path: 'payouts', ...lazyPage(() => import('@/features/admin/pages/Payouts'), 'Payouts') },
          { path: 'ai', ...lazyPage(() => import('@/features/admin/pages/AiSettings'), 'AiSettings') },
        ],
      },
    ],
  },

  { path: '*', element: <NotFound /> },
])
