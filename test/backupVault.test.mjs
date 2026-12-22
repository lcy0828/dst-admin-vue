import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createRenderer, createSSRApp, h, nextTick, reactive, ref, ssrContextKey } from 'vue'
import { createI18n } from 'vue-i18n'
import { routeLocationKey, routerKey } from 'vue-router'
import { renderToString } from '@vue/server-renderer'
import { backupVaultMessages } from '../src/i18n/backupVaultMessages.js'
import { taskProgressMessages } from '../src/i18n/taskProgressMessages.js'
import { isTaskProgressJob, taskProgress } from '../src/lib/taskProgress.mjs'
import { backupCoverageState, unusedImportDirectory, usableBackupSet, vaultAgentOptions, vaultImportPayload,
  vaultPayload, vaultSettings, validVaultPassword } from '../src/lib/backupVault.mjs'

let server, api, vault, messages, Panel, Coverage, Imports, Catalog, Editor
before(async () => {
  server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' })
  api = await server.ssrLoadModule('/src/api/v2.js')
  messages = (await server.ssrLoadModule('/src/i18n/messages.js')).messages
  vault = api.backupVaultV2API
  Panel = (await server.ssrLoadModule('/src/views/backups/BackupVaultPanel.vue')).default
  Coverage = (await server.ssrLoadModule('/src/components/rooms/RoomBackupCoverage.vue')).default
  Imports = (await server.ssrLoadModule('/src/views/backups/SaveImportsPanel.vue')).default
  // BackupSchedulePanel loads the automation client, which registers window listeners.
  globalThis.window = new EventTarget()
  try {
    Catalog = (await server.ssrLoadModule('/src/views/backups/DistributedBackupPanel.vue')).default
  } finally { delete globalThis.window }
  Editor = (await server.ssrLoadModule('/src/views/backups/BackupVaultSettings.vue')).default
})
after(async () => { await server?.close() })

const settle = () => new Promise(resolve => setImmediate(resolve))
const filename = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.age'
const olderId = '00000000-0000-4000-8000-000000000001'
const local = { kind: 'local', directory: '/mnt/archive', automatic: true }
const settings = { ...local, revision: 'revision-1', configured: true, hasSecret: false, hasPassword: true, records: [] }
const recoveryPassword = 'x'.repeat(12)
const room = { name: 'Garden', id: 'room-A', directoryName: 'Garden' }
const receipt = { import: { id: 'import-A', status: 'uploaded' }, job: { id: 'job-A', kind: 'save-import.analyze', status: 'succeeded' } }

test('all vault routes use the controller, long reads have extended timeouts and secrets stay out of URLs', async t => {
  const original = api.default.defaults.adapter
  t.after(() => { api.default.defaults.adapter = original })
  const calls = []
  api.default.defaults.adapter = async config => {
    calls.push(config)
    return { config, status: 200, data: { data: config.url.endsWith('/import') ? receipt : settings, error: null } }
  }
  await vault.get()
  await vault.archives()
  assert.throws(() => vault.coverage('A/B'), /Invalid path/)
  await vault.coverage('A B')
  await vault.save({ ...local, password: recoveryPassword, revision: '0' })
  await vault.replicate('a b')
  await vault.snapshot()
  assert.deepEqual(await vault.importSet('a b'), receipt)
  assert.deepEqual(await vault.importCopy({ fileName: filename, password: recoveryPassword }), receipt)
  assert.deepEqual(calls.map(({ method, url }) => [method, url]), [
    ['get', '/backup-vault'], ['get', '/backup-vault/room-archives'], ['get', '/rooms/A%20B/backup-coverage'], ['put', '/backup-vault'],
    ['post', '/backup-sets/a%20b/actions/replicate'], ['post', '/backup-vault/actions/snapshot'],
    ['post', '/backup-sets/a%20b/actions/import'], ['post', '/backup-vault/actions/import']
  ])
  assert.ok(calls.every(config => config.runtimeTarget === false && !config.params))
  assert.ok(calls.slice(-2).every(config => config.timeout >= 4 * 60 * 60 * 1000))
  assert.deepEqual(JSON.parse(calls.at(-1).data), { fileName: filename, password: recoveryPassword })
  await vault.archives({ beforeId: olderId })
  assert.deepEqual(calls.at(-1).params, { beforeId: olderId })
  assert.ok(calls.at(-1).timeout >= 10 * 60 * 1000)
  assert.ok(calls.slice(4, 7).every(config => !config.data))
})

