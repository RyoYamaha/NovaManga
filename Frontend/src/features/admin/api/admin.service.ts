import { api } from '@/lib/api'
import type { AdminChapterDetail, AdminPendingChapter, ReviewQueue } from '@/features/admin/types/admin'
import type { ContentDetailData, ContentListItem } from '@/types/content'

export interface AdminUser {
  id: string
  username: string
  email: string
  role: 'Reader' | 'Author' | 'Publisher' | 'Admin'
  bio: string | null
  isLocked: boolean
  createdAt: string
}

export interface AdminUserInput {
  username: string
  email: string
  role: 'Reader' | 'Author' | 'Publisher'
  bio?: string
}

export interface AdminComment {
  id: string
  body: string
  parentCommentId: string | null
  createdAt: string
  pendingReportCount: number
  user: { id: string; username: string }
  content: { id: string; title: string }
}

export const adminService = {
  getReviewQueue: async () => (await api.get<ReviewQueue>('/admin/review-queue')).data,
  getAllContents: async () => (await api.get<ContentListItem[]>('/admin/content')).data,
  getContentDetail: async (id: string) =>
    (await api.get<ContentDetailData>(`/admin/content/${id}`)).data,
  getComments: async () => (await api.get<AdminComment[]>('/admin/comments')).data,
  hideComment: (id: string) => api.delete(`/admin/comments/${id}`),
  getPendingChapters: async () =>
    (await api.get<AdminPendingChapter[]>('/admin/chapters/pending')).data,
  getChapterDetail: async (id: string) => (await api.get<AdminChapterDetail>(`/admin/chapters/${id}`)).data,
  approveContent: (id: string) => api.patch(`/admin/content/${id}/approve`),
  rejectContent: (id: string, reason?: string) => api.patch(`/admin/content/${id}/reject`, { reason }),
  approveChapter: (id: string) => api.patch(`/admin/chapters/${id}/approve`),
  rejectChapter: (id: string) => api.patch(`/admin/chapters/${id}/reject`),
  hideContent: (id: string) => api.patch(`/admin/content/${id}/hide`),
  restoreContent: (id: string) => api.patch(`/admin/content/${id}/restore`),

  verifyPublisher: (id: string) => api.patch(`/admin/publishers/${id}/verify`),
  rejectPublisher: (id: string) => api.patch(`/admin/publishers/${id}/reject`),
  getPublisherDocument: (id: string) =>
    api.get<{ url: string; previewUrls: string[]; type: 'application/pdf' | 'image' }>(
      `/admin/publishers/${id}/document`,
    ),

  lockUser: (id: string) => api.patch(`/admin/users/${id}/lock`),
  unlockUser: (id: string) => api.patch(`/admin/users/${id}/unlock`),
  getUsers: async () => (await api.get<AdminUser[]>('/admin/users')).data,
  updateUser: (id: string, data: AdminUserInput) =>
    api.patch<AdminUser>(`/admin/users/${id}`, data),
}
