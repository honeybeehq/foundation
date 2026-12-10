/**
 * Ephemeral, per-machine presence beats ("agent X is inspecting these nodes").
 * Never part of the document or its chain: each author's latest beat is one
 * small JSON file under ~/.foundation/presence/<file hash>/, written
 * best-effort and read back only while fresh. Sessions opt in via
 * hello.presence.
 */
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import type { FdnDocument, FdnNode } from 'foundation-engine'
import type { PresenceBeat, PresenceVerb } from 'foundation-protocol'

export const PRESENCE_TTL_MS = 20_000

const digest = (value: string): string => createHash('sha256').update(value).digest('hex').slice(0, 32)

function canonicalPath(file: string): string {
  try {
    return realpathSync(file)
  } catch {
    return resolve(file)
  }
}

export function presenceDir(file: string): string {
  return join(process.env.FOUNDATION_CACHE_DIR ?? join(homedir(), '.foundation'), 'presence', digest(canonicalPath(file)))
}

export function writePresence(file: string, beat: { author: string; nodeIds: string[]; verb: PresenceVerb }): boolean {
  if (!beat.author || beat.nodeIds.length === 0) return false
  const dir = presenceDir(file)
  const path = join(dir, `${digest(beat.author)}.json`)
  const temp = `${path}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    writeFileSync(temp, JSON.stringify({ author: beat.author, nodeIds: beat.nodeIds, verb: beat.verb, at: new Date().toISOString() }))
    renameSync(temp, path)
    return true
  } catch {
    rmSync(temp, { force: true })
    return false
  }
}

function readBeat(path: string): PresenceBeat | null {
  try {
    const value: unknown = JSON.parse(readFileSync(path, 'utf8'))
    if (typeof value !== 'object' || value === null) return null
    const { author, nodeIds, verb, at } = value as Record<string, unknown>
    if (typeof author !== 'string' || typeof at !== 'string' || verb !== 'inspect') return null
    if (!Array.isArray(nodeIds) || !nodeIds.every((id) => typeof id === 'string')) return null
    return { author, nodeIds, verb, at }
  } catch {
    return null
  }
}

export function readPresence(file: string, now = Date.now(), ttlMs = PRESENCE_TTL_MS): PresenceBeat[] {
  const dir = presenceDir(file)
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch {
    return []
  }
  const beats: PresenceBeat[] = []
  for (const name of names) {
    if (!name.endsWith('.json')) continue
    const beat = readBeat(join(dir, name))
    const age = beat ? now - Date.parse(beat.at) : Number.POSITIVE_INFINITY
    if (beat && age <= ttlMs) beats.push(beat)
    else if (!(age <= ttlMs * 3)) rmSync(join(dir, name), { force: true })
  }
  return beats.sort((a, b) => a.author.localeCompare(b.author))
}

export interface NodeFacts { id: string; tag: string; name: string | null; text: string | null; children: number }

function findNode(nodes: FdnNode[], id: string): FdnNode | null {
  for (const node of nodes) {
    if (node.id === id) return node
    const found = findNode(node.children, id)
    if (found) return found
  }
  return null
}

export function nodeFacts(doc: FdnDocument, ids: string[]): { nodes: NodeFacts[]; missing: string[] } {
  const nodes: NodeFacts[] = []
  const missing: string[] = []
  for (const id of ids) {
    const node = findNode(doc.body, id) ?? doc.components.reduce<FdnNode | null>((found, c) => found ?? findNode(c.body, id), null)
    if (!node) {
      missing.push(id)
      continue
    }
    const text = node.text?.trim() ?? ''
    nodes.push({ id, tag: node.tag, name: node.attrs['data-fdn-name'] ?? null, text: text ? text.slice(0, 120) : null, children: node.children.length })
  }
  return { nodes, missing }
}

export function nodeIdList(value: unknown): string[] {
  const parts = Array.isArray(value) ? value : typeof value === 'string' ? [value] : []
  return [...new Set(parts.flatMap((part) => typeof part === 'string' ? part.split(',') : []).map((id) => id.trim()).filter(Boolean))]
}