test('settings whitelist each destination and preserve unchanged credentials only', () => {
  const fields = { password: recoveryPassword, repeatPassword: recoveryPassword }
  assert.deepEqual(vaultPayload({ ...local, ...fields, endpoint: 'unused', username: 'unused', secret: 'unused', records: [1] }).body,
    { ...local, revision: '0', password: recoveryPassword })
  assert.deepEqual(vaultSettings({ ...settings, secret: 'unused', password: recoveryPassword }), local)
  assert.equal(vaultPayload(local).error, 'password')
  assert.equal(vaultPayload({ ...local, ...fields, directory: 'relative' }).error, 'directory')
  assert.equal(vaultPayload({ ...local, ...fields, repeatPassword: '' }).error, 'repeatPassword')
  assert.equal(validVaultPassword('界'.repeat(4)), true)
  for (const bad of ['x'.repeat(11), '界'.repeat(43), ' ' + recoveryPassword, recoveryPassword + '\n']) assert.equal(validVaultPassword(bad), false)
  const dav = { kind: 'webdav', automatic: false, username: 'sample', endpoint: 'https://example.org/saves', prefix: 'sub' }
  const previous = { ...dav, hasSecret: true, hasPassword: true, revision: 'rev' }
  assert.deepEqual(vaultPayload(dav, previous).body, { ...dav, revision: 'rev' })
  for (const patch of [{ endpoint: 'https://example.org/other' }, { username: 'another' }, { prefix: '' }]) {
    assert.equal(vaultPayload({ ...dav, ...patch }, previous).error, 'secret')
  }
  for (const endpoint of ['https://sample:user@example.org', 'file:///tmp/test', 'https://example.org?key=value']) {
    assert.equal(vaultPayload({ ...dav, endpoint }, previous).error, 'endpoint')
  }
  const cloud = { kind: 'oss', region: 'cn-hangzhou', bucket: 'archive', prefix: '', username: 'sample', secret: 'sample', ...fields }
  for (const kind of ['oss', 'cos']) {
    const { body } = vaultPayload({ ...cloud, kind, endpoint: 'https://example.org' })
    assert.equal(body.endpoint, undefined)
    assert.equal(body.bucket, cloud.bucket)
  }
  assert.equal(vaultPayload({ ...cloud, kind: 's3' }).error, 'required')
  assert.equal(vaultPayload({ ...cloud, kind: 's3', endpoint: 'https://example.org' }).body.endpoint, 'https://example.org')
})

test('only capable agents with real installations can be selected, with no local fallback', () => {
  const valid = { id: 'agent:a', kind: 'agent', online: true, configured: true, capabilities: ['runtime.backup-vault.v1'], installations: [{ id: 'native' }] }
  const options = vaultAgentOptions({ items: [
    valid, { ...valid, id: 'local', kind: 'local' }, { ...valid, id: 'agent:b', configured: false },
    { ...valid, id: 'agent:c', capabilities: [] }, { ...valid, id: 'agent:d', installations: [] }
  ] })
  assert.deepEqual(options.map(item => [item.targetId, item.installationId]), [['agent:a', 'native']])
  const destination = { kind: 'agent', targetId: valid.id, installationId: 'native', automatic: true }
  assert.deepEqual(vaultPayload({ ...local, ...destination, secret: 'unused' }, settings).body, { ...destination, revision: settings.revision })
})

test('only named room files and available, verified, restorable backup sets qualify', () => {
  const ready = { source: 'set', status: 'verified', verifiedAt: '2026-01-01T00:00:00Z', restorable: true, parts: [{}] }
  assert.equal(usableBackupSet(ready), true)
  for (const patch of [{ source: 'legacy' }, { status: 'partial' }, { artifactState: 'missing' }, { restorable: false }, { parts: [] }, { verifiedAt: '' }]) {
    assert.equal(usableBackupSet({ ...ready, ...patch }), false)
  }
  assert.deepEqual(vaultImportPayload(filename).body, { fileName: filename })
  assert.deepEqual(vaultImportPayload(filename, recoveryPassword).body, { fileName: filename, password: recoveryPassword })
  for (const invalid of ['../' + filename, 'a/' + filename, 'file.age', filename + '.zip', filename.toUpperCase()]) {
    assert.equal(vaultImportPayload(invalid).error, 'fileName')
  }
  assert.equal(vaultImportPayload(filename, 'short').error, 'password')
  assert.equal(unusedImportDirectory('Garden', [room, { directoryName: 'Garden_copy' }]), 'Garden_copy2')
})

