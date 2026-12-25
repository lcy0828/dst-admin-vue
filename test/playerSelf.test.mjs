import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { setImmediate as settle } from 'node:timers/promises'
import { createServer } from 'vite'
import { createRenderer, createSSRApp, h, ssrContextKey } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createI18n } from 'vue-i18n'
import { routeLocationKey, routerKey } from 'vue-router'
import { isSelfDashboard, matchSelfRecords, playerSelfAvailable, playerSelfChecks, reviewActions, reviewSucceeded, roomChoices, selectSelfRoom, selfRecords } from '../src/lib/playerSelf.mjs'
import { pageHasMachineScope } from '../src/lib/pageScope.mjs'
import { recordStatus } from '../src/lib/team.mjs'

const capabilities = { features: { playerSelfService: true } }
const room = { id: 'one', name: 'Demo' }
const dashboard = (enabled = true) => ({
  settings: { enabled, revision: 7, selfOnly: true },
  bindings: [{ id: 'link', playerId: 'KU_DEMO', playerName: 'Demo', actorHint: 'actor' }],
  applications: [
    { id: 'request', playerId: 'KU_TEST', verified: false, status: 'pending' },
    { id: 'check', playerId: 'KU_OTHER', verified: true, status: 'uncertain' }
  ]
})
const panelChecks = { apiEnabled: true, fullKeyAvailable: true, activityEnabled: false }
const report = {
  receivedAt: '2026-01-02T02:30:00Z', pluginVersion: '0.4.13', queriesEnabled: true, broadcastEnabled: true,
  maintenanceEnabled: true, chatEnabled: false, lastDelivery: 'sent', privateDelivery: 'none'
}
let server, api, playerSelfAPI, feedback, messages, navigationForFeatures
before(async () => {
  server = await createServer({
    server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom',
    plugins: [{ name: 'test-theme', enforce: 'pre', load(id) {
      if (id.endsWith('/src/utils/themeManager.js')) return 'export const THEMES = {}; export default {}'
    } }]
  })
  api = await server.ssrLoadModule('/src/api/v2.js')
  playerSelfAPI = (await server.ssrLoadModule('/src/api/playerSelf.js')).playerSelfAPI
  feedback = await server.ssrLoadModule('/src/lib/feedback.js')
  messages = (await server.ssrLoadModule('/src/i18n/messages.js')).messages
  navigationForFeatures = (await server.ssrLoadModule('/src/v2/navigation.js')).navigationForFeatures
})
after(() => server?.close())

function mock(t, reply) {
  const previous = api.default.defaults.adapter
  t.after(() => { api.default.defaults.adapter = previous })
  const calls = []
  api.default.defaults.adapter = async config => {
    calls.push(config)
    let data
    switch (config.url) {
      case '/auth/session': data = { authenticated: true, user: { role: 'owner' } }; break
      case '/system/capabilities': data = capabilities; break
      case '/rooms': data = { items: [room] }; break
      default: data = await reply(config)
    }
    return { config, status: 200, data: { data, error: null } }
  }
  return calls
}

async function mount(t, { query = {}, records = false, props = {}, locale = 'zh-CN' } = {}) {
  const path = records ? 'components/players/PlayerSelfRecords' : props.rooms ? 'components/team/OperationRecords' : 'views/players/PlayerSelfService'
  const { default: component } = await server.ssrLoadModule('/src/' + path + '.vue')
  const renderer = createRenderer({
    createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
    insert() {}, remove() {}, patchProp() {}, setElementText() {}, setText() {}, parentNode: () => null, nextSibling: () => null
  })
  let state
  const route = { fullPath: '/players/self-service', query }
  const wrapped = { ...component, setup: (props, context) => (state = component.setup(props, context)), render: () => null }
  const app = renderer.createApp({ render: () => h(wrapped, props) })
  app.provide(ssrContextKey, { modules: new Set() })
  app.provide(routeLocationKey, route)
  app.provide(routerKey, { replace: () => assert.fail('unexpected navigation') })
  app.use(createI18n({ legacy: false, locale, messages }))
  app.mount({})
  t.after(() => app.unmount())
  await settle()
  return { state, route }
}

async function renderChecks(checks, locale) {
  const { default: Details } = await server.ssrLoadModule('/src/components/players/PlayerSelfChecks.vue')
  const app = createSSRApp({ render: () => h(Details, { checks: playerSelfChecks({ ...dashboard(), checks }) }) })
  app.component('RouterLink', { inheritAttrs: false, render() { return this.$slots.default() } })
  app.use(createI18n({ legacy: false, locale, messages }))
  return renderToString(app)
}

