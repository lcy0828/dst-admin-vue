import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { fetchPublicRoom } from '../src/api/publicRoom.mjs'
import {
  directEndpoint, expireInvite, inviteToken, inviteURL, isLocalPanel, publicRoom, shareDraft, shareInput, shareLimits, shareTime
} from '../src/lib/roomShare.mjs'

const token = 'x'.repeat(41) + '_-'
const data = { name: 'Demo', expiresAt: new Date(Date.now() + 3600000).toISOString() }
const empty = { active: false, revision: 'initial' }
const active = { active: true, revision: 'rev2', host: 'example.test', port: 10999, token, ...data }

test('invite links are root-relative to the panel origin, with credentials and query strings dropped', () => {
  assert.equal(inviteURL('https://demo@panel.example.test:8443/dashboard?q=1#room', token), 'https://panel.example.test:8443/share#' + token)
  assert.equal(inviteURL('file:///broken', token), '')
  assert.equal(inviteURL('invalid', token), '')
  assert.equal(inviteToken('#' + token), token)
  for (const invalid of [token.slice(1), token + 'a', token + '/', token.slice(0, 42) + '+', ' ', null]) {
    assert.equal(inviteURL('https://panel.example.test', invalid), '')
    assert.equal(inviteToken('#' + invalid), '')
  }
  assert.equal(inviteToken('?token=' + token), '')
  for (const local of ['localhost', '[::1]', '192.168.1.4', '172.18.0.1', 'host.local', 'fd00::3']) assert.ok(isLocalPanel(local))
  assert.equal(isLocalPanel('panel.example.test'), false)
})

test('only game hosts and integer ports go into a two-argument connection code', () => {
  assert.deepEqual(directEndpoint('[2001:db8::5]', '65535'), { host: '2001:db8::5', port: 65535 })
  assert.deepEqual(directEndpoint('192.168.1.4', '1'), { host: '192.168.1.4', port: 1 })
  assert.deepEqual(directEndpoint('::ffff:192.168.1.4', 10999), { host: '192.168.1.4', port: 10999 })
  for (const host of ['', 'localhost', 'sub.localhost', 'game', '127.0.0.1', '127.1', '0x7f000001',
    '0.0.0.0', '256.0.0.1', '169.254.1.1', '224.0.0.1', '255.255.255.255', '::', '[::1]',
    '::ffff:127.0.0.1', '::ffff:a9fe:0102', 'fe80::1', 'ff02::1', '2001:db8::1%eth0',
    'https://game.test', 'game.test:1', 'game..test', 'a'.repeat(64) + '.test', 'user@game.test', 'game.test");print("x',
    'demo\n.test', 'demo\\test.test']) {
    assert.equal(directEndpoint(host, 10999), null, host)
    assert.equal(publicRoom({ ...active, host }).code, '', host)
  }
  for (const port of [null, -1, 0, 65536, 9.1, true, '1e3', '1+2', '10999)', [123]]) {
    assert.equal(directEndpoint('demo.test', port), null)
  }
  const guest = publicRoom({ ...active, password: 'hidden', command: 'ignored', code: 'ignored', players: ['private'] })
  assert.equal(guest.code, 'c_connect("example.test", 10999)')
  for (const key of ['token', 'password', 'players', 'command', 'revision']) assert.equal(key in guest, false)
})

test('new and rotated links require a duration, ordinary edits keep existing expiry and drop disabled connection fields', () => {
  const draft = shareDraft(active)
  assert.equal(shareDraft({ ...active, active: false }).direct, false)
  assert.deepEqual(shareInput(empty, shareDraft({}), 168), {
    revision: 'initial', rotate: false, announcement: '', rules: '', maintenance: '', validHours: 168
  })
  assert.equal(shareInput(empty, draft, 0), null)
  assert.equal(shareInput(active, draft, 0, true), null)
  assert.equal(shareInput(active, draft, 721, true), null)
  assert.deepEqual(shareInput(active, draft, 720, true), {
    revision: 'rev2', announcement: '', rules: '', maintenance: '', rotate: true, validHours: 720, host: 'example.test', port: 10999
  })
  assert.deepEqual(shareInput(active, { ...draft, direct: false, rules: ' hi ', token }, 0), {
    revision: 'rev2', rotate: false, announcement: '', rules: 'hi', maintenance: ''
  })
  assert.equal(shareInput(active, { ...draft, port: '' }, 0), null)
  assert.equal(shareInput(active, { ...draft, rules: 'a\x00b' }, 0), null)
  assert.equal(shareInput({ ...active, revision: '' }, draft, 0), null)
  for (const [key, limit] of Object.entries(shareLimits)) {
    const text = '🌲'.repeat(limit)
    assert.equal(shareInput(active, { ...draft, [key]: text }, 0)[key], text)
    assert.equal(shareInput(active, { ...draft, [key]: text + '!' }, 0), null)
  }
})