test('backup jobs show encryption, copying and read-back verification without inventing a byte percentage', () => {
  for (const kind of ['backup-vault.snapshot', 'backup-vault.replicate', 'save-import.analyze', 'save-import.apply']) {
    assert.equal(isTaskProgressJob({ kind }), true)
    for (const [progress, step] of [[5, 0], [40, 1], [80, 2]]) {
      const model = taskProgress({ kind, progress, status: 'running' })
      assert.equal(model.percent, null)
      assert.equal(model.step, kind.startsWith('save-import.') ? 0 : step)
      for (const value of Object.values(taskProgressMessages)) {
        assert.ok(value.taskProgress[model.status])
        assert.ok(value.taskProgress.bubble[model.status])
      }
    }
    assert.equal(taskProgress({ kind, status: 'failed' }).status, 'failed')
    assert.equal(taskProgress({ kind, status: 'succeeded' }).percent, 100)
  }
  const keys = obj => Object.entries(obj).flatMap(([key, val]) => typeof val === 'string' ? [key] : keys(val).map(child => key + '.' + child))
  assert.deepEqual(keys(backupVaultMessages['zh-CN']).sort(), keys(backupVaultMessages['en-US']).sort())
  assert.doesNotMatch(JSON.stringify(backupVaultMessages['en-US']), /[\u3400-\u9fff]/)
})

function mount(t, component, props = {}, jobs = {}) {
  const renderer = createRenderer({
    createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
    insert() {}, remove() {}, patchProp() {}, setElementText() {}, setText() {}, parentNode: () => null, nextSibling: () => null
  })
  let state
  const wrapped = { ...component, setup: (props, context) => (state = component.setup(props, context)), render: () => null }
  const app = renderer.createApp({ render: () => h(wrapped, props) })
  app.provide(ssrContextKey, { modules: new Set() })
  app.provide(routeLocationKey, { query: { roomId: room.id } })
  app.provide(routerKey, { push() {} })
  app.provide(Symbol.for('dst-admin:global-job-status'), { activeJobs: ref([]), ...jobs })
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages }))
  app.mount({})
  t.after(() => app.unmount())
  return state
}

test('the homepage ignores stale room responses, updates on finished copies and separates restore evidence', async t => {
  const pending = [], activeJobs = ref([])
  t.mock.method(vault, 'coverage', (id, { signal }) => new Promise(resolve => pending.push({ id, signal, resolve })))
  const props = reactive({ roomId: 'A', compact: true })
  const state = mount(t, Coverage, props, { activeJobs })
  props.roomId = 'B'
  await nextTick()
  assert.equal(pending[0].signal.aborted, true)
  pending[1].resolve({ configured: true, localVerifiedAt: '2026-01-01T01:00:00Z' })
  pending[0].resolve({ lastError: 'obsolete' })
  await settle()
  assert.equal(state.state.value, 'noCopy')
  activeJobs.value = [{ kind: 'backup-vault.replicate', id: '1', roomId: 'B' }]
  await nextTick()
  activeJobs.value = []
  await nextTick()
  assert.equal(pending.length, 3)
  pending[2].resolve({ configured: true, copyVerifiedAt: '2026-01-01T01:00:00Z' })
  await settle()
  assert.equal(state.state.value, 'copied')
  assert.equal(state.coverage.value.startedAt, undefined)
  const lateUpload = { localVerifiedAt: '2026-01-01T00:00:00Z', copyVerifiedAt: '2026-01-01T01:00:00Z' }
  assert.equal(backupCoverageState({ ...lateUpload, latestLocalCopied: false }), 'behind')
  assert.equal(backupCoverageState({ ...lateUpload, latestLocalCopied: true }), 'current')
  assert.equal(backupCoverageState(null), 'unknown')
  assert.equal(backupCoverageState({ restoredAt: '2026-01-01T02:00:00Z' }), 'empty')
  assert.equal(backupCoverageState({ lastError: 'error' }), 'failed')
})

