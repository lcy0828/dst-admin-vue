import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createRenderer, createSSRApp, effectScope, h, nextTick, reactive, ref, ssrContextKey } from 'vue'
import { createI18n } from 'vue-i18n'
import { renderToString } from '@vue/server-renderer'
import { protectionSwitches, useRoomRuntimeProtection } from '../src/composables/useRoomRuntimeProtection.js'

let server, Protection, rooms, client
before(async () => {
  server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom' })
  Protection = (await server.ssrLoadModule('/src/components/rooms/RoomRuntimeProtection.vue')).default
  const api = await server.ssrLoadModule('/src/api/v2.js')
  rooms = api.roomsV2API
  client = api.default
})
after(async () => { await server?.close() })

const settle = () => new Promise(resolve => setImmediate(resolve))
const settings = { autoRecover: false, restoreOnBoot: false, alerts: false }
const legacy = (roomId, extra) => ({ roomId, ...settings, worlds: [], alertsActive: [], ...extra })
const status = (roomId, extra) => legacy(roomId, { settingsRevision: 'rev-1', ...extra })

test('the v2 client uses room-scoped GET and PUT, unwraps envelopes and preserves cancellations', async t => {
  const original = client.defaults.adapter
  t.after(() => { client.defaults.adapter = original })
  const calls = []
  const view = status('A/B')
  client.defaults.adapter = async config => {
    calls.push(config)
    return { config, status: 200, data: { data: view, error: null } }
  }
  const controller = new AbortController()
  assert.deepEqual(await rooms.runtimeProtection(view.roomId, { signal: controller.signal }), view)
  const payload = { ...settings, settingsRevision: 'rev-1' }
  assert.deepEqual(await rooms.updateRuntimeProtection(view.roomId, payload), view)
  controller.abort()
  await assert.rejects(rooms.runtimeProtection(view.roomId, { signal: controller.signal }), { code: 'ERR_CANCELED' })
  assert.deepEqual(calls.map(({ method, url, runtimeTarget }) => [method, url, runtimeTarget]), [
    ['get', '/rooms/A%2FB/runtime-protection', false],
    ['put', '/rooms/A%2FB/runtime-protection', false]
  ])
  assert.deepEqual(JSON.parse(calls[1].data), payload)
})

test('the settings card displays a real API conflict and the refreshed switches, without a second PUT', async t => {
  const original = client.defaults.adapter
  t.after(() => { client.defaults.adapter = original })
  const calls = []
  client.defaults.adapter = async config => {
    calls.push(config.method)
    if (config.method === 'put') {
      assert.deepEqual(JSON.parse(config.data), { ...settings, autoRecover: true, alerts: true, settingsRevision: 'rev-1' })
      throw { response: { status: 409, data: { error: { code: 'PROTECTION_SETTINGS_CHANGED' } } } }
    }
    const view = calls.length === 1 ? status('A', { autoRecover: true }) : status('A', { settingsRevision: 'rev-2' })
    return { config, status: 200, data: { data: view, error: null } }
  }
  const html = await render(null, 'zh-CN', {}, state => state.toggle('alerts', true))
  assert.deepEqual(calls, ['get', 'put', 'get'])
  assert.match(html, /本次修改未保存/)
  assert.equal((html.match(/aria-checked="false"/g) || []).length, 3)
  assert.doesNotMatch(html, /PROTECTION_SETTINGS_CHANGED|rev-1|rev-2/)
})

function fixture(t, page) {
  const scope = effectScope()
  t.after(() => scope.stop())
  const room = ref('A'), reads = [], writes = []
  function request(list, values) {
    return new Promise((resolve, reject) => list.push({ ...values, resolve, reject }))
  }
  const state = scope.run(() => useRoomRuntimeProtection(room, {
    runtimeProtection: (id, options) => request(reads, { id, ...options }),
    updateRuntimeProtection: (id, payload) => request(writes, { id, payload })
  }, page))
  return { ...state, room, reads, writes, scope }
}

