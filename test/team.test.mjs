import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'
import { createRenderer, h, ssrContextKey } from 'vue'
import { createI18n } from 'vue-i18n'
import { routerKey } from 'vue-router'
import { allowedRooms, credentialCatalog, intersectGrants, memberPayload, memberSession, recordStatus, roleDefaults, togglePermission, validGrants } from '../src/lib/team.mjs'
import { hasWorldSample, playerActions, playerOperation, receiptState, roomOperation } from '../src/lib/memberOperations.mjs'
import { authenticatedDestination } from '../src/lib/initialSetup.mjs'
import { aiTokenInput } from '../src/lib/aiSettings.mjs'
import { requestErrorMessage } from '../src/lib/requestErrors.mjs'
import { globalJobKindLabel } from '../src/i18n/globalJobMessages.js'

const room = { id: 'one', name: 'Test room' }
const player = { id: 'demo-player', roomId: room.id, online: true, worldId: 'ground', worldConfirmed: true, presenceStatus: 'live' }
const grants = ['room.view', 'players.view']
const member = { username: 'demo', role: 'viewer', roomIds: [room.id], permissions: grants }
const session = { authenticated: true, user: member }
const settle = () => new Promise(resolve => setImmediate(resolve))
let server, api, teamAPI, messages
before(async () => {
  server = await createServer({
    server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom',
    // Theme initialization touches the browser DOM. It is outside this setup-only renderer.
    plugins: [{ name: 'test-theme', enforce: 'pre', load(id) {
      if (id.endsWith('/src/utils/themeManager.js')) return 'export const THEMES = {}; export default {}'
    } }]
  })
  api = await server.ssrLoadModule('/src/api/v2.js')
  teamAPI = (await server.ssrLoadModule('/src/api/team.js')).teamAPI
  messages = (await server.ssrLoadModule('/src/i18n/messages.js')).messages
})
after(() => server?.close())

async function mount(t, path, props = {}) {
  const { default: component } = await server.ssrLoadModule('/src/' + path + '.vue')
  const renderer = createRenderer({
    createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
    insert() {}, remove() {}, patchProp() {}, setElementText() {}, setText() {}, parentNode: () => null, nextSibling: () => null
  })
  let state
  const wrapped = { ...component, setup: (props, context) => (state = component.setup(props, context)), render: () => null }
  const app = renderer.createApp({ render: () => h(wrapped, props) })
  app.provide(ssrContextKey, { modules: new Set() })
  app.provide(routerKey, { replace: () => assert.fail('unexpected redirect') })
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages }))
  app.mount({})
  t.after(() => app.unmount())
  await settle()
  return state
}

function mock(t, reply = () => ({})) {
  const previous = api.default.defaults.adapter
  t.after(() => { api.default.defaults.adapter = previous })
  const calls = []
  api.default.defaults.adapter = async config => {
    calls.push(config)
    return { config, status: 200, data: { data: await reply(config), error: null } }
  }
  return calls
}

test('members cannot follow owner links, even on first login or with an unknown future role', () => {
  assert.equal(authenticatedDestination({ ...session, onboarding: { required: true } }, '/system/settings'), '/my-rooms')
  assert.equal(memberSession({ authenticated: true, user: { role: 'future' } }), true)
  for (const user of [{}, { role: 'owner' }]) {
    assert.equal(memberSession({ authenticated: true, user }), false)
    assert.equal(authenticatedDestination({ authenticated: true, user }, '/dashboard'), '/dashboard')
  }
  assert.deepEqual(allowedRooms([room, { id: 'other' }], member), [room])
  assert.deepEqual(allowedRooms([room], {}), [])
})

test('custom grants are explicit, preserve the minimum read permissions and do not mutate presets', () => {
  const catalog = { roles: [{ id: 'viewer', permissions: grants }] }
  const selected = roleDefaults(catalog, 'viewer')
  selected.push('chat.view')
  assert.deepEqual(catalog.roles[0].permissions, ['room.view', 'players.view'])
  assert.deepEqual(togglePermission(['room.view'], 'room.view', false), ['room.view'])
  const enabled = togglePermission(['room.view'], 'players.kick', true)
  assert.ok(enabled.includes('players.view'))
  assert.deepEqual(togglePermission(enabled, 'players.view', false), ['room.view'])
  assert.equal(validGrants({ ...member, permissions: ['room.view', 'players.give'] }), false)
  assert.equal(validGrants({ ...member, role: 'owner' }), false)
  assert.equal(validGrants({ ...member, roomIds: [] }), false)
  assert.equal(validGrants({ ...member, roomIds: Array.from({ length: 65 }, (_, n) => String(n)) }), false)
  assert.deepEqual(memberPayload({ ...member, username: ' demo ', id: 7, revision: 2, password: '', confirmPassword: 'ignored' }),
    { ...member, disabled: false, revision: 2 })
})

