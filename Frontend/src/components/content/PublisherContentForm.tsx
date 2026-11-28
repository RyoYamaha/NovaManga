import { ContentForm } from './ContentForm'
import type { ContentType } from '@/types/content'

interface Props {
  type: ContentType
}





export function PublisherContentForm({ type }: Props) {
  return <ContentForm type={type} targetRole="publisher" />
}

export default PublisherContentForm