test('switches send only the three booleans and the last confirmed settings revision', async t => {
  const { reads, writes, snapshot, save, refresh } = fixture(t)
  assert.equal(await save('alerts', true), false)
  reads[0].resolve(status('A', { worlds: null, alertsActive: null, extra: 'not for PUT' }))
  await settle()
  assert.deepEqual(snapshot.value.worlds, [])
  assert.equal(await save('roomId', true), false)
  assert.equal(await save('autoRecover', 'true'), false)
  assert.equal(await save('autoRecover', false), false)
  const expected = { ...settings }
  for (const key of protectionSwitches) {
    const change = save(key, true)
    assert.equal(snapshot.value[key], false)
    assert.equal(await save(key, true), false)
    await refresh()
    assert.equal(reads.length, 1)
    const write = writes.at(-1)
    assert.equal(write.id, 'A')
    expected[key] = true
    assert.deepEqual(write.payload, { ...expected, settingsRevision: 'rev-' + writes.length })
    write.resolve(status('A', { ...expected, settingsRevision: 'rev-' + (writes.length + 1) }))
    assert.equal(await change, true)
    assert.equal(snapshot.value[key], true)
  }
  assert.equal(writes.length, 3)
})

test('a stale settings write reloads without retrying and requires a new user action on the latest switches', async t => {
  const { reads, writes, snapshot, save, conflict, error } = fixture(t)
  reads[0].resolve(status('A', { autoRecover: true }))
  await settle()
  const change = save('alerts', true)
  assert.deepEqual(writes[0].payload, { ...settings, autoRecover: true, alerts: true, settingsRevision: 'rev-1' })
  writes[0].reject({ status: 409, code: 'PROTECTION_SETTINGS_CHANGED' })
  await settle()
  assert.equal(reads.length, 2)
  assert.equal(await save('alerts', true), false)
  reads[1].resolve(status('A', { settingsRevision: 'rev-2' }))
  assert.equal(await change, false)
  assert.equal(conflict.value, true)
  assert.equal(error.value, null)
  assert.equal(snapshot.value.autoRecover, false)
  assert.equal(writes.length, 1)
  const retry = save('alerts', true)
  assert.deepEqual(writes[1].payload, { ...settings, alerts: true, settingsRevision: 'rev-2' })
  writes[1].resolve(status('A', { alerts: true, settingsRevision: 'rev-3' }))
  assert.equal(await retry, true)
  assert.equal(conflict.value, false)
})

test('legacy saves check for changes before writing and stop if the room changes during the check', async t => {
  const { room, reads, writes, snapshot, save, conflict } = fixture(t)
  reads[0].resolve(legacy('A', { autoRecover: true }))
  await settle()
  const stale = save('alerts', true)
  reads[1].resolve(legacy('A'))
  assert.equal(await stale, false)
  assert.equal(conflict.value, true)
  assert.equal(snapshot.value.autoRecover, false)
  assert.equal(writes.length, 0)
  const retry = save('alerts', true)
  reads[2].resolve(legacy('A'))
  await settle()
  assert.deepEqual(writes[0].payload, { ...settings, alerts: true })
  writes[0].resolve(legacy('A', { alerts: true }))
  assert.equal(await retry, true)
  const late = save('autoRecover', true)
  room.value = 'B'
  assert.equal(reads[3].signal.aborted, true)
  reads[3].resolve(legacy('A', { alerts: true }))
  assert.equal(await late, false)
  assert.equal(writes.length, 1)
  reads[4].resolve(status('B'))
  await settle()
  assert.equal(snapshot.value.roomId, 'B')
})

test('invalid revisions and missing acknowledgements cannot downgrade a versioned save to a legacy write', async t => {
  const { reads, writes, snapshot, save, refresh, error } = fixture(t)
  for (const settingsRevision of [null, '', ' ', 42, 'x'.repeat(65)]) {
    reads.at(-1).resolve(status('A', { settingsRevision }))
    await settle()
    assert.equal(snapshot.value, null)
    assert.equal(await save('alerts', true), false)
    void refresh()
  }
  reads.at(-1).resolve(status('A'))
  await settle()
  const change = save('alerts', true)
  writes[0].resolve(legacy('A', { alerts: true }))
  assert.equal(await change, false)
  assert.equal(error.value.key, 'saveFailed')
  assert.equal(await save('alerts', true), false)
  assert.equal(writes.length, 1)
})