test('MCP profiles remain compatible, with optional additional restrictions requiring a room and explicit grants', () => {
  const legacy = { name: 'demo', days: 1, profile: 'panel-manage', roomIds: [] }
  assert.deepEqual(aiTokenInput(legacy), legacy)
  assert.equal(aiTokenInput({ ...legacy, role: 'admin', permissions: grants }), null)
  assert.equal(aiTokenInput({ ...legacy, role: 'admin', roomIds: ['one'], permissions: [] }), null)
  const scoped = { ...legacy, role: 'viewer', profile: 'game-manage', roomIds: ['one'], permissions: grants }
  assert.deepEqual(aiTokenInput(scoped), scoped)
})

test('key permissions and presets use the server profile matrix, drop unavailable actions and never grow when profiles switch back', () => {
  const actions = [...grants, 'players.give', 'chat.view']
  const catalog = {
    roles: [{ id: 'admin', permissions: actions }],
    permissions: actions.map(id => ({ id, profiles: id === 'players.give' ? ['game-manage'] : ['game-read', 'game-manage'] }))
  }
  const reads = credentialCatalog(catalog, 'game-read')
  const writes = credentialCatalog(catalog, 'game-manage')
  assert.deepEqual(roleDefaults(reads, 'admin'), [...grants, 'chat.view'])
  assert.deepEqual(reads.permissions.map(item => item.id), [...grants, 'chat.view'])
  assert.deepEqual(roleDefaults(writes, 'admin'), actions)
  const narrowed = intersectGrants([...grants, 'players.give'], reads)
  assert.deepEqual(narrowed, grants)
  assert.deepEqual(intersectGrants(narrowed, writes), grants)
  assert.deepEqual(roleDefaults(catalog, 'admin'), actions)
  assert.equal(credentialCatalog(catalog, 'future'), null)
  assert.equal(credentialCatalog(null, 'game-manage'), null)
  const legacy = { ...catalog, permissions: actions.map(id => ({ id })) }
  assert.deepEqual(credentialCatalog(legacy, 'game-read'), legacy)
  catalog.permissions[1].profiles = []
  assert.deepEqual(roleDefaults(credentialCatalog(catalog, 'game-manage'), 'admin'), ['room.view', 'chat.view'])
})

test('operation history distinguishes accepted requests from job completion and partial outcomes', () => {
  assert.equal(recordStatus({ status: 202 }).id, 'submitted')
  assert.equal(recordStatus({ status: 200, jobId: 'one' }).id, 'submitted')
  assert.equal(recordStatus({ status: 202, jobStatus: 'failed', jobOutcome: 'partial' }).id, 'partial')
  assert.equal(recordStatus({ status: 202, jobStatus: 'succeeded', jobOutcome: 'partial' }).id, 'partial')
  assert.equal(recordStatus({ status: 202, jobStatus: 'failed' }).id, 'failed')
  assert.equal(recordStatus({ status: 403 }).id, 'denied')
  assert.equal(recordStatus({ status: 200 }).id, 'received')
  for (const locale of ['zh-CN', 'en-US']) {
    assert.ok(messages[locale].team.result.partial)
    assert.equal(globalJobKindLabel('room.save', key => key.split('.').reduce((current, k) => current[k], messages[locale])), messages[locale].team.actions.save)
    assert.notEqual(requestErrorMessage({ status: 409, code: 'MEMBER_CONFLICT' }, locale), requestErrorMessage({ status: 409, code: 'ROOM_BUSY' }, locale))
  }
})

test('member list, changes, deletion and operation filters use controller API contracts', async t => {
  const calls = mock(t)
  const body = memberPayload({ ...member, id: 3, revision: 4 })
  await teamAPI.members()
  await teamAPI.save(null, memberPayload(member))
  await teamAPI.save(3, body)
  await teamAPI.remove(3, 4)
  const query = { source: 'mcp', actor: 'demo', roomId: 'one', limit: 25, offset: 0 }
  await teamAPI.records(query)
  assert.deepEqual(calls.map(({ method, url }) => [method, url]), [
    ['get', '/system/members'], ['post', '/system/members'], ['put', '/system/members/3'],
    ['delete', '/system/members/3'], ['get', '/system/operation-records']
  ])
  assert.deepEqual(JSON.parse(calls[2].data), body)
  assert.deepEqual(calls[3].params, { revision: 4 })
  assert.deepEqual(calls[4].params, query)
  assert.ok(calls.every(c => c.runtimeTarget === false))
})

