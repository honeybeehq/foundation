import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createChain, projectDocument } from 'foundation-engine'
import type { WireServiceMessage } from 'foundation-protocol'
import { captureIo } from '../src/io.js'
import { runInspect } from '../src/commands/inspect.js'
import { createSession } from '../src/session/session.js'
import { skeletonDocument } from '../src/commands/new.js'
import { readPresence, writePresence } from '../src/presence.js'

describe('presence beats', () => {
  let dir: string
  let file: string
  let cache: string | undefined

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'fdn-presence-'))
    file = join(dir, 'board.fdn.html')
    cache = process.env.FOUNDATION_CACHE_DIR
    process.env.FOUNDATION_CACHE_DIR = join(dir, 'cache')
    const doc = skeletonDocument('Board')
    writeFileSync(file, projectDocument(doc))
    writeFileSync(`${file}.chain`, createChain(doc, { author: 'user:seed', message: 'init' }).save())
  })

  afterEach(() => {
    if (cache === undefined) delete process.env.FOUNDATION_CACHE_DIR
    else process.env.FOUNDATION_CACHE_DIR = cache
    rmSync(dir, { recursive: true, force: true })
  })

  it('inspect --node describes nodes and leaves a beat only with --author, without touching the document', async () => {
    const before = readFileSync(file, 'utf8')
    const quiet = captureIo()
    expect(await runInspect([file, '--node', 'n1,missing'], quiet)).toBe(0)
    expect(quiet.out).toContain('node missing: not found')
    expect(quiet.out.some((line) => line.startsWith('node n1: <'))).toBe(true)
    expect(readPresence(file)).toEqual([])

    expect(await runInspect([file, '--node', 'n1,missing', '--author', 'agent:a'], captureIo())).toBe(0)
    expect(readPresence(file)).toEqual([{ author: 'agent:a', nodeIds: ['n1'], verb: 'inspect', at: expect.any(String) }])
    expect(readFileSync(file, 'utf8')).toBe(before)
  })

  it('keeps one fresh beat per author and drops stale ones', () => {
    writePresence(file, { author: 'agent:a', nodeIds: ['n1'], verb: 'inspect' })
    writePresence(file, { author: 'agent:a', nodeIds: ['n2'], verb: 'inspect' })
    writePresence(file, { author: 'agent:b', nodeIds: ['n1'], verb: 'inspect' })
    expect(readPresence(file).map((beat) => `${beat.author}:${beat.nodeIds.join()}`)).toEqual(['agent:a:n2', 'agent:b:n1'])
    expect(readPresence(file, Date.now() + 60_000)).toEqual([])
  })

  it('sends presence only to sessions that opt in', () => {
    writePresence(file, { author: 'agent:a', nodeIds: ['n1'], verb: 'inspect' })
    const plain: WireServiceMessage[] = []
    const off = createSession({ path: file, send: (message) => plain.push(message), watch: false })
    off.receive(JSON.stringify({ t: 'hello', protocol: '0.2', client: 'test', author: '' }))
    off.sync()
    expect(plain.some((message) => message.t === 'presence')).toBe(false)
    off.close()

    const sent: WireServiceMessage[] = []
    const on = createSession({ path: file, send: (message) => sent.push(message), watch: false })
    on.receive(JSON.stringify({ t: 'hello', protocol: '0.2', client: 'test', author: '', presence: true }))
    expect(sent.find((message) => message.t === 'welcome')).toMatchObject({ features: expect.arrayContaining(['presence']) })
    expect(sent.filter((message) => message.t === 'presence')).toEqual([{ t: 'presence', beats: [expect.objectContaining({ author: 'agent:a', nodeIds: ['n1'] })] }])
    sent.length = 0
    on.sync()
    expect(sent.some((message) => message.t === 'presence')).toBe(false)
    writePresence(file, { author: 'agent:b', nodeIds: ['n2'], verb: 'inspect' })
    on.sync()
    expect(sent.filter((message) => message.t === 'presence').map((message) => message.t === 'presence' && message.beats.map((beat) => beat.author))).toEqual([['agent:a', 'agent:b']])
    on.close()
  })
})