test('a delayed conflict response cannot replace the next room or resubmit a write', async t => {
  const { room, reads, writes, snapshot, save, conflict } = fixture(t)
  reads[0].resolve(status('A'))
  await settle()
  const change = save('alerts', true)
  writes[0].reject({ status: 409, code: 'PROTECTION_SETTINGS_CHANGED' })
  await settle()
  room.value = 'B'
  assert.equal(reads[1].signal.aborted, true)
  reads[2].resolve(status('B'))
  reads[1].resolve(status('A', { autoRecover: true }))
  assert.equal(await change, false)
  assert.equal(conflict.value, false)
  assert.equal(snapshot.value.roomId, 'B')
  assert.equal(writes.length, 1)
})

test('changing rooms and unmounting invalidate old reads and acknowledgements without replay', async t => {
  const { room, reads, writes, snapshot, save, scope } = fixture(t)
  room.value = 'B'
  assert.equal(reads[0].signal.aborted, true)
  reads[1].resolve(status('B'))
  reads[0].resolve(status('A', { alerts: true }))
  await settle()
  assert.equal(snapshot.value.roomId, 'B')
  const first = save('autoRecover', true)
  room.value = 'C'
  assert.equal(snapshot.value, null)
  reads[2].resolve(status('C'))
  writes[0].resolve(status('B', { autoRecover: true }))
  assert.equal(await first, false)
  assert.equal(snapshot.value.roomId, 'C')
  const second = save('alerts', true)
  scope.stop()
  writes[1].resolve(status('C', { alerts: true }))
  assert.equal(await second, false)
  assert.deepEqual(writes.map(write => write.id), ['B', 'C'])
})

test('a stable world receives and clears new alerts while open, with no overlapping reads or hidden/disabled polling', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const page = new EventTarget()
  const visibility = state => {
    page.visibilityState = state
    page.dispatchEvent(new Event('visibilitychange'))
  }
  visibility('hidden')
  const { reads, room, scope, snapshot, refreshInBackground } = fixture(t, page)
  assert.equal(reads.length, 0)
  visibility('visible')
  const running = { alerts: true, worlds: [{ worldId: 'a', state: 'watching' }] }
  reads[0].resolve(status('A', running))
  await settle()
  t.mock.timers.tick(60_000)
  t.mock.timers.tick(120_000)
  assert.equal(reads.length, 2)
  reads[1].resolve(status('A', { ...running, alertsActive: [{ code: 'disk_low' }] }))
  await settle()
  assert.equal(snapshot.value.alertsActive[0].code, 'disk_low')
  t.mock.timers.tick(60_000)
  reads[2].resolve(status('A', running))
  await settle()
  assert.deepEqual(snapshot.value.alertsActive, [])
  t.mock.timers.tick(60_000)
  visibility('hidden')
  assert.equal(reads[3].signal.aborted, true)
  reads[3].resolve(status('A', { ...running, alertsActive: [{ code: 'disk_low' }] }))
  await settle()
  assert.deepEqual(snapshot.value.alertsActive, [])
  t.mock.timers.tick(120_000)
  void refreshInBackground()
  assert.equal(reads.length, 4)
  visibility('visible')
  reads[4].resolve(status('A', { autoRecover: true, worlds: [{ worldId: 'a', state: 'pending' }] }))
  await settle()
  t.mock.timers.tick(15_000)
  reads[5].resolve(status('A', { autoRecover: true, worlds: [{ worldId: 'a', state: 'recovered' }] }))
  await settle()
  assert.equal(snapshot.value.worlds[0].state, 'recovered')
  room.value = 'B'
  reads[6].resolve(status('B'))
  await settle()
  t.mock.timers.tick(120_000)
  assert.equal(reads.length, 7)
  scope.stop()
  visibility('hidden')
  visibility('visible')
  t.mock.timers.tick(120_000)
  assert.equal(reads.length, 7)
})