test('member workspace only reads authorized room data and rejects owner-only actions', async t => {
  const calls = mock(t, ({ url }) => {
    if (url === '/auth/session') return session
    if (url === '/rooms') return { items: [room, { id: 'other' }] }
    if (url.endsWith('/worlds')) return { items: [{ id: 'ground', name: 'Master' }] }
    return { items: [{ worldId: 'ground', observedAt: '0001-01-01T00:00:00Z' }] }
  })
  const view = await mount(t, 'views/MemberRooms')
  assert.deepEqual(view.rooms.value, [room])
  const page = await mount(t, 'components/team/MemberWorkspace', { room, permissions: ['room.view'] })
  assert.equal(page.showPlayers.value, false)
  assert.equal(page.showChat.value, false)
  assert.deepEqual(page.actions.value, [])
  await page.run('start')
  await page.run('reset-worlds')
  assert.deepEqual(calls.map(c => c.url), ['/auth/session', '/rooms', '/rooms/one/worlds', '/rooms/one/world-states'])
  assert.equal(hasWorldSample(page.worlds.value[0].snapshot), false)
  assert.equal(hasWorldSample({ observedAt: '2025-01-01T03:00:00Z' }), true)
  assert.equal(hasWorldSample(null), false)
})

test('same-name rooms show their directories in grants and confirmations while retaining raw names for ban requests', async t => {
  const items = [{ ...room, directoryName: 'alpha' }, { ...room, id: 'two', directoryName: 'beta' }]
  const expected = ['Test room · alpha', 'Test room · beta']
  const originalSession = api.authAPI.session
  t.after(() => { api.authAPI.session = originalSession })
  api.authAPI.session = async () => ({ ...session, user: { ...member, roomIds: ['one', 'two'] } })
  mock(t, ({ url }) => url === '/rooms' ? { items } : { items: [], permissions: [] })
  const settings = await mount(t, 'views/TeamSettings')
  assert.deepEqual([...settings.roomNames.value.values()], expected)
  const keys = await mount(t, 'components/ai/AIConnections', { config: { enabled: true } })
  assert.deepEqual(keys.rooms.value.map(choice => choice.name), expected)
  const view = await mount(t, 'views/MemberRooms')
  assert.deepEqual(view.rooms.value.map(choice => choice.displayName), expected)
  view.roomId.value = 'two'
  const target = view.active.value
  const workspace = await mount(t, 'components/team/MemberWorkspace', { room: target, permissions: ['room.stop', 'room.restart'] })
  const dialogs = []
  const { registerFeedbackHost } = await server.ssrLoadModule('/src/lib/feedback.js')
  t.after(registerFeedbackHost(request => { dialogs.push(request.message); request.reject() }))
  await workspace.run('stop')
  await workspace.run('restart')
  assert.equal(dialogs.length, 2)
  assert.ok(dialogs.every(message => message.includes(expected[1])))
  const [, request] = playerOperation(target, { ...player, roomId: 'two' }, 'banRoomPlayer', { reason: 'demo', duration: '1d' })
  assert.equal(request.path.roomId, 'two')
  assert.equal(request.body.confirmation, room.name)
})

test('player search never includes access lists and stale records cannot receive live actions', async t => {
  const stale = { ...player, presenceStatus: 'stale' }
  const permissions = [...grants, 'players.inventory', 'players.kick', 'players.give', 'players.modes']
  const calls = mock(t, () => ({ items: [stale], total: 1 }))
  const page = await mount(t, 'components/team/MemberPlayers', { room, permissions })
  assert.deepEqual(calls[0].params, { scope: 'current', includeAccessLists: false, query: '', limit: 25, offset: 0 })
  assert.deepEqual(page.rows.value[0].actions, ['getRoomPlayerInventory'])
  assert.deepEqual(playerActions({ ...player, presenceConflict: true }, permissions), ['getRoomPlayerInventory'])
  assert.deepEqual(playerActions({ ...player, worldConfirmed: false }, permissions), ['getRoomPlayerInventory'])
  assert.deepEqual(playerActions(player, permissions), ['getRoomPlayerInventory', 'giveRoomPlayerItem', 'setRoomPlayerGodMode', 'setRoomPlayerCreativeMode', 'kickRoomPlayer'])
  page.draft.value = ' demo '
  await page.load()
  assert.equal(calls[1].params.query, 'demo')
  assert.ok(calls.every(c => c.url === '/rooms/one/players'))
})

