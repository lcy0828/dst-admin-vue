import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'
import { createRenderer, h, nextTick, reactive, ssrContextKey } from 'vue'
import { createI18n } from 'vue-i18n'
import { routerKey } from 'vue-router'
import { navigationTarget } from '../src/lib/pageScope.mjs'
import { setupRouteRedirect } from '../src/lib/initialSetup.mjs'
import { describeEnglishCheck, englishChecks, roomReadinessMessages } from '../src/i18n/roomReadinessMessages.js'
import { readinessError, readinessInvitation, readinessReport, readinessRoute } from '../src/lib/roomReadiness.mjs'

const checkedAt = '2026-01-02T00:00:00Z'
const item = { code: 'world', status: 'pass', title: 'World', message: 'Running', worldId: 'ground', worldName: 'Master' }
const external = { code: 'external', status: 'unknown', title: 'Friend test', message: 'Waiting', action: 'share' }
const room = { checkedAt, roomId: 'garden', status: 'unknown', checks: [item, external] }
const code = 'DST-0123456789AB'
const invitation = () => ({ code, expiresAt: new Date(Date.now() + 600_000).toISOString() })
const settle = () => new Promise(resolve => setImmediate(resolve))
let server, api, actions, dialog, messages

before(async () => {
  server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' })
  api = await server.ssrLoadModule('/src/api/v2.js')
  messages = (await server.ssrLoadModule('/src/i18n/messages.js')).messages
  actions = (await server.ssrLoadModule('/src/components/rooms/RoomReadinessActions.vue')).default
  dialog = (await server.ssrLoadModule('/src/components/rooms/RoomReadinessDialog.vue')).default
})
after(() => server?.close())

function mount(t, component, props) {
  const renderer = createRenderer({
    createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
    insert() {}, remove() {}, patchProp() {}, setElementText() {}, setText() {}, parentNode: () => null, nextSibling: () => null
  })
  let state
  const wrapped = { ...component, setup: (props, context) => (state = component.setup(props, context)), render: () => null }
  const app = renderer.createApp({ render: () => h(wrapped, props) })
  app.provide(ssrContextKey, { modules: new Set() })
  app.provide(routerKey, { push() {} })
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages }))
  app.mount({})
  t.after(() => app.unmount())
  return state
}

test('check and friend test use controller operations with room scope, explicit submission and cancellation', async t => {
  const previous = api.default.defaults.adapter
  t.after(() => { api.default.defaults.adapter = previous })
  const calls = []
  api.default.defaults.adapter = async config => {
    calls.push(config)
    return { config, status: 200, data: { data: config.method === 'get' ? room : invitation(), error: null } }
  }
  const signal = new AbortController().signal
  assert.throws(() => api.roomReadinessV2API.check('../other'), /Invalid path/)
  assert.deepEqual(await api.roomReadinessV2API.check('room 1', { signal }), room)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].headers.get('Cache-Control'), 'no-store')
  assert.equal((await api.roomReadinessV2API.invite('room 1', { signal })).code, code)
  assert.deepEqual(calls.map(({ method, url, data }) => [method, url, data]), [
    ['get', '/rooms/room%201/start-check', undefined],
    ['post', '/rooms/room%201/start-check/invitation', '{}']
  ])
  assert.ok(calls.every(config => config.runtimeTarget === false && !config.params && config.signal === signal))
})

test('reports keep failed and inconclusive checks visible, with no implicit pass or foreign room data', () => {
  for (const value of [null, {}, { ...room, roomId: 'different' }, { ...room, checkedAt: '' }, { ...room, checks: [] },
    { ...room, checks: [null] }, { ...room, checks: [{ ...item, message: {} }] }]) {
    assert.equal(readinessReport(value, room.roomId), null)
  }
  const report = readinessReport({ ...room, status: 'pass', checks: [
    { ...item, targetId: 'local' }, external,
    { ...item, status: 'future', token: 'must-not-render' },
    { ...item, code: 'ports', status: 'fail', targetId: 'agent', port: 11000, action: 'world_settings' },
    { ...item, status: 'warning', port: 70000 }
  ] }, room.roomId)
  assert.equal(report.status, 'fail')
  assert.equal(report.multipleTargets, true)
  assert.equal(report.passed.length, 1)
  assert.deepEqual(report.attention.map(item => item.status), ['fail', 'warning', 'unknown', 'unknown'])
  assert.equal(report.attention[0].port, 11000)
  assert.equal(report.attention[1].port, null)
  assert.equal(JSON.stringify(report).includes('must-not-render'), false)
  assert.equal(readinessReport({ ...room, status: 'pass' }, room.roomId).status, 'unknown')
})

