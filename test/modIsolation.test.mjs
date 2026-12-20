import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createRenderer, h, ssrContextKey } from 'vue'
import { createI18n } from 'vue-i18n'
import { modDiagnosticsMessages } from '../src/i18n/modDiagnosticsMessages.js'
import {
  diagnosticWorlds, findTestRoom, isolationGroups, matchesTestPreview, newTestPlan, recordIsolation,
  startIsolation, testBackups, testChanges, testRoomStatus, waitTestJob
} from '../src/lib/modIsolation.mjs'

const source = { roomId: 'source', worldId: 'Master' }
const backup = { id: 'set', roomId: source.roomId, status: 'verified', verifiedAt: '2026-01-01T10:00:00Z', restorable: true,
  parts: [{ worldId: 'Master', status: 'verified' }, { worldId: 'Caves', status: 'verified' }] }
const imported = { id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', status: 'ready', newRoomOnly: true, manifest: { candidates: [{ id: 'candidate' }] } }
const plan = newTestPlan(imported, 'Mod test')
const room = { id: 'copy', name: plan.roomName, directoryName: plan.directoryName, targetIds: ['local'] }
const copy = findTestRoom([room], source, plan)
const config = { revision: 'cfg', values: { clusterName: room.name, lanOnly: true, offline: true, masterIp: '127.0.0.1', bindIp: '127.0.0.1' } }
const overview = { roomId: room.id, shards: ['Master', 'Caves'].map(worldId => ({
  worldId, worldName: worldId, runtime: { state: 'stopped', sessionExists: false },
  placement: { appliedTargetId: 'local', state: 'aligned' }
})) }

test('diagnostics use the matching overview when the room catalog includes only a count', () => {
  assert.deepEqual(diagnosticWorlds({ id: room.id, worldCount: 2 }, overview).map(world => world.id), ['Master', 'Caves'])
  assert.deepEqual(diagnosticWorlds({ id: 'elsewhere', worldCount: 1 }, overview), [])
  assert.deepEqual(diagnosticWorlds(null, overview), [])
})

test('group known dependencies transitively and use the report only to set order', () => {
  const groups = isolationGroups([
    { id: '1', dependencies: ['2', 'missing'] }, { id: '2', dependencies: ['3'] }, { id: '3', dependencies: ['1'] },
    { id: 'local:folder' }, { id: '4', dependencies: ['2'] }
  ], [{ modIds: ['local:folder'] }])
  assert.deepEqual(groups, [['local:folder'], ['1', '2', '3', '4']])
  let state = startIsolation(groups)
  assert.equal(recordIsolation(state, false).outcome, 'notRepeated')
  state = recordIsolation(state, true)
  assert.deepEqual(state.enabled, [])
  assert.equal(recordIsolation(state, true).outcome, 'alsoWithout')
  state = recordIsolation(state, false)
  assert.deepEqual(state.enabled, ['local:folder'])
  state = recordIsolation(state, false)
  assert.deepEqual(state.enabled, ['1', '2', '3', '4'])
  assert.equal(recordIsolation(state, false).outcome, 'combination')
  const result = recordIsolation(state, true)
  assert.equal(result.outcome, 'narrowed')
  assert.deepEqual(result.candidates, [groups[1]])
  assert.equal(recordIsolation(result, true), result)
})

test('binary trials terminate for every single lead, including odd group sizes and the maximum of 512', () => {
  for (const count of [1, 2, 3, 5, 17, 512]) {
    const groups = Array.from({ length: count }, (_, i) => [String(i)])
    for (const [id] of groups) {
      let state = startIsolation(groups)
      for (let i = 0; i < 20 && !state.outcome; i++) state = recordIsolation(state, state.enabled.includes(id))
      assert.equal(state.outcome, 'narrowed')
      assert.deepEqual(state.candidates, [[id]])
    }
  }
})

test('only verified backups, new-room-only imports and unambiguous fresh local copies qualify', () => {
  assert.deepEqual(testBackups([backup, { ...backup, roomId: 'other' }, { ...backup, status: 'partial' },
    { ...backup, artifactState: 'missing' }, { ...backup, parts: backup.parts.slice(1) }], source), [backup])
  for (const patch of [{ newRoomOnly: false }, { status: 'invalid' }, { id: '../x' }, { manifest: { candidates: [{ id: 'x' }, { id: 'y' }] } }]) {
    assert.equal(newTestPlan({ ...imported, ...patch }, 'Copy'), null)
  }
  assert.equal(plan.networkPolicy, 'isolated')
  assert.equal(plan.tokenPolicy, 'none')
  assert.equal(plan.modPolicy, 'preserve')
  assert.equal(plan.mode, 'new')
  assert.equal(plan.targetRoomId, undefined)
  for (const items of [[], [room, room], [{ ...room, id: source.roomId }], [{ ...room, name: 'other' }],
    [{ ...room, targetIds: ['local', 'agent:a'] }]]) assert.equal(findTestRoom(items, source, plan), null)
  assert.ok(testRoomStatus(source, copy, overview, config).stopped)
  assert.equal(testRoomStatus(source, copy, overview, { ...config, sync: { stale: true } }), null)
  for (const patch of [{ offline: false }, { lanOnly: false }, { masterIp: 'example.invalid' }, { clusterName: 'foreign' }]) {
    assert.equal(testRoomStatus(source, copy, overview, { ...config, values: { ...config.values, ...patch } }), null)
  }
  for (const patch of [{ roomId: source.roomId }, { shards: overview.shards.slice(1) }, {
    shards: [{ ...overview.shards[0], placement: { appliedTargetId: 'agent:a', state: 'aligned' } }]
  }]) assert.equal(testRoomStatus(source, copy, { ...overview, ...patch }, config), null)
})

test('only planned enable changes in the same revision and topology may be saved', () => {
  const file = { revision: '1', topologyRevision: 'top' }
  const changes = testChanges(['1', '2', '3'], ['1', '2'], ['2', '3'])
  const preview = { ...file, nextRevision: '2', normalizedContent: 'return {}', changes: [
    { operation: 'enabled_changed', modId: '1', enabled: false }, { operation: 'enabled_changed', modId: '3', enabled: true }
  ] }
  assert.equal(matchesTestPreview(preview, file, changes), true)
  for (const patch of [{ nextRevision: '' }, { topologyRevision: 'elsewhere' }, { revision: 'stale' }, { changes: [] },
    { changes: [preview.changes[0], preview.changes[0]] }, { changes: [...preview.changes, { operation: 'removed' }] }]) {
    assert.equal(matchesTestPreview({ ...preview, ...patch }, file, changes), false)
  }
})

function receipt(kind) {
  return { id: 'job', kind, status: 'succeeded', targets: [{ targetId: imported.id }] }
}

test('stale or missing job receipts cannot trigger the next step or repeat a write', async () => {
  const job = receipt('save-import.analyze')
  const options = { kind: job.kind, target: imported.id, active: () => true, wait: async () => {} }
  for (const patch of [{ id: 'other' }, { kind: 'room.start' }, { targets: [] }, { targets: [{ targetId: 'other' }] }]) {
    assert.equal(await waitTestJob({ ...job, status: 'running' }, { ...options, read: async () => ({ ...job, ...patch }) }), null)
  }
  assert.equal(await waitTestJob(job, { ...options, active: () => false }), null)
})

let server, api, Panel
before(async () => {
  server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom' })
  api = await server.ssrLoadModule('/src/api/v2.js')
  Panel = (await server.ssrLoadModule('/src/components/runtime/ModIsolationPanel.vue')).default
})
after(async () => { await server?.close() })

function mount(t) {
  const renderer = createRenderer({
    createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
    insert() {}, remove() {}, patchProp() {}, setElementText() {}, setText() {}, parentNode: () => null, nextSibling: () => null
  })
  let state
  const wrapped = { ...Panel, setup: (props, context) => (state = Panel.setup(props, context)), render: () => null }
  const app = renderer.createApp({ render: () => h(wrapped, source) })
  app.provide(ssrContextKey, { modules: new Set() })
  app.use(createI18n({ legacy: false, locale: 'en-US', messages: modDiagnosticsMessages }))
  app.mount({})
  t.after(() => app.unmount())
  return state
}

test('copy workflow is demand-driven, writes only one stopped copy world and keeps the original save untouched', async t => {
  const calls = []
  let revision = 'initial', running = false
  const list = t.mock.method(api.backupSetsV2API, 'list', async () => ({ items: [backup] }))
  t.mock.method(api.backupVaultV2API, 'importSet', async () => ({ import: imported, job: receipt('save-import.analyze') }))
  t.mock.method(api.saveImportsV2API, 'get', async () => imported)
  t.mock.method(api.saveImportsV2API, 'apply', async (id, input) => {
    assert.deepEqual(input, plan)
    calls.push(['copy', id])
    return receipt('save-import.apply')
  })
  t.mock.method(api.roomsV2API, 'controlPlaneList', async () => ({ items: [room] }))
  t.mock.method(api.configurationV2API, 'room', async () => config)
  t.mock.method(api.runtimeV2API, 'overview', async () => running ? {
    ...overview, shards: overview.shards.map(item => ({ ...item, runtime: { state: 'running', sessionExists: true } }))
  } : overview)
  t.mock.method(api.modsV2API, 'configurationFile', async (roomId, worldId) => ({
    roomId, worldId, content: 'return {}', revision, topologyRevision: 'top', worldRevisions: { Master: revision, Caves: 'other' }
  }))
  t.mock.method(api.modDiagnosticsV2API, 'analyze', async (roomId, worldId) => ({
    observation: { roomId, worldId, targetId: 'local', configurationRevision: revision,
      mods: revision === 'initial' ? [{ id: '100', fileStatus: 'present' }, { id: '200', fileStatus: 'present' }] : [] }
  }))
  t.mock.method(api.roomsV2API, 'action', async (roomId, action, ids) => {
    calls.push([action, roomId, ids])
    running = action === 'start'
    return { ...receipt('room.' + action), roomId }
  })
  t.mock.method(api.modsV2API, 'previewConfigurationFile', async (roomId, worldId, input) => {
    calls.push(['preview', roomId, worldId])
    assert.deepEqual(input.enabledOverrides, { '100': false, '200': false })
    return {
      normalizedContent: 'return {}', revision, topologyRevision: 'top', nextRevision: 'second',
      changes: ['100', '200'].map(modId => ({ modId, operation: 'enabled_changed', enabled: false }))
    }
  })
  t.mock.method(api.modsV2API, 'applyConfigurationFile', async (roomId, worldId, input) => {
    calls.push(['write', roomId, worldId])
    assert.deepEqual(input.worldIds, [source.worldId])
    assert.equal(input.downloadMissing, false)
    assert.equal(input.expectedRevision, revision)
    revision = 'second'
    return { revisions: { Master: revision }, publishedTargets: 1 }
  })
  const state = mount(t)
  assert.equal(list.mock.callCount(), 0)
  await state.loadBackups()
  await Promise.all([state.createCopy(), state.createCopy()])
  assert.equal(state.error.value, '')
  assert.deepEqual(calls, [['copy', imported.id]])
  await state.control('start')
  await state.record(true)
  assert.equal(state.trial.value.phase, 'baseline')
  await state.control('stop')
  await state.record(true)
  assert.equal(state.trial.value.phase, 'control')
  running = true
  await state.applyGroup()
  assert.match(state.error.value, /Stop the copy/)
  running = false
  await state.applyGroup()
  assert.equal(state.error.value, '')
  assert.deepEqual(calls, [
    ['copy', imported.id], ['start', room.id, ['Master', 'Caves']], ['stop', room.id, ['Master', 'Caves']],
    ['preview', room.id, 'Master'], ['write', room.id, 'Master']
  ])
  revision = 'manual-change'
  await state.control('start')
  assert.match(state.error.value, /Settings, mods or placement changed/)
  assert.equal(calls.length, 5)
})