test('optional connection checks tolerate old dashboards and never infer a group state from a key', () => {
  for (const checks of [null, undefined, {}, { ...panelChecks, apiEnabled: 'false' }]) {
    const data = { ...dashboard(), checks }
    assert.equal(isSelfDashboard(data), true)
    assert.equal(playerSelfChecks(data), null)
  }
  for (const latest of [undefined, null, {}, { ...report, pluginVersion: 'invalid' }, { ...report, receivedAt: 'unknown' }, { ...report, chatEnabled: 0 }]) {
    const result = playerSelfChecks({ ...dashboard(), checks: { ...panelChecks, latest } })
    assert.equal(result.step, 'request')
    assert.equal(result.report, null)
  }
  for (const [key, expected] of [['apiEnabled', 'access'], ['fullKeyAvailable', 'key']]) {
    const result = playerSelfChecks({ ...dashboard(), checks: { ...panelChecks, [key]: false, latest: report } })
    assert.equal(result.step, expected)
    assert.equal(result.report, null)
  }
})

test('a manual dashboard refresh replaces the report without extra requests or stale results', async t => {
  let data = dashboard()
  const calls = mock(t, () => data)
  const { state } = await mount(t)
  assert.equal(state.checks.value, null)
  const reload = async (latest, enabled = true) => {
    data = { ...dashboard(enabled), checks: { ...panelChecks, latest } }
    await state.load()
  }
  await reload(report, false)
  assert.equal(state.checks.value.step, 'disabled')
  await reload(report)
  assert.equal(state.checks.value.step, 'received')
  assert.match(state.checkSummary.value, /收到群内检查结果/)
  await reload(null)
  assert.equal(state.checks.value.report, null)
  assert.match(state.checkSummary.value, /\/dst 接入检查/)
  assert.ok(calls.every(c => c.method === 'get'))
  const reads = calls.map(c => c.url).filter(url => !['/auth/session', '/system/capabilities'].includes(url))
  assert.deepEqual(reads, Array.from({ length: 4 }, () => ['/rooms', '/rooms/one/player-self']).flat())
})

test('group checks separate optional notices and activity from member access and message sends', () => {
  for (const [changes, step] of [
    [{ queriesEnabled: false, privateDelivery: 'not_sent' }, 'queries'],
    [{ broadcastEnabled: false, maintenanceEnabled: false }, 'received'],
    [{ privateDelivery: 'not_sent' }, 'private'], [{ lastDelivery: 'not_sent' }, 'broadcast'],
    [{ privateDelivery: 'unknown', lastDelivery: 'expired' }, 'received']
  ]) {
    const checks = playerSelfChecks({ ...dashboard(), checks: { ...panelChecks, latest: { ...report, ...changes } } })
    assert.equal(checks.step, step)
    assert.equal(checks.panel.find(row => row.key === 'activityEnabled').state, 'off')
    assert.equal(checks.report.group.find(row => row.key === 'chatEnabled').state, 'off')
    assert.notEqual(checks.variant, 'success')
  }
  for (const state of ['none', 'sent', 'unknown', 'not_sent', 'sending', 'expired', 'unexpected']) {
    const latest = { ...report, lastDelivery: state, privateDelivery: state }
    const checks = playerSelfChecks({ ...dashboard(), checks: { ...panelChecks, latest } })
    const expected = state === 'unexpected' ? 'unknown' : state
    assert.deepEqual(checks.report.deliveries.map(row => row.state), [expected, expected])
    for (const lang of ['zh-CN', 'en-US']) assert.ok(messages[lang].playerSelf.check.state[expected])
  }
})

test('the expanded report explains group-only receipts and shows commands without exposing identity fields', async () => {
  for (const locale of ['zh-CN', 'en-US']) {
    const zh = locale === 'zh-CN'
    const setup = await renderChecks({ ...panelChecks, fullKeyAvailable: false }, locale)
    assert.match(setup, zh ? /房间留空/ : /room list empty/)
    assert.match(setup, /\/dst 启用本群/)
    assert.doesNotMatch(setup, /最近一次群播报|Last group broadcast/)
    const latest = { ...report, groupId: 'hidden-group', keyID: 'hidden-key', actor: 'hidden-user' }
    const details = await renderChecks({ ...panelChecks, latest }, locale)
    assert.match(details, /\/dst 接入检查/)
    assert.match(details, /0\.4\.13/)
    assert.match(details, zh ? /其他房间或玩家/ : /other rooms or players/)
    assert.match(details, zh ? /平台已接受/ : /Platform accepted/)
    assert.match(details, zh ? /暂无记录/ : /No record/)
    assert.match(details, zh ? /未送达或未读/ : /does not guarantee delivery/)
    assert.doesNotMatch(details, /hidden-group|hidden-key|hidden-user|playerSelf\.check|\{check\}/)
  }
})