test('fix links use known local destinations and the selected room only', () => {
  const placement = { targetId: 'agent:two', installationId: 'secondary' }
  const route = action => readinessRoute(room.roomId, { action, roomId: 'other', worldId: 'cave', ...placement })
  for (const action of ['https://example.org', 'delete', '__proto__', 'share', 'constructor']) assert.equal(route(action), null)
  assert.deepEqual(route('token'), { path: '/rooms/settings', query: { id: 'garden', tab: 'token', roomCheck: '1' } })
  assert.deepEqual(route('world_settings'), { path: '/worlds/settings', query: { roomId: 'garden', worldId: 'cave', roomCheck: '1' } })
  assert.deepEqual(route('mod_diagnostics'), { path: '/rooms/diagnostics', query: { roomId: 'garden', worldId: 'cave', diagnostic: 'mods', roomCheck: '1' } })
  assert.deepEqual(route('runtime'), { path: '/dashboard', query: { roomId: 'garden', worldId: 'cave', roomCheck: '1', ...placement }, hash: '#room-operations' })
  assert.equal(route('steam_settings').query.tab, 'steam')
  assert.equal(route('room_settings').query.tab, 'network')
  assert.equal(readinessRoute(room.roomId, { action: 'room_settings', code: 'shard_link' }).query.tab, 'shard')
  assert.equal(readinessRoute(room.roomId, { action: 'world_settings', code: 'ports' }).query.section, 'server-ini')
  assert.equal(route('logs').query.diagnostic, 'logs')
  assert.equal(route('mods').query.tab, 'room')
  assert.equal(route('topology').query.roomId, 'garden')
  assert.deepEqual(route('game_update'), { path: '/servers/releases', query: { roomCheck: '1', ...placement } })
  for (const action of ['runtime', 'game_update']) {
    assert.equal(navigationTarget(route(action)), 'agent:two')
    assert.equal(navigationTarget(readinessRoute(room.roomId, { action, worldId: 'ground', targetId: 'local', installationId: 'default' })), 'local')
    assert.equal(navigationTarget({ path: route(action).path, query: { ...route(action).query, targetId: ['agent:first', 'agent:second'] } }), null)
    for (const targetId of [undefined, '', [], 'bad target']) {
      assert.equal(readinessRoute(room.roomId, { action, worldId: 'cave', ...placement, targetId }), null)
    }
    assert.equal(readinessRoute(room.roomId, { action, worldId: 'cave', targetId: 'local' }), null)
  }
  assert.equal(navigationTarget({ path: '/servers/releases', query: { targetId: 'local' } }), null)
  assert.equal(navigationTarget({ path: '/dashboard', query: { targetId: '' } }), '')
  assert.equal(navigationTarget({ path: '/dashboard', query: {} }), null)
  const session = { authenticated: true, onboarding: { required: true } }
  for (const action of ['token', 'steam_settings', 'room_settings', 'runtime', 'game_update', 'logs', 'mods', 'world_settings', 'mod_diagnostics', 'topology']) {
    const { path, query } = route(action)
    assert.equal(setupRouteRedirect(session, path, query), null, action)
    assert.equal(setupRouteRedirect({ setupRequired: true }, path, query), '/setup', action)
  }
  assert.equal(setupRouteRedirect(session, '/dashboard'), '/setup')
  assert.equal(setupRouteRedirect(session, '/servers/tools', { roomCheck: '1' }), '/setup')
})

test('invitation has a strict display format, expires, and never exposes server errors', () => {
  const expiresAt = '2026-01-02T00:10:00Z'
  const value = { code, expiresAt }
  assert.equal(readinessInvitation(value, Date.parse(checkedAt)).remaining, 600_000)
  assert.equal(readinessInvitation(value, Date.parse(expiresAt)), null)
  for (const code of ['DST-123', 'DST-1234567890123', 'DST-abcdefghijkl', 'DST-0123456789AB\ntext', {}, null]) {
    assert.equal(readinessInvitation({ code, expiresAt }, Date.parse(checkedAt)), null)
  }
  for (const [status, key] of [[403, 'forbidden'], [404, 'unavailable'], [429, 'limited'], [500, 'failed']]) {
    assert.equal(readinessError({ status, message: 'internal details' }), key)
  }
})