test('a stale edit reloads settings once without replaying the write', async t => {
  let reads = 0
  t.mock.method(vault, 'get', async () => ({ ...settings, revision: 'rev-' + ++reads }))
  const save = t.mock.method(vault, 'save', async () => { throw { status: 409, code: 'BACKUP_VAULT_CHANGED' } })
  const state = mount(t, Panel)
  await settle()
  await state.toggleAutomatic(false)
  await settle()
  assert.equal(save.mock.callCount(), 1)
  assert.deepEqual(save.mock.calls[0].arguments[0], { ...local, automatic: false, revision: 'rev-1' })
  assert.equal(state.settings.value.revision, 'rev-2')
  assert.match(state.actionError.value, /未保存/)
})

test('a second click cannot replay an import and machine copies use the offline route', async t => {
  let complete, result
  t.mock.method(vault, 'get', async () => settings)
  const request = t.mock.method(vault, 'importCopy', () => new Promise(resolve => { complete = resolve }))
  const state = mount(t, Panel, { onPrepared: value => { result = value } })
  await settle()
  state.recover({ kind: 'machine', status: 'verified', fileName: filename })
  assert.equal(state.recovery.value, null)
  state.recover({ kind: 'room', status: 'verified', fileName: filename })
  const task = state.prepareRoom()
  state.closeDialogs()
  state.prepareRoom()
  assert.equal(request.mock.callCount(), 1)
  complete(receipt)
  await task
  assert.equal(result.allowReplace, true)
  assert.equal(state.recovery.value, null)
})

test('empty machines can find recovered room archives on demand, retry, and open a new-room-only wizard', async t => {
  let result
  t.mock.method(vault, 'get', async () => ({ configured: false, revision: '0', records: [] }))
  const archive = { id: 'backup-A', roomId: 'former-room', roomName: 'Garden', name: 'Fall' }
  const list = t.mock.method(vault, 'archives', async () => ({ items: [archive], total: 1 }))
  list.mock.mockImplementationOnce(async () => { throw new Error('please retry') })
  const read = t.mock.method(vault, 'importSet', async () => ({ ...receipt, import: { ...receipt.import, newRoomOnly: true } }))
  const rooms = t.mock.method(api.roomsV2API, 'controlPlaneList', async () => ({ items: [] }))
  const state = mount(t, Panel, { onPrepared: value => { result = value } })
  await settle()
  assert.equal(list.mock.callCount(), 0)
  assert.equal(rooms.mock.callCount(), 0)
  await state.findArchives()
  assert.match(state.archiveError.value, /retry/)
  await state.findArchives()
  assert.deepEqual(state.archives.value, [archive])
  await state.prepareArchive('unlisted')
  assert.equal(read.mock.callCount(), 0)
  await state.prepareArchive(archive.id)
  assert.equal(read.mock.callCount(), 1)
  assert.equal(read.mock.calls[0].arguments[0], archive.id)
  assert.equal(result.allowReplace, false)
  t.mock.method(api.saveImportsV2API, 'get', async () => ({ ...result.import, status: 'ready',
    manifest: { candidates: [{ id: 'source', directoryName: 'Garden', tokenPresent: true, compatibility: 'ready' }] } }))
  const wizard = mount(t, Imports, { preparedImport: result, createOnly: true })
  await settle()
  assert.equal(wizard.canApply.value, true)
  assert.equal(wizard.applyPlan.directoryName, 'Garden')
  assert.deepEqual(wizard.applyModes.value.map(option => option.value), ['new'])
})

test('archive search continues on demand, retries the same batch, and replaces rather than appends the full list', async t => {
  const first = { id: 'recent', roomId: 'A' }, second = { id: 'earlier', roomId: 'B' }
  const calls = []
  t.mock.method(vault, 'get', async () => settings)
  t.mock.method(vault, 'archives', async ({ beforeId }) => {
    calls.push(beforeId)
    if (calls.length === 1) return { items: [first], nextBeforeId: olderId, unavailable: 2 }
    if (calls.length === 2) throw new Error('temporary failure')
    if (calls.length === 3) return { items: [first, second], unavailable: 1 }
    return { items: [], unavailable: 0 }
  })
  const state = mount(t, Panel)
  await settle()
  await Promise.all([state.findArchives(), state.findArchives()])
  assert.deepEqual(calls, [''])
  assert.equal(state.nextBeforeId.value, olderId)
  await state.findArchives()
  assert.equal(state.nextBeforeId.value, olderId)
  assert.equal(state.unavailable.value, 2)
  assert.deepEqual(state.archives.value, [first])
  await state.findArchives()
  assert.deepEqual(state.archives.value, [first, second])
  assert.equal(state.nextBeforeId.value, '')
  assert.equal(state.unavailable.value, 3)
  await state.findArchives()
  assert.deepEqual(calls, ['', olderId, olderId, ''])
  assert.equal(state.unavailable.value, 0)
})