test('owner-only, controller-scoped navigation is absent on older panels and managed workers', () => {
  const path = '/players/self-service'
  const visible = (owner, features) => navigationForFeatures(features, { fleetMode: false, owner })
    .flatMap(section => section.items).some(item => item.children?.some(child => child.to === path))
  assert.equal(visible(true, capabilities.features), true)
  assert.equal(visible(false, capabilities.features), false)
  assert.equal(visible(true, {}), false)
  assert.equal(playerSelfAvailable({ ...capabilities, deployment: { memberEnabled: true } }), false)
  assert.equal(playerSelfAvailable(capabilities), true)
  assert.equal(playerSelfAvailable({}), false)
  assert.equal(pageHasMachineScope({ path }), false)
})

test('room selection disambiguates names, invalid explicit IDs never fall back or query a different room', async t => {
  const choices = roomChoices([{ ...room, directoryName: 'first' }, { ...room, id: 'two', directoryName: 'second' }])
  assert.deepEqual(choices.map(item => item.name), ['Demo · first', 'Demo · second'])
  assert.equal(selectSelfRoom(choices, undefined, 'two').id, 'two')
  assert.equal(selectSelfRoom(choices, 'one', 'two').id, 'one')
  for (const id of ['unknown', '', ['one', 'two'], null]) assert.equal(selectSelfRoom(choices, id, 'two'), null)
  const calls = mock(t, () => dashboard())
  const { state } = await mount(t, { query: { roomId: 'bad' } })
  assert.match(state.notice.value, /重新选择/)
  assert.equal(state.dashboard.value, null)
  assert.equal(calls.some(c => c.url.includes('player-self')), false)
  const mounted = await mount(t)
  assert.equal(mounted.state.room.value.id, room.id)
  const original = api.roomsV2API.controlPlaneList
  t.after(() => { api.roomsV2API.controlPlaneList = original })
  api.roomsV2API.controlPlaneList = async () => ({ items: [{ id: 'replacement', name: 'Demo' }] })
  await mounted.state.load()
  await mounted.state.load()
  assert.equal(mounted.state.room.value, null)
  assert.equal(mounted.state.dashboard.value, null)
  assert.equal(calls.some(c => c.url.includes('replacement')), false)
})

test('generated controller operations send only the selected room, revision and decision', async t => {
  const calls = mock(t, () => ({}))
  await playerSelfAPI.dashboard('one')
  await playerSelfAPI.configure('one', { ...dashboard().settings, extra: 'ignored' })
  await playerSelfAPI.review('one', 'request', false)
  await playerSelfAPI.revoke('one', 'link')
  assert.deepEqual(calls.map(c => [c.method, c.url]), [
    ['get', '/rooms/one/player-self'], ['put', '/rooms/one/player-self'],
    ['post', '/rooms/one/player-self/applications/request/review'], ['delete', '/rooms/one/player-self/bindings/link']
  ])
  assert.ok(calls.every(c => c.runtimeTarget === false && !c.params))
  assert.equal(calls[2].timeout, 75_000)
  assert.deepEqual(JSON.parse(calls[1].data), dashboard().settings)
  assert.deepEqual(JSON.parse(calls[2].data), { approve: false })
  assert.throws(() => playerSelfAPI.review('one', '../two', true))
})

test('records paginate and match actor, player name and ID locally without filtering by reason', async t => {
  const data = dashboard()
  data.applications.push(...Array.from({ length: 20 }, (_, i) => ({ id: 'r' + i, status: 'pending', verified: false, playerId: 'KU_PAGE' + i })))
  assert.equal(isSelfDashboard(data), true)
  for (const invalid of [null, { ...data, applications: null }, { ...data, settings: {} }, { ...data, bindings: [{}] }]) assert.equal(isSelfDashboard(invalid), false)
  for (const term of [' ACTOR ', 'Demo', 'ku_d']) assert.equal(matchSelfRecords(data.bindings, term).length, 1)
  assert.equal(matchSelfRecords([{ reason: 'text' }], 'text').length, 0)
  const { state } = await mount(t, { records: true, props: { dashboard: data } })
  assert.equal(state.pages.value, 3)
  state.page.value = 3
  assert.equal(state.visible.value.length, 2)
  state.search.value = 'KU_PAGE10'
  await settle()
  assert.equal(state.page.value, 1)
  assert.equal(state.visible.value.length, 1)
  state.selected.value = 'bindings'
  await settle()
  assert.equal(state.search.value, '')
  assert.equal(state.visible.value[0].playerName, 'Demo')
})