test('an explicitly unknown game name keeps the guest card without deriving defaults from private fields', async t => {
  const payload = { ...data, name: '', directoryName: 'hidden-directory', announcement: 'Welcome', online: 0,
    status: 'running', host: 'example.test', port: 10999 }
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data: payload, error: null }))
  const { room } = await fetchPublicRoom('#' + token)
  assert.equal(room.name, '')
  assert.equal(room.announcement, 'Welcome')
  assert.equal(room.status, 'running')
  assert.equal(room.online, 0)
  assert.equal(room.maxPlayers, null)
  assert.equal(room.passwordProtected, null)
  assert.equal(room.code, 'c_connect("example.test", 10999)')
  assert.equal('directoryName' in room, false)
  assert.equal(publicRoom({ ...payload, name: '  ' }).name, '')
  assert.equal(publicRoom({ ...payload, name: undefined }), null)
  assert.equal(publicRoom({ ...payload, name: null }), null)
  for (const known of [true, false]) assert.equal(publicRoom({ ...payload, passwordProtected: known }).passwordProtected, known)
  for (const unknown of [null, 'false', 0]) assert.equal(publicRoom({ ...payload, passwordProtected: unknown }).passwordProtected, null)
  assert.equal(publicRoom({ ...payload, maxPlayers: 12 }).maxPlayers, 12)
})

test('unconfirmed player counts stay distinct from zero, with no invented season or age', () => {
  assert.equal(publicRoom(null), null)
  assert.equal(publicRoom({ name: 'No expiry' }), null)
  assert.equal(publicRoom({ ...data, online: 0, status: 'stopped' }).online, 0)
  for (const online of [undefined, -1, '0', null, Infinity, 1.5]) {
    const room = publicRoom({ ...data, status: '__proto__', season: 'missing', online })
    assert.equal(room.online, null)
    assert.equal(room.status, 'unknown')
    assert.equal(room.season, '')
    assert.equal(room.day, null)
  }
  const known = publicRoom({ ...data, status: 'partial', online: 1, day: 5, season: 'winter' })
  assert.equal(known.status, 'partial')
  assert.equal(known.day, 5)
  assert.equal(known.season, 'winter')
  assert.equal(shareTime('bad', 'zh-CN'), '')
  assert.ok(shareTime(data.expiresAt, 'en-US'))
})

test('invites expire locally without polling, long lifetimes re-arm only one timer', t => {
  let expired = 0
  const duration = 30 * 24 * 3600 * 1000
  const start = Date.now()
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start })
  const at = ms => new Date(start + ms).toISOString()
  expireInvite(at(-1), () => expired++)
  const cancel = expireInvite(at(10), () => expired++)
  cancel()
  expireInvite(at(duration), () => expired++)
  t.mock.timers.tick(2147483647)
  assert.equal(expired, 1)
  t.mock.timers.tick(duration - 2147483647)
  assert.equal(expired, 2)
})

test('guest request only posts a validated fragment to the anonymous same-origin endpoint', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({ data, error: null }))
  assert.deepEqual(await fetchPublicRoom('?token=' + token), { error: 'expired' })
  assert.equal(mock.mock.callCount(), 0)
  const signal = new AbortController().signal
  assert.deepEqual(await fetchPublicRoom('#' + token, signal), { room: publicRoom(data) })
  assert.equal(mock.mock.callCount(), 1)
  const [url, opts] = mock.mock.calls[0].arguments
  assert.equal(url, '/api/v2/public/room-share')
  assert.deepEqual(opts, {
    method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
    mode: 'same-origin', referrerPolicy: 'no-referrer', signal,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ token })
  })
})

test('guest failures hide raw errors and never redirect or retry', async t => {
  const mock = t.mock.method(globalThis, 'fetch')
  for (const [status, expected] of [[400, 'expired'], [404, 'expired'], [410, 'expired'], [429, 'limited'], [500, 'failed']]) {
    mock.mock.mockImplementation(async () => new Response('internal error', { status }))
    assert.deepEqual(await fetchPublicRoom('#' + token), { error: expected })
  }
  mock.mock.mockImplementation(async () => Response.json({ data: { ...data, expiresAt: new Date(1).toISOString() } }))
  assert.deepEqual(await fetchPublicRoom('#' + token), { error: 'expired' })
  mock.mock.mockImplementation(async () => { throw new Error('network failure') })
  assert.deepEqual(await fetchPublicRoom('#' + token), { error: 'failed' })
  assert.equal(mock.mock.callCount(), 7)
})

test('manager uses generated paths, revision bodies and the panel session for all sharing operations', async t => {
  const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' })
  t.after(() => server.close())
  const { default: client } = await server.ssrLoadModule('/src/api/v2.js')
  const { roomShares } = await server.ssrLoadModule('/src/api/roomShares.js')
  const calls = []
  client.defaults.adapter = async config => {
    calls.push(config)
    return { config, status: 200, data: { data: empty, error: null } }
  }
  const signal = new AbortController().signal
  const input = shareInput(empty, shareDraft({}), 168)
  assert.throws(() => roomShares.get('bad/id'), /Invalid path/)
  assert.deepEqual(await roomShares.get('room a', signal), empty)
  await roomShares.save('room a', input)
  await roomShares.revoke('room a', 'rev2')
  assert.deepEqual(calls.map(c => c.method), ['get', 'put', 'delete'])
  assert.ok(calls.every(c => c.url === '/rooms/room%20a/share' && c.withCredentials && !c.params && c.runtimeTarget === false))
  assert.equal(calls[0].signal, signal)
  assert.deepEqual(JSON.parse(calls[1].data), input)
  assert.deepEqual(JSON.parse(calls[2].data), { revision: 'rev2' })
})