test('the empty archive page distinguishes ZIP uploads from unfinished scans', async () => {
  for (const nextBeforeId of [olderId, '']) {
    const component = { ...Panel, setup(props, context) {
      const state = Panel.setup(props, context)
      state.archives.value = []
      state.unavailable.value = 2
      state.nextBeforeId.value = nextBeforeId
      return state
    } }
    const app = createSSRApp({ render: () => h(component) })
    app.use(createI18n({ legacy: false, locale: 'zh-CN', messages }))
    const html = await renderToString(app)
    assert.match(html, /旧版单个 ZIP/)
    assert.match(html, /2 份旧备份未通过校验/)
    if (nextBeforeId) {
      assert.match(html, /继续查找/)
      assert.doesNotMatch(html, /没有找到已接入/)
    } else assert.match(html, /没有找到已接入/)
  }
})

test('post-import automation requires the exact room directory across machine filters and never falls back to the raw directory as an ID', async t => {
  const item = { ...receipt.import, status: 'applied' }
  const other = { directoryName: 'Other', id: room.directoryName }
  let accessible = true
  t.mock.method(api.roomsV2API, 'controlPlaneList', async opts => ({ items: opts?.all && accessible ? [other, room] : [other] }))
  t.mock.method(api.saveImportsV2API, 'get', async () => item)
  const schedules = t.mock.method(api.backupsV2API, 'schedules', async () => ({ items: [{}] }))
  const imported = []
  const state = mount(t, Imports, { preparedImport: receipt, onImported: target => imported.push(target) })
  await settle()
  const deploy = () => state.trackJob({ ...receipt.job, id: 'apply', kind: 'save-import.apply' }, item.id, 'apply', {
    automaticBackup: true, directoryName: room.directoryName
  })
  await deploy()
  assert.equal(schedules.mock.callCount(), 1)
  assert.equal(schedules.mock.calls[0].arguments[0], room.id)
  assert.deepEqual(imported, [{ id: room.id, name: room.name }])
  accessible = false
  await deploy()
  assert.equal(schedules.mock.callCount(), 1)
  assert.equal(imported.length, 1)
})

test('the post-import room check follows only the confirmed replacement target', async t => {
  const imported = []
  const item = { ...receipt.import, status: 'applied' }
  const other = { id: 'other', name: 'Second' }
  t.mock.method(api.roomsV2API, 'controlPlaneList', async () => ({ items: [room, other] }))
  t.mock.method(api.saveImportsV2API, 'get', async () => item)
  const state = mount(t, Imports, { preparedImport: receipt, onImported: target => imported.push(target) })
  await settle()
  const deploy = id => state.trackJob({ ...receipt.job, id: 'apply', kind: 'save-import.apply' }, item.id, 'apply', null, id)
  await deploy(other.id)
  await deploy('no-longer-visible')
  assert.deepEqual(imported, [other])
})

test('vault sessions reopen with new-room restrictions, distinct paths and explicit replacement confirmation', async t => {
  const item = { ...receipt.import, status: 'ready', manifest: { candidates: [{ ...room, id: 'source', tokenPresent: true, compatibility: 'ready' }] } }
  t.mock.method(api.roomsV2API, 'controlPlaneList', async () => ({ items: [room] }))
  t.mock.method(api.saveImportsV2API, 'get', async () => ({ ...item, newRoomOnly: true }))
  const apply = t.mock.method(api.saveImportsV2API, 'apply', async () => null)
  const state = mount(t, Imports, { preparedImport: receipt })
  await settle()
  assert.equal(state.detailsOpen.value, true)
  assert.equal(state.applyPlan.directoryName, 'Garden_copy')
  assert.deepEqual(state.applyModes.value.map(option => option.value), ['new'])
  state.changeApplyMode('replace')
  assert.equal(state.applyPlan.mode, 'new')
  state.applyPlan.mode = 'replace'
  await state.applyImport()
  assert.equal(apply.mock.callCount(), 0)
  state.selectedImport.value = { ...item, newRoomOnly: false }
  state.changeApplyMode('replace')
  state.applyPlan.targetRoomId = room.id
  await state.applyImport()
  assert.equal(apply.mock.callCount(), 0)
  state.confirmReplacement(true)
  assert.equal(state.canApply.value, true)
  await state.applyImport()
  assert.equal(apply.mock.callCount(), 1)
})