test('events during an older read coalesce into one additional read and are forgotten on room change', async t => {
  const { room, reads, snapshot, refreshInBackground } = fixture(t)
  void refreshInBackground()
  void refreshInBackground()
  assert.equal(reads.length, 1)
  reads[0].resolve(status('A', { autoRecover: true, worlds: [{ worldId: 'a', state: 'recovering' }] }))
  await settle()
  assert.equal(reads.length, 2)
  reads[1].resolve(status('A', { autoRecover: true, worlds: [{ worldId: 'a', state: 'recovered' }] }))
  await settle()
  assert.equal(snapshot.value.worlds[0].state, 'recovered')
  assert.equal(reads.length, 2)
  void refreshInBackground()
  void refreshInBackground()
  room.value = 'B'
  reads[2].resolve(status('A'))
  reads[3].resolve(status('B'))
  await settle()
  assert.equal(snapshot.value.roomId, 'B')
  assert.equal(reads.length, 4)
})

test('a status read cannot overwrite a submitted change or turn a network gap into a cleared alert', async t => {
  const { reads, writes, snapshot, error, loading, save, refreshInBackground } = fixture(t)
  const alertsActive = [{ code: 'backup_overdue' }]
  reads[0].resolve(status('A', { alerts: true, alertsActive }))
  await settle()
  const late = refreshInBackground()
  assert.equal(loading.value, false)
  const change = save('autoRecover', true)
  assert.equal(reads[1].signal.aborted, true)
  await refreshInBackground()
  assert.equal(reads.length, 2)
  writes[0].resolve(status('A', { autoRecover: true, alerts: true, alertsActive, settingsRevision: 'rev-2' }))
  assert.equal(await change, true)
  reads[1].resolve(status('A'))
  await late
  assert.equal(snapshot.value.settingsRevision, 'rev-2')
  const failed = refreshInBackground()
  reads[2].reject({ status: 0, code: 'REQUEST_TIMEOUT' })
  await failed
  assert.equal(error.value.key, 'loadFailed')
  assert.deepEqual(snapshot.value.alertsActive, alertsActive)
  assert.equal(await save('alerts', false), false)
  const denied = refreshInBackground()
  reads[3].reject({ status: 403 })
  await denied
  assert.equal(snapshot.value, null)
  assert.equal(writes.length, 1)
})

test('missing routes, deleted rooms, malformed responses and unconfirmed saves never enable accidental writes', async t => {
  const { reads, writes, error, save, refresh, snapshot } = fixture(t)
  reads[0].reject({ status: 404, code: 'INVALID_RESPONSE' })
  await settle()
  assert.equal(error.value.key, 'unsupported')
  const missing = refresh()
  reads.at(-1).reject({ status: 404, code: 'RESOURCE_NOT_FOUND' })
  await missing
  assert.equal(error.value.key, 'loadFailed')
  for (const response of [status('other'), status('A', { alerts: undefined }), status('A', { worlds: [null] })]) {
    const get = refresh()
    reads.at(-1).resolve(response)
    await get
    assert.equal(snapshot.value, null)
    assert.equal(await save('alerts', true), false)
  }
  for (const failure of ['timeout', 'wrong response']) {
    const get = refresh()
    reads.at(-1).resolve(status('A'))
    await get
    const put = save('alerts', true)
    if (failure === 'timeout') writes.at(-1).reject({ code: 'REQUEST_TIMEOUT' })
    else writes.at(-1).resolve(status('A'))
    assert.equal(await put, false)
    assert.equal(error.value.key, 'saveFailed')
    assert.equal(snapshot.value.alerts, false)
    assert.equal(await save('autoRecover', true), false)
  }
  assert.equal(writes.length, 2)
})

async function render(view, locale = 'zh-CN', options = {}, action) {
  const original = rooms.runtimeProtection
  if (view) rooms.runtimeProtection = async () => view
  const component = {
    ...Protection,
    async setup(props, context) {
      const state = Protection.setup(props, context)
      await settle()
      await action?.(state)
      return state
    }
  }
  const app = createSSRApp({ render: () => h(component, { roomId: 'A', ...options }) })
  app.use(createI18n({ legacy: false, locale }))
  app.component('RouterLink', { props: ['to'], setup: (props, { slots }) => () => h('a', { href: typeof props.to === 'string' ? props.to : props.to.path }, slots.default()) })
  try { return await renderToString(app) } finally { rooms.runtimeProtection = original }
}