test('loading a room makes no request until the user opens the check, and switching rooms drops stale results', async t => {
  const pending = []
  t.mock.method(api.roomReadinessV2API, 'check', (roomId, { signal }) => new Promise(resolve => pending.push({ roomId, signal, resolve })))
  const props = reactive({ roomId: room.roomId })
  const buttons = mount(t, actions, props)
  assert.equal(pending.length, 0)
  buttons.active.value = 'check'
  const state = mount(t, dialog, props)
  await state.check()
  assert.equal(pending.length, 1)
  props.roomId = 'new'
  await nextTick()
  assert.equal(buttons.active.value, '')
  assert.equal(pending[0].signal.aborted, true)
  pending[1].resolve({ ...room, roomId: props.roomId })
  pending[0].resolve({ ...room, status: 'fail' })
  await settle()
  assert.equal(state.report.value.status, 'unknown')
  assert.equal(state.busy.value, '')
})

test('a friend test runs only on demand, cannot submit twice and is cleared after receipt or a room change', async t => {
  let result = room
  t.mock.method(api.roomReadinessV2API, 'check', async () => result)
  const requests = []
  t.mock.method(api.roomReadinessV2API, 'invite', (_id, { signal }) => new Promise(resolve => requests.push({ signal, resolve })))
  const props = reactive({ roomId: room.roomId })
  const state = mount(t, dialog, props)
  await settle()
  assert.equal(requests.length, 0)
  const pending = state.invite()
  await state.invite()
  assert.equal(requests.length, 1)
  requests[0].resolve(invitation())
  await pending
  assert.ok(state.instructions.value.includes(code))
  await state.check()
  assert.equal(state.invitation.value.code, code)
  result = { ...room, status: 'pass', checks: [item, { ...external, status: 'pass', observedAt: checkedAt }] }
  await state.check()
  assert.equal(state.invitation.value, null)
  assert.equal(state.groups.value[0].items[0].code, 'external')
  result = room
  await state.check()
  const stale = state.invite()
  props.roomId = 'new'
  await nextTick()
  requests[1].resolve(invitation())
  await stale
  assert.equal(requests[1].signal.aborted, true)
  assert.equal(state.invitation.value, null)
  assert.equal(state.report.value, null)
})

test('a timeout never retries a check or issues a second code without an explicit request', async t => {
  let available = false
  const timeout = () => { throw new api.APIError(0, { code: 'REQUEST_TIMEOUT', message: 'private' }) }
  const checks = t.mock.method(api.roomReadinessV2API, 'check', async () => available ? room : timeout())
  const invites = t.mock.method(api.roomReadinessV2API, 'invite', timeout)
  const state = mount(t, dialog, { roomId: room.roomId })
  await settle()
  assert.equal(state.error.value, 'failed')
  assert.equal(state.busy.value, '')
  assert.equal(checks.mock.callCount(), 1)
  assert.equal(invites.mock.callCount(), 0)
  available = true
  await state.check()
  assert.equal(state.error.value, '')
  assert.equal(state.report.value.status, 'unknown')
  await state.invite()
  await settle()
  assert.equal(state.inviteError.value, 'invite')
  assert.equal(invites.mock.callCount(), 1)
  assert.equal(checks.mock.callCount(), 2)
  assert.equal(state.invitation.value, null)
})

test('both languages provide novice guidance including external network limits', () => {
  const keys = obj => Object.entries(obj).flatMap(([k, val]) => typeof val === 'string' ? [k] : keys(val).map(child => k + '.' + child))
  assert.deepEqual(keys(roomReadinessMessages['zh-CN']).sort(), keys(roomReadinessMessages['en-US']).sort())
  assert.doesNotMatch(JSON.stringify([roomReadinessMessages['en-US'], englishChecks]), /[\u3400-\u9fff]/)
  assert.match(messages['zh-CN'].roomReadiness.verify, /无法判断/)
  assert.match(englishChecks.external.pass, /unknown/)
})

test('friend checks keep only the current attempt, invalidate on restart or replacement and permit a fresh code', async t => {
  let attemptId = 'attempt-one'
  t.mock.method(api.roomReadinessV2API, 'check', async () => ({ ...room, checks: [{ ...external, attemptId }] }))
  const calls = t.mock.method(api.roomReadinessV2API, 'invite', async () => ({ ...invitation(), attemptId }))
  const state = mount(t, dialog, { roomId: room.roomId })
  await settle()
  await state.invite()
  await state.check()
  assert.equal(state.invitation.value.attemptId, 'attempt-one')
  attemptId = 'attempt-two'
  await state.check()
  assert.equal(state.invitation.value, null)
  assert.equal(state.inviteError.value, 'replaced')
  assert.equal(calls.mock.callCount(), 1)
  await state.invite()
  assert.equal(state.invitation.value.attemptId, 'attempt-two')
  attemptId = undefined
  await state.check()
  assert.equal(state.instructions.value, null)
  assert.equal(state.invitation.value, null)
  assert.equal(calls.mock.callCount(), 2)
})