test('room actions cannot submit forced stops, settings changes or destructive backup modes', () => {
  for (const action of ['start', 'stop', 'restart', 'save']) {
    assert.deepEqual(roomOperation('one', action), ['runRoomAction', { path: { roomId: 'one', action }, body: {} }])
  }
  assert.deepEqual(roomOperation('one', 'createDistributedBackupSet'), ['createDistributedBackupSet', { path: { roomId: 'one' }, body: { mode: 'hot-consistent' } }])
  assert.throws(() => roomOperation('one', 'reset-worlds'))
  assert.throws(() => roomOperation('one', '__proto__'))
})

test('player writes use the selected identity, world and explicit mode state only', () => {
  const body = (action, options) => playerOperation(room, player, action, options)[1].body
  assert.deepEqual(body('banRoomPlayer', { reason: ' demo ', duration: '1d' }), { reason: 'demo', duration: '1d', confirmation: room.name })
  assert.deepEqual(body('unbanRoomPlayer'), { confirmation: room.name })
  assert.deepEqual(body('resurrectRoomPlayer'), { worldId: 'ground', confirmation: player.id })
  assert.deepEqual(body('kickRoomPlayer'), { worldId: 'ground', confirmation: player.id })
  assert.deepEqual(body('setRoomPlayerGodMode', { enabled: false }), { worldId: 'ground', enabled: false })
  assert.deepEqual(body('setRoomPlayerCreativeMode', { enabled: true }), { worldId: 'ground', enabled: true })
  assert.deepEqual(body('giveRoomPlayerItem', { item: ' twig ', count: '3', extra: true }), { item: 'twig', count: 3 })
  assert.throws(() => body('setRoomPlayerCreativeMode'))
  assert.throws(() => body('killRoomPlayer'))
  assert.throws(() => playerOperation(room, { ...player, roomId: 'other' }, 'kickRoomPlayer'))
})

test('member submission polls only the returned job, including partial outcomes', async t => {
  const calls = mock(t, ({ url }) => {
    if (url.endsWith('/save')) return { id: 'job-a', status: 'queued' }
    if (url === '/jobs/job-a') return { id: 'job-a', status: 'failed', outcome: 'partial' }
    return { items: [] }
  })
  const page = await mount(t, 'components/team/MemberWorkspace', { room, permissions: ['room.view', 'room.save'] })
  await page.run('save')
  await settle()
  assert.equal(page.state.value, 'queued')
  await page.run('save')
  await page.check()
  assert.equal(page.state.value, 'partial')
  assert.deepEqual(calls.filter(c => c.method !== 'get').map(c => c.url), ['/rooms/one/actions/save'])
  assert.deepEqual(calls.filter(c => c.url.startsWith('/jobs')).map(c => c.url), ['/jobs/job-a'])
})

test('ambiguous grants can only be refreshed by reading the original receipt', async t => {
  const grant = { roomId: room.id, playerId: player.id, runId: 'receipt-one', requested: 3, status: 'uncertain' }
  const calls = mock(t, ({ url }) => {
    if (url.endsWith('/give-item')) return grant
    if (url.includes('/item-grants/')) return { ...grant, granted: 3, status: 'succeeded', complete: true, executionOutcome: 'confirmed' }
    return { items: [] }
  })
  const page = await mount(t, 'components/team/MemberWorkspace', { room, permissions: [...grants, 'players.give'] })
  const action = 'giveRoomPlayerItem'
  await page.submit(action, playerOperation(room, player, action, { item: 'twigs', count: 3 }))
  assert.equal(page.state.value, 'unknown')
  assert.equal(receiptState({ ...grant, status: 'succeeded', granted: 3 }), 'unknown')
  assert.equal(receiptState({ ...grant, status: 'succeeded', granted: 1, complete: true, executionOutcome: 'confirmed' }), 'unknown')
  await page.check()
  assert.equal(page.state.value, 'granted')
  assert.equal(calls.filter(c => c.method === 'post').length, 1)
  const check = calls.find(c => c.url.endsWith('item-grants/receipt-one'))
  assert.equal(check.method, 'get')
  assert.deepEqual(check.params, { refresh: true })
})