test('localized controls keep log details closed and healthy dashboards quiet', async () => {
  const view = status('A', {
    autoRecover: true, alerts: true,
    worlds: [{ worldId: 'a', worldName: 'Master', state: 'exhausted', attempts: 3, firstError: '<script>unsafe</script>' },
      { worldId: 'b', worldName: 'Caves', state: 'pending', attempts: 1, nextAttemptAt: '2026-03-01T05:00:00Z' }],
    alertsActive: [{ code: 'backup_overdue', message: '备份已逾期', since: '2026-03-01T04:00:00Z' }]
  })
  const zh = await render(view)
  assert.equal((zh.match(/role="switch"/g) || []).length, 3)
  assert.match(zh, /已尝试 3 \/ 3 次/)
  assert.match(zh, /下次尝试/)
  assert.match(zh, /aria-expanded="false"[^>]*>.*查看最早的报错/)
  assert.doesNotMatch(zh, /unsafe/)
  assert.match(zh, /备份已逾期/)
  assert.match(zh, /\/system\/settings\?tab=notification/)
  const en = await render(view, 'en-US')
  assert.match(en, /Restart after a crash/)
  assert.match(en, /Retries stopped/)
  assert.match(en, /A backup is overdue/)
  const home = await render(view, 'zh-CN', { compact: true })
  assert.match(home, /Master · 已停止重试/)
  assert.match(home, /查看运行保护/)
  assert.doesNotMatch(home, /unsafe|role="switch"/)
  assert.doesNotMatch(await render(status('A'), 'zh-CN', { compact: true }), /运行保护提醒|role="switch"/)
})

test('the dashboard follows recovery start and completion, ignoring progress ticks and duplicate unresponsive alerts', async t => {
  const props = reactive({ compact: true, roomId: 'A', worlds: [{ id: 'a', status: 'stopped', sessionExists: true }] })
  const calls = []
  const original = rooms.runtimeProtection
  t.after(() => { rooms.runtimeProtection = original })
  rooms.runtimeProtection = async id => {
    calls.push(id)
    return status(id, { alerts: true, alertsActive: [{ code: 'unresponsive', worldId: 'a' }] })
  }
  let state
  const renderer = createRenderer({
    createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
    insert() {}, remove() {}, patchProp() {}, setElementText() {}, setText() {}, parentNode: () => null, nextSibling: () => null
  })
  const component = { ...Protection, setup: (props, context) => (state = Protection.setup(props, context)), render: () => null }
  const app = renderer.createApp({ render: () => h(component, props) })
  app.provide(ssrContextKey, { modules: new Set() })
  const activeJobs = ref([]), recentProgressJobs = ref([])
  app.provide(Symbol.for('dst-admin:global-job-status'), { activeJobs, recentProgressJobs })
  app.use(createI18n({ legacy: false, locale: 'zh-CN' }))
  app.mount({})
  t.after(() => app.unmount())
  await settle()
  assert.equal(state.attention.value.length, 0)
  for (let cycle = 1; cycle <= 3; cycle++) {
    props.worlds = [{ ...props.worlds[0], cycle }]
    await nextTick()
  }
  assert.deepEqual(calls, ['A'])
  props.worlds[0].status = 'running'
  await settle()
  props.roomId = 'B'
  props.worlds = [{ id: 'b', status: 'running' }]
  await settle()
  assert.deepEqual(calls, ['A', 'A', 'B'])
  recentProgressJobs.value = [{ id: 'other', kind: 'room.recover', roomId: 'A' }]
  await settle()
  assert.equal(calls.length, 3)
  const job = { id: 'recovery', kind: 'room.recover', roomId: 'B' }
  activeJobs.value = [job]
  await settle()
  assert.deepEqual(calls, ['A', 'A', 'B', 'B'])
  activeJobs.value = [{ ...job, progress: 50 }]
  await settle()
  assert.equal(calls.length, 4)
  activeJobs.value = []
  recentProgressJobs.value = [job]
  await settle()
  assert.deepEqual(calls, ['A', 'A', 'B', 'B', 'B'])
})