test('disabled rooms can reject and reconcile either previous outcome but cannot add players', async t => {
  const data = dashboard(false)
  const calls = mock(t, config => config.method === 'get' ? data : { ...data.applications[1], status: 'approved' })
  t.after(feedback.registerFeedbackHost(req => req.resolve()))
  const { state } = await mount(t)
  const [pending, uncertain] = state.dashboard.value.applications
  await state.act(pending, 'approve')
  await state.act(uncertain, 'approve')
  assert.equal(calls.some(c => c.method === 'post'), false)
  await state.act(uncertain, 'checkPresent')
  assert.equal(calls.filter(c => c.method === 'post').length, 1)
  assert.deepEqual(reviewActions('pending', false), ['reject'])
  assert.deepEqual(reviewActions('uncertain', false), ['checkAbsent', 'checkPresent'])
  for (const status of ['unknown', 'processing', 'approved', 'rejected']) assert.deepEqual(reviewActions(status, true), [])
  assert.equal(reviewSucceeded(pending, 'approve', { ...pending, status: 'uncertain' }), false)
  assert.equal(reviewSucceeded(pending, 'approve', { ...uncertain, status: 'approved' }), false)
  assert.equal(reviewSucceeded(uncertain, 'checkAbsent', { ...uncertain, status: 'rejected' }), true)
  assert.equal(reviewSucceeded(uncertain, 'revoke', {}), false)
  const history = selfRecords({ ...data, applications: [...data.applications, { status: 'rejected' }] })
  assert.equal(history.history.length, 1)
  assert.equal(history.pending.length, 2)
})

test('manual account approval confirms room and ID, blocks a second click and rejects a stale row', async t => {
  const calls = mock(t, config => config.method === 'get' ? dashboard() : { ...dashboard().applications[0], status: 'approved' })
  const prompts = []
  t.after(feedback.registerFeedbackHost(req => prompts.push(req)))
  const { state } = await mount(t)
  const row = state.dashboard.value.applications[0]
  const request = state.act(row, 'approve')
  await state.act(row, 'approve')
  await state.configure('enabled', false)
  assert.equal(prompts.length, 1)
  assert.match(prompts[0].message, /KU_TEST.*尚未验证.*Demo/)
  prompts[0].resolve()
  await request
  await state.act(row, 'approve')
  assert.equal(prompts.length, 1)
  assert.equal(calls.filter(c => c.method === 'post').length, 1)
  assert.equal(state.error.value, '')
})

test('cancellation and leaving during a prompt prevent privacy changes and revocations', async t => {
  const calls = mock(t, () => dashboard())
  const prompts = []
  t.after(feedback.registerFeedbackHost(req => prompts.push(req)))
  const { state, route } = await mount(t)
  const change = state.configure('selfOnly', false)
  assert.match(prompts[0].message, /其他玩家/)
  prompts[0].reject()
  await change
  const unlink = state.act(state.dashboard.value.bindings[0], 'revoke')
  assert.match(prompts[1].message, /KU_DEMO.*Demo.*白名单/)
  route.fullPath = '/players/self-service?roomId=two'
  prompts[1].resolve()
  await unlink
  assert.ok(calls.every(c => c.method === 'get'))
})

test('uncertain decisions, timeouts, and conflicts clear stale controls and do not retry writes', async t => {
  let failure
  const calls = mock(t, config => {
    if (config.method === 'get') return dashboard()
    throw new api.APIError(409, { code: failure })
  })
  t.after(feedback.registerFeedbackHost(req => req.resolve()))
  const { state } = await mount(t)
  for (const [code, expected] of [['SELF_UNCERTAIN', /勿重复添加/], ['REQUEST_TIMEOUT', /勿重复提交/], ['SELF_CONFLICT', /已变化/]]) {
    failure = code
    const row = state.dashboard.value.applications[0]
    await state.act(row, 'approve')
    assert.match(state.error.value, expected)
    assert.equal(state.dashboard.value, null)
    await state.act(row, 'approve')
    await state.load()
  }
  assert.equal(calls.filter(c => c.method === 'post').length, 3)
  assert.equal(recordStatus({ code: 'SELF_UNCERTAIN', status: 409 }).id, 'unknown')
})

test('operation history translates owner review and all private bot commands in both languages', async t => {
  mock(t, () => ({ items: [], total: 0 }))
  for (const locale of ['zh-CN', 'en-US']) {
    const { state } = await mount(t, { props: { rooms: [room] }, locale })
    for (const operationId of ['getRoomPlayerSelfService', 'updateRoomPlayerSelfService', 'reviewRoomWhitelistApplication', 'revokeRoomPlayerBinding', 'invokePlayerSelfService']) {
      assert.notEqual(state.operation({ operationId }), operationId)
    }
    const operationId = 'invokePlayerSelfService'
    for (const action of ['status', 'challenge', 'verify', 'cancel', 'unlink', 'profile', 'inventory', 'activity', 'deaths', 'apply']) {
      assert.notEqual(state.operation({ operationId, action }), state.operation({ operationId }))
    }
    assert.notEqual(state.operation({ operationId: 'reviewRoomWhitelistApplication', action: 'approve' }), state.operation({ operationId: 'reviewRoomWhitelistApplication', action: 'reject' }))
  }
})