test('late backup details cannot change the restore target, and stale room actions do not survive a switch', async t => {
  const other = { id: 'room-B', name: room.id, directoryName: 'Other' }
  const ready = { name: 'Winter', roomId: room.id, roomName: room.name, restorable: true, status: 'verified',
    verifiedAt: '2026-01-01T00:00:00Z', parts: [{}] }
  const items = [{ ...ready, id: 'A' }, { ...ready, id: 'B' }]
  let finish
  t.mock.method(api.roomsV2API, 'controlPlaneList', async () => ({ items: [other, room] }))
  t.mock.method(api.backupSetsV2API, 'list', async id => ({ items: id === room.id ? items : [] }))
  t.mock.method(api.backupsV2API, 'list', async () => ({ items: [{ ...ready, id: 'B' }] }))
  t.mock.method(api.backupSetsV2API, 'operations', async () => ({ items: [] }))
  t.mock.method(api.backupSetsV2API, 'get', () => new Promise(resolve => { finish = resolve }))
  const restore = t.mock.method(api.backupSetsV2API, 'restore', async () => ({ id: 'job', status: 'succeeded' }))
  const legacy = t.mock.method(api.backupsV2API, 'restore', async () => ({ id: 'old', status: 'succeeded' }))
  const state = mount(t, Catalog)
  await settle()
  assert.equal(state.selectedRoomId.value, room.id)
  const [first, second, old] = state.visibleBackupItems.value
  const pending = state.openDetails(first)
  state.detailsDialogOpen.value = false
  state.openRestoreDialog(second)
  finish(items[0])
  await pending
  assert.equal(state.selectedSet.value.id, second.id)
  assert.equal(state.detailsSet.value, null)
  await state.restoreSet()
  assert.deepEqual(restore.mock.calls[0].arguments, ['B', room.name])
  state.openRestoreDialog(old)
  await state.restoreSet()
  assert.deepEqual(legacy.mock.calls[0].arguments, ['B', room.name])
  state.openRestoreDialog(second)
  state.sets.value[1].artifactState = 'missing'
  await state.restoreSet()
  assert.equal(restore.mock.callCount(), 1)
  state.selectedRoomId.value = other.id
  await settle()
  assert.equal(state.restoreDialogOpen.value, false)
  state.openRestoreDialog(first)
  await state.restoreSet()
  assert.equal(restore.mock.callCount(), 1)
  const returned = mount(t, Catalog, { currentRoomId: other.id })
  await settle()
  assert.equal(returned.selectedRoomId.value, other.id)
})

test('a failed or mismatched detail request cannot reuse an earlier candidate, token, or overwrite approval', async t => {
  const first = { id: 'first', status: 'ready', manifest: { candidates: [{ id: 'candidate-1', tokenPresent: true, compatibility: 'ready' }] } }
  const second = { ...first, id: 'second' }
  const other = { ...room, id: 'room-B', directoryName: 'Other' }
  const rooms = t.mock.method(api.roomsV2API, 'controlPlaneList', async () => ({ items: [room, other] }))
  t.mock.method(api.saveImportsV2API, 'list', async () => ({ items: [first, second] }))
  const get = t.mock.method(api.saveImportsV2API, 'get', async () => first)
  const apply = t.mock.method(api.saveImportsV2API, 'apply', async () => null)
  const state = mount(t, Imports)
  await settle()
  await state.openDetails(first)
  state.changeApplyMode('replace')
  state.applyPlan.targetRoomId = room.id
  state.confirmReplacement(true)
  assert.equal(state.canApply.value, true)
  state.applyPlan.targetRoomId = other.id
  assert.equal(state.canApply.value, false)
  state.confirmReplacement(true)
  state.applyPlan.clusterToken = 'test-only'
  let reject
  get.mock.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail }))
  const pending = state.openDetails(second)
  assert.equal(state.canApply.value, false)
  assert.equal(state.applyPlan.clusterToken, '')
  assert.equal(state.applyPlan.confirmation, '')
  await state.applyImport()
  reject(new Error('temporarily unavailable'))
  await pending
  await state.applyImport()
  assert.equal(state.canApply.value, false)
  await state.openDetails(second)
  assert.ok(state.detailError.value)
  assert.equal(state.canApply.value, false)
  await state.openDetails(first)
  state.changeApplyMode('replace')
  state.applyPlan.targetRoomId = room.id
  state.confirmReplacement(true)
  rooms.mock.mockImplementationOnce(async () => { throw new Error('offline') })
  await state.loadRooms()
  await state.applyImport()
  assert.equal(state.canApply.value, false)
  assert.equal(state.selectedTargetRoom.value, null)
  assert.equal(apply.mock.callCount(), 0)
})

