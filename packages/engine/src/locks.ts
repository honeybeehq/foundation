import type { FdnDocument, FdnNode, NodeId, PatchOp } from './types.js'
import { indexNodes, type NodeLocation } from './chain/model.js'

export const LOCK_ATTR = 'data-fdn-locked'

export interface LockRefusal {
  nodeId: NodeId
  lockedId: NodeId
  message: string
}

const NODE_OPS = new Set(['set-attr', 'set-style', 'set-style-ref', 'set-text', 'set-when', 'remove-node', 'move-node'])

const displayName = (node: FdnNode): string => node.attrs['data-fdn-name'] || node.id

function lockHolder(index: Map<NodeId, NodeLocation>, id: NodeId | null): FdnNode | null {
  let current = id
  while (current !== null) {
    const loc = index.get(current)
    if (!loc) return null
    if (loc.node.attrs[LOCK_ATTR] !== undefined) return loc.node
    current = loc.parent
  }
  return null
}

function lockedWithin(node: FdnNode): FdnNode | null {
  if (node.attrs[LOCK_ATTR] !== undefined) return node
  for (const child of node.children) {
    const found = lockedWithin(child)
    if (found) return found
  }
  return null
}

function refusal(index: Map<NodeId, NodeLocation>, targetId: NodeId, holder: FdnNode): LockRefusal {
  const target = index.get(targetId)?.node
  const subject = !target || target.id === holder.id
    ? `"${displayName(holder)}" is locked in the design`
    : `"${displayName(target)}" is inside "${displayName(holder)}", which is locked in the design`
  return { nodeId: targetId, lockedId: holder.id, message: `refused: ${subject}; ask the designer to unlock it in Layers` }
}

export function lockRefusal(doc: FdnDocument, ops: readonly PatchOp[]): LockRefusal | null {
  const index = indexNodes(doc.body)
  for (const op of ops) {
    if (NODE_OPS.has(op.op) && 'id' in op) {
      const holder = lockHolder(index, op.id)
      if (holder) return refusal(index, op.id, holder)
    }
    if (op.op === 'remove-node') {
      const node = index.get(op.id)?.node
      const inner = node ? lockedWithin(node) : null
      if (inner) return refusal(index, inner.id, inner)
    }
    if (op.op === 'insert-node' || op.op === 'move-node') {
      const holder = lockHolder(index, op.parent)
      if (holder) return refusal(index, op.parent!, holder)
    }
  }
  return null
}