test('expiry invalidates a cached session instead of redirecting to a stale account', async t => {
  let expired = false
  mock(t, ({ url }) => {
    if (url === '/auth/session') return expired ? { authenticated: false } : session
    expired = true
    throw { response: { status: 401, data: { error: { code: 'SESSION_INVALID' } } } }
  })
  assert.equal((await api.authAPI.session()).authenticated, true)
  await assert.rejects(() => teamAPI.members(), error => error.code === 'SESSION_INVALID')
  assert.equal((await api.authAPI.session()).authenticated, false)
})

test('a key cannot silently fall back to full scope when the permission catalog is unavailable', async t => {
  let unavailable = true
  const calls = mock(t, ({ url }) => {
    if (url === '/system/members') {
      if (unavailable) throw new Error('offline')
      return {
        roles: [{ id: 'viewer', permissions: grants }],
        permissions: [...grants, 'room.start'].map(id => ({
          id, profiles: id === 'room.start' ? ['game-manage'] : ['game-read', 'game-manage']
        }))
      }
    }
    return { items: [] }
  })
  const page = await mount(t, 'components/ai/AIConnections', { config: { enabled: true } })
  Object.assign(page.credential, { name: 'demo', profile: 'game-manage', roomIds: [room.id] })
  await page.toggleRole(true)
  assert.equal(page.limitEnabled.value, true)
  assert.equal(page.tokenInput.value, null)
  await page.create()
  assert.ok(calls.every(request => request.method === 'get'))
  unavailable = false
  await page.toggleRole(true)
  assert.deepEqual(page.tokenInput.value.permissions, grants)
  page.credential.permissions.push('room.start')
  page.credential.profile = 'game-read'
  assert.deepEqual(page.tokenInput.value.permissions, grants)
  page.credential.profile = 'game-manage'
  assert.deepEqual(page.tokenInput.value.permissions, grants)
  page.credential.profile = 'panel-manage'
  assert.equal(page.tokenInput.value, null)
  await page.toggleRole(false)
  assert.deepEqual(page.tokenInput.value, { name: 'demo', profile: 'panel-manage', roomIds: [room.id], days: 30 })
})

test('history labels distinguish enable, disable and reset, with stable room and actor filters across pages', async t => {
  const calls = mock(t, () => ({ items: [], total: 0 }))
  const page = await mount(t, 'components/team/OperationRecords', { rooms: [room] })
  for (const [action, key] of [['enable', 'enableMember'], ['disable', 'disableMember']]) {
    assert.equal(page.operation({ operationId: 'updatePanelMember', action }), messages['zh-CN'].team.actions[key])
  }
  assert.equal(page.operation({ operationId: 'updatePanelMember', action: 'resetPassword' }), messages['zh-CN'].team.resetPassword)
  Object.assign(page.filter, { roomId: 'one', actor: ' demo ', source: 'astrbot' })
  await page.load(0, true)
  page.filter.actor = 'unsubmitted'
  await page.load(25)
  assert.deepEqual(calls.map(c => c.params), [
    { limit: 25, offset: 0 },
    { limit: 25, offset: 0, actor: 'demo', roomId: 'one', source: 'astrbot' },
    { limit: 25, offset: 25, actor: 'demo', roomId: 'one', source: 'astrbot' }
  ])
})

test('only the item grant dialog reads the catalog, shares it with inventory and excludes creatures and mods', async t => {
  const calls = mock(t, () => ({ items: [
    { type: 'food', id: 'food-a', nameEn: 'Demo food' },
    { type: 'item', id: 'material-a', nameEn: 'Demo material' },
    { type: 'creature', id: 'animal-a', nameEn: 'Demo creature' },
    { type: 'item', id: 'mod-a', nameEn: 'Demo mod', modId: 'a' }
  ] }))
  const mode = await mount(t, 'components/team/PlayerOperationDialog', { room, player, action: 'setRoomPlayerGodMode' })
  assert.equal(calls.length, 0)
  assert.equal(mode.ready.value, false)
  mode.form.mode = 'disable'
  assert.equal(mode.ready.value, true)
  const dialog = await mount(t, 'components/team/PlayerOperationDialog', { room, player, action: 'giveRoomPlayerItem' })
  dialog.form.item = 'Demo'
  assert.deepEqual(dialog.suggestions.value.map(item => item.id), ['food-a', 'material-a'])
  dialog.form.count = 401
  assert.equal(dialog.ready.value, false)
  dialog.form.count = 400
  assert.equal(dialog.ready.value, true)
  const { loadInventoryNames } = await server.ssrLoadModule('/src/api/inventoryNames.js')
  assert.equal((await loadInventoryNames()).get('food-a').en, 'Demo food')
  assert.deepEqual(calls.map(c => c.url), ['/entity-catalog/directory'])
})
