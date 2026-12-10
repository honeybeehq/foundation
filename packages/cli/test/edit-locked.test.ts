import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { createChain, parseDocument, projectDocument, type FdnNode } from 'foundation-engine'
import { skeletonDocumentEmpty } from '../src/commands/new.js'
import { editDocument } from '../src/edit.js'

const node = (id: string, attrs: Record<string, string>, children: FdnNode[] = []): FdnNode => ({ id, tag: 'div', attrs, style: {}, styleStates: {}, children })

let root: string
let file: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'edit-locked-'))
  file = join(root, 'board.fdn.html')
  const doc = skeletonDocumentEmpty('Locks')
  doc.body = [
    node('box-a', { 'data-fdn-name': 'Box A', 'data-fdn-locked': 'true' }, [node('child', { 'data-fdn-name': 'Child' }, [node('grandchild', {})])]),
    node('free', { 'data-fdn-name': 'Free' }, [node('holder', {}, [node('inner-lock', { 'data-fdn-name': 'Inner', 'data-fdn-locked': 'true' })])]),
  ]
  writeFileSync(file, projectDocument(doc))
  writeFileSync(`${file}.chain`, createChain(doc, { author: 'seed', message: 'init' }).save())
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

const lockedMessage = '"Box A" is locked in the design; ask the designer to unlock it in Layers'
const insideMessage = '"Child" is inside "Box A", which is locked in the design; ask the designer to unlock it in Layers'

it.each([
  ['set-style on the locked node', [{ op: 'set-style', id: 'box-a', prop: 'color', value: 'red' }], lockedMessage],
  ['set-style on a child', [{ op: 'set-style', id: 'child', prop: 'color', value: 'red' }], insideMessage],
  ['set-attr removing the lock', [{ op: 'set-attr', id: 'box-a', key: 'data-fdn-locked', value: null }], lockedMessage],
  ['set-text on a descendant', [{ op: 'set-text', id: 'grandchild', text: 'x' }], '"grandchild" is inside "Box A"'],
  ['move of the locked node', [{ op: 'move-node', id: 'box-a', parent: 'free', index: 0 }], lockedMessage],
  ['move of a child out', [{ op: 'move-node', id: 'child', parent: null, index: 0 }], insideMessage],
  ['move into the locked node', [{ op: 'move-node', id: 'free', parent: 'child', index: 0 }], insideMessage],
  ['insert into the locked node', [{ op: 'insert-node', parent: 'box-a', index: 0, node: node('new', {}) }], lockedMessage],
  ['delete of the locked node', [{ op: 'remove-node', id: 'box-a' }], lockedMessage],
  ['delete of a child', [{ op: 'remove-node', id: 'child' }], insideMessage],
  ['delete of a parent holding a lock', [{ op: 'remove-node', id: 'holder' }], '"Inner" is locked in the design'],
  ['a batch with one locked op', [{ op: 'set-style', id: 'free', prop: 'color', value: 'blue' }, { op: 'set-style', id: 'child', prop: 'color', value: 'red' }], insideMessage],
])('refuses %s and leaves the file unchanged', async (_name, ops, message) => {
  const before = readFileSync(file, 'utf8')
  const chain = readFileSync(`${file}.chain`)
  const result = await editDocument(file, ops, 'Edit', 'agent:test')
  expect(result.ok).toBe(false)
  if (result.ok) return
  expect(result.code).toBe('invalid-op')
  expect(result.message).toContain(message)
  expect(result.message.startsWith('refused: ')).toBe(true)
  expect(readFileSync(file, 'utf8')).toBe(before)
  expect(readFileSync(`${file}.chain`).equals(chain)).toBe(true)
})

it('allows edits outside locked layers, wraps included', async () => {
  const result = await editDocument(file, [{ op: 'set-style', id: 'free', prop: 'color', value: 'blue' }, { op: 'insert-node', parent: 'free', index: 0, node: node('wrap', {}) }, { op: 'move-node', id: 'holder', parent: 'wrap', index: 0 }], 'Wrap', 'agent:test')
  expect(result.ok).toBe(true)
})

it('has no agent override, and edits land once the lock is removed outside the agent path', async () => {
  const forced = await editDocument(file, [{ op: 'set-style', id: 'child', prop: 'color', value: 'red' }], 'Edit', 'agent:test', undefined, { force: true } as never)
  expect(forced.ok).toBe(false)
  const doc = parseDocument(readFileSync(file, 'utf8')).doc
  delete doc.body[0]!.attrs['data-fdn-locked']
  writeFileSync(file, projectDocument(doc))
  writeFileSync(`${file}.chain`, createChain(doc, { author: 'designer', message: 'Unlock Box A' }).save())
  const styled = await editDocument(file, [{ op: 'set-style', id: 'child', prop: 'color', value: 'red' }], 'Edit', 'agent:test')
  expect(styled.ok).toBe(true)
  const removed = await editDocument(file, [{ op: 'remove-node', id: 'child' }], 'Delete', 'agent:test')
  expect(removed.ok).toBe(true)
  expect(parseDocument(readFileSync(file, 'utf8')).doc.body.find((each) => each.id === 'box-a')?.children).toEqual([])
})