test('unknown receipts stop an overwrite without replay, and unrelated tasks cannot trigger automation', async t => {
  const item = { ...receipt.import, status: 'ready', manifest: { candidates: [{ id: 'candidate-1', compatibility: 'ready' }] } }
  t.mock.method(api.roomsV2API, 'controlPlaneList', async () => ({ items: [room] }))
  t.mock.method(api.saveImportsV2API, 'get', async () => item)
  const apply = t.mock.method(api.saveImportsV2API, 'apply', async () => ({ ...receipt.job, kind: 'save-import.apply', targets: [{ targetId: 'other' }] }))
  const state = mount(t, Imports, { preparedImport: receipt })
  await settle()
  state.changeApplyMode('replace')
  state.applyPlan.targetRoomId = room.id
  state.confirmReplacement(true)
  await state.applyImport()
  await state.applyImport()
  assert.equal(apply.mock.callCount(), 1)
  assert.equal(apply.mock.calls[0].arguments[1].automaticBackup, undefined)
  assert.equal(state.replacementConfirmed.value, false)
  assert.equal(state.canApply.value, false)
  assert.match(state.detailError.value, /未能确认/)
  assert.equal(state.selectedImport.value.status, 'ready')
})

test('a different completed job cannot be used to confirm an import or configure another room', async t => {
  const item = { ...receipt.import, status: 'ready', manifest: { candidates: [{ id: 'candidate-1', tokenPresent: true, compatibility: 'ready' }] } }
  t.mock.method(api.roomsV2API, 'controlPlaneList', async () => ({ items: [room] }))
  t.mock.method(api.saveImportsV2API, 'get', async () => item)
  const submitted = { kind: 'save-import.apply', id: 'submitted', status: 'running' }
  const apply = t.mock.method(api.saveImportsV2API, 'apply', async () => submitted)
  const status = t.mock.method(api.jobsV2API, 'controlPlaneGet', async () => ({ ...submitted, id: 'different', status: 'succeeded' }))
  let changed = false
  const state = mount(t, Imports, { preparedImport: receipt, onRoomsChanged: () => { changed = true } })
  await settle()
  globalThis.window = { setTimeout: callback => queueMicrotask(callback) }
  try {
    const pending = state.applyImport()
    assert.equal(state.applying.value, true)
    await pending
  } finally { delete globalThis.window }
  assert.equal(changed, false)
  assert.equal(apply.mock.callCount(), 1)
  assert.deepEqual(status.mock.calls[0].arguments, ['submitted'])
  assert.equal(state.canApply.value, false)
  assert.ok(state.detailError.value)
})

test('fast completed copies trigger one refresh, without affecting unrelated rooms', async t => {
  const recentProgressJobs = ref([])
  const reads = t.mock.method(vault, 'coverage', async () => ({ configured: true }))
  mount(t, Coverage, { roomId: room.id }, { recentProgressJobs })
  await settle()
  const copy = { id: 'short-job', roomId: room.id, kind: 'backup-vault.replicate', status: 'succeeded' }
  recentProgressJobs.value = [{ ...copy, id: 'other', roomId: 'room-B' }]
  await nextTick()
  assert.equal(reads.mock.callCount(), 1)
  recentProgressJobs.value = [copy]
  await nextTick()
  recentProgressJobs.value = []
  await nextTick()
  assert.equal(reads.mock.callCount(), 2)
})

