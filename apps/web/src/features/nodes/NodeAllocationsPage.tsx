import { useSearchParams } from 'react-router-dom'
import { useParams } from 'react-router-dom'
import { EmptyState } from '@/components/ui/helpers'
import { Network } from 'lucide-react'
import { NodeAllocationsPanel } from '@/features/nodes/NodeAllocationsPanel'
import { useData } from '@/store/DataProvider'

export function NodeAllocationsPage() {
  const { nodeId } = useParams<{ nodeId: string }>()
  const [searchParams] = useSearchParams()
  const { data } = useData()
  const node = data.nodes.find((item) => item.id === nodeId)
  const returnTo = searchParams.get('returnTo') || undefined

  if (!nodeId) {
    return <EmptyState icon={<Network />} title="Node not found" description="No node selected." />
  }

  return <NodeAllocationsPanel nodeId={nodeId} returnTo={returnTo} />
}
