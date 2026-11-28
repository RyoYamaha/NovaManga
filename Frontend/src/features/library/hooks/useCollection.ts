import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { libraryService } from '@/features/library/api/library.service'
import { useAuthStore } from '@/stores/auth-store'
import type { CollectionKind } from '../types/collection'

export type { CollectionKind } from '../types/collection'





export function useCollection(kind: CollectionKind) {
  const isAuth = useAuthStore((s) => !!s.user)
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: [kind] })
  const refreshNotifications = () => {
    qc.invalidateQueries({ queryKey: ['notifications'] })
    qc.invalidateQueries({ queryKey: ['unread-count'] })
  }


  const query = useQuery({
    queryKey: [kind],
    enabled: isAuth,
    queryFn: async () => (await libraryService.getCollection(kind)).data,
  })


  const add = useMutation({
    mutationFn: (contentId: string) => libraryService.add(kind, contentId),
    onSuccess: () => {
      invalidate()
      refreshNotifications()
    },
  })


  const remove = useMutation({
    mutationFn: (contentId: string) => libraryService.remove(kind, contentId),
    onSuccess: invalidate,
  })


  const has = (contentId: string) => !!query.data?.some((e) => e.contentId === contentId)


  return { ...query, add, remove, has }
}
