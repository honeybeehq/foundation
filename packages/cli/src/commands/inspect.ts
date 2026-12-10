/**
 * `foundation inspect <file>` — summary: title, counts of params/states/
 * components/nodes, validation status (API.md CLI section). `--node a,b`
 * adds per-node facts; with `--author`, also leaves an ephemeral "inspect"
 * presence beat for live sessions (never written to the document).
 */
import { readFileSync } from 'node:fs'
import { parseDocument, validateDocument } from 'foundation-engine'
import type { FdnNode } from 'foundation-engine'
import type { CliIO } from '../io.js'
import { flagString, parseArgs } from '../argv.js'
import { nodeFacts, nodeIdList, writePresence } from '../presence.js'

function countNodes(nodes: FdnNode[]): number {
  let n = 0
  for (const node of nodes) n += 1 + countNodes(node.children)
  return n
}

export async function runInspect(args: string[], io: CliIO): Promise<number> {
  const { positionals, flags } = parseArgs(args)
  const file = positionals[0]
  if (!file) {
    io.stderr('usage: foundation inspect <file> [--node ID[,ID]] [--author AUTHOR]')
    return 2
  }

  let source: string
  try {
    source = readFileSync(file, 'utf8')
  } catch (err) {
    io.stderr(`could not read ${file}: ${err instanceof Error ? err.message : String(err)}`)
    return 2
  }

  const { doc } = parseDocument(source)
  const result = validateDocument(doc)
  const errorCount = result.issues.filter((i) => i.severity === 'error').length
  const warningCount = result.issues.filter((i) => i.severity === 'warning').length
  const infoCount = result.issues.filter((i) => i.severity === 'info').length
  const nodeCount = countNodes(doc.body) + doc.components.reduce((sum, c) => sum + countNodes(c.body), 0)

  io.stdout(`title: ${doc.title ?? '(untitled)'}`)
  io.stdout(`params: ${doc.params.length}`)
  io.stdout(`states: ${doc.states.length}`)
  io.stdout(`components: ${doc.components.length}`)
  if (doc.componentSets?.length) io.stdout(`component sets: ${doc.componentSets.length}`)
  io.stdout(`nodes: ${nodeCount}`)
  io.stdout(`valid: ${result.valid}`)
  io.stdout(`issues: ${result.issues.length} (${errorCount} error, ${warningCount} warning, ${infoCount} info)`)

  const ids = nodeIdList(flagString(flags, 'node'))
  if (ids.length > 0) {
    const facts = nodeFacts(doc, ids)
    for (const node of facts.nodes) {
      io.stdout(`node ${node.id}: <${node.tag}>${node.name ? ` "${node.name}"` : ''}${node.children ? ` ${node.children} children` : ''}${node.text ? ` text ${JSON.stringify(node.text)}` : ''}`)
    }
    for (const id of facts.missing) io.stdout(`node ${id}: not found`)
    const author = flagString(flags, 'author')
    if (author && facts.nodes.length > 0) writePresence(file, { author, nodeIds: facts.nodes.map((node) => node.id), verb: 'inspect' })
  }

  return result.valid ? 0 : 1
}