test('older panels allow a deliberate code replacement when no attempt ID can be compared', async t => {
  t.mock.method(api.roomReadinessV2API, 'check', async () => room)
  const calls = t.mock.method(api.roomReadinessV2API, 'invite', async () => invitation())
  const state = mount(t, dialog, { roomId: room.roomId })
  await settle()
  await state.invite()
  await state.check()
  assert.equal(state.invitation.value.code, code)
  state.replaceLegacyInvitation()
  await settle()
  assert.equal(calls.mock.callCount(), 2)
})

test('no invitation can be submitted from a member node or a report exceeding the world limit', async t => {
  let checks
  t.mock.method(api.roomReadinessV2API, 'check', async () => ({ ...room, checks }))
  const calls = t.mock.method(api.roomReadinessV2API, 'invite', async () => invitation())
  checks = [{ ...external, reason: 'member_read_only' }]
  const state = mount(t, dialog, { roomId: room.roomId })
  await settle()
  for (const blocked of [checks, [{ ...external, reason: 'world_limit' }], [external, { ...external, code: 'limit' }]]) {
    checks = blocked
    await state.check()
    assert.equal(state.friendCheck.value, null)
    await state.invite()
    assert.equal(calls.mock.callCount(), 0)
  }
  assert.equal(readinessError({ code: 'CHECK_LIMIT', status: 422 }), 'worldLimit')
  assert.equal(readinessError({ code: 'FLEET_MEMBER_READ_ONLY', status: 423 }), 'member')
})

test('English warnings distinguish running worlds with save or backup issues from stopped worlds and login failures', () => {
  const translated = (reason, code = 'world', status = 'warning') =>
    describeEnglishCheck(readinessReport({ ...room, checks: [{ ...item, status, reason, code }] }, room.roomId).attention[0]).message
  assert.match(translated('save_write_failed'), /running.*save failed/i)
  assert.match(translated('backup_not_resumed'), /running.*resumed/i)
  assert.match(translated('stopped'), /stopped/i)
  assert.doesNotMatch(translated(''), /stopped/i)
  assert.doesNotMatch(translated('__proto__'), /stopped/i)
  assert.match(translated('klei_connection_failed', 'authentication', 'fail'), /Klei.*DNS/i)
  assert.match(translated('world_limit', 'external', 'unknown'), /16 worlds/i)
  assert.match(translated('member_read_only', 'external', 'unknown'), /central panel/i)
})

test('a managed node may revoke an existing invite but cannot edit or reissue it', async t => {
  const { roomShares } = await server.ssrLoadModule('/src/api/roomShares.js')
  const component = (await server.ssrLoadModule('/src/views/rooms/RoomShareDialog.vue')).default
  const previous = globalThis.location
  globalThis.location = new URL('https://panel.example.test/')
  t.after(() => { globalThis.location = previous })
  const active = { readOnly: true, active: true, revision: 'opaque-version', token: 'x'.repeat(43), expiresAt: invitation().expiresAt }
  t.mock.method(roomShares, 'get', async () => active)
  const save = t.mock.method(roomShares, 'save', async () => {})
  const revoke = t.mock.method(roomShares, 'revoke', async () => ({ readOnly: true, active: false, revision: 'another-version' }))
  const state = mount(t, component, { roomId: room.roomId })
  await settle()
  assert.equal(state.record.value.readOnly, true)
  state.draft.value.announcement = 'example'
  await state.save()
  state.ask('rotate')
  await state.save()
  assert.equal(save.mock.callCount(), 0)
  state.ask('revoke')
  await state.save()
  assert.deepEqual(revoke.mock.calls[0].arguments, [room.roomId, active.revision])
  assert.equal(state.record.value.active, false)
  assert.equal(state.record.value.readOnly, true)
  await state.save()
  assert.equal(save.mock.callCount(), 0)
})

test('the game server list keeps only the requested host installation and never substitutes another one', async t => {
  const component = (await server.ssrLoadModule('/src/components/GameInstallationManager.vue')).default
  const oldWindow = globalThis.window
  globalThis.window = { addEventListener() {}, removeEventListener() {} }
  const checked = { targetId: 'agent:two', installationId: 'second' }
  const props = reactive({ ...checked })
  const list = t.mock.method(api.gameInstallationsV2API, 'list', async () => [
    { targetId: 'local', installationId: 'second' }, { targetId: 'agent:two', installationId: 'default' }, checked
  ])
  const state = mount(t, component, props)
  t.after(() => { globalThis.window = oldWindow })
  await settle()
  assert.deepEqual(list.mock.calls[0].arguments, ['agent:two'])
  assert.deepEqual(state.items.value, [checked])
  props.installationId = 'removed'
  await settle()
  assert.deepEqual(state.items.value, [])
})