test('older panels keep existing workflows when offsite routes are missing, without confusing missing rooms', async t => {
  const missing = async () => { throw { status: 404, code: 'ROUTE_NOT_FOUND' } }
  const read = t.mock.method(vault, 'coverage', missing)
  t.mock.method(vault, 'get', missing)
  const search = t.mock.method(vault, 'archives', async () => ({}))
  const state = mount(t, Panel)
  const coverage = mount(t, Coverage, { roomId: room.id })
  await settle()
  assert.match(state.loadError.value, /升级面板/)
  assert.equal(coverage.unsupported.value, true)
  await state.findArchives()
  assert.equal(search.mock.callCount(), 0)
  read.mock.mockImplementationOnce(async () => { throw { status: 404, code: 'ROOM_NOT_FOUND' } })
  await coverage.refresh()
  assert.equal(coverage.unsupported.value, false)
  assert.equal(coverage.state.value, 'unknown')
})

test('only the legacy workspace reads the full catalog and late responses cannot leak between rooms', async t => {
  const pending = []
  const read = t.mock.method(vault, 'coverage', async () => ({ configured: true }))
  t.mock.method(api.backupSetsV2API, 'list', (id, { signal }) => new Promise(resolve => pending.push({ id, signal, resolve })))
  const props = reactive({ roomId: 'A', compact: true })
  const state = mount(t, Coverage, props)
  await settle()
  assert.equal(pending.length, 0)
  for (const error of [{ status: 403 }, { status: 404, code: 'ROOM_NOT_FOUND' }, { status: 0 }, { status: 503 }]) {
    read.mock.mockImplementationOnce(async () => { throw error })
    await state.refresh()
  }
  assert.equal(pending.length, 0)
  read.mock.mockImplementation(async () => { throw { status: 404, code: 'INVALID_RESPONSE' } })
  mount(t, Coverage, { roomId: 'A' })
  await state.refresh()
  assert.equal(state.loading.value, false)
  assert.equal(pending.length, 1)
  props.roomId = 'B'
  await settle()
  assert.equal(pending[0].signal.aborted, true)
  assert.equal(pending[1].id, 'B')
  pending[1].resolve({ items: [
    { roomId: 'B', status: 'failed', createdAt: '2026-04-01' },
    { roomId: 'B', status: 'verified', createdAt: '2026-01-01' },
    { roomId: 'B', status: 'verified', create_time: '2026-02-01' },
    { roomId: 'A', status: 'verified', createdAt: '2026-03-01' }
  ] })
  await settle()
  pending[0].resolve({ items: [{ roomId: 'A', createdAt: '2026-05-01' }] })
  await settle()
  assert.equal(state.latestBackup.value.roomId, 'B')
  assert.equal(state.latestBackup.value.create_time, '2026-02-01')
})

test('editing the destination clears typed credentials, and unknown storage types never save as local', async t => {
  const original = { ...settings, kind: 'webdav', endpoint: 'https://example.org/dav', username: 'sample', hasSecret: true }
  const editor = mount(t, Editor, { settings: original })
  editor.form.value.secret = 'test-only'
  editor.form.value.endpoint = 'https://example.net/dav'
  assert.equal(editor.form.value.secret, '')
  assert.equal(editor.canKeepSecret.value, false)
  t.mock.method(vault, 'get', async () => ({ ...settings, kind: 'future' }))
  const save = t.mock.method(vault, 'save', async () => settings)
  const state = mount(t, Panel)
  await settle()
  await state.toggleAutomatic(false)
  assert.equal(save.mock.callCount(), 0)
  assert.equal(state.settings.value, null)
})

test('localized records distinguish machine recovery and room imports without disclosing credentials', async () => {
  const component = { ...Panel, setup(props, context) {
    const state = Panel.setup(props, context)
    state.settings.value = { ...settings, records: [
      { id: '1', kind: 'room', name: 'Garden', fileName: filename, status: 'verified' },
      { id: '2', kind: 'machine', status: 'verified' },
      { id: '3', kind: 'room', status: 'failed', message: '<script>unsafe</script>' }
    ] }
    return state
  } }
  for (const locale of ['zh-CN', 'en-US']) {
    const app = createSSRApp({ render: () => h(component) })
    app.use(createI18n({ legacy: false, locale, messages }))
    const html = await renderToString(app)
    assert.match(html, /machine-recovery.md/)
    assert.equal((html.match(locale === 'zh-CN' ? /新建或恢复房间/g : /Create or restore room/g) || []).length, 1)
    assert.doesNotMatch(html, /<script>|backupVault\./)
    assert.match(html, /&lt;script&gt;/)
  }
})
