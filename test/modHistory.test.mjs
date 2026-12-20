import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { babelParse } from '@vue/compiler-sfc'
import { createI18n } from 'vue-i18n'
import { createOpenAPIClient } from '../src/api/openapiClient.mjs'
import { modMessages } from '../src/i18n/modMessages.js'
import { canRestoreModFiles, defaultModMapping, modChangeLabelKey, modFileImpact, modRestoreConfirmed, modRestoreRequest } from '../src/lib/modHistory.mjs'
import { modArchiveError, modVersionTarget, MOD_ZIP_LIMIT, validLocalModName } from '../src/lib/modFileVersions.mjs'

const worlds = [{ id: 'one', directoryName: 'Master' }, { id: 'two', directoryName: 'Caves' }]

test('history only targets original world IDs, while presets match unique directories across rooms', () => {
  const stored = [
    { worldId: 'one', directoryName: 'Master' },
    { worldId: 'another', directoryName: 'Caves' }
  ]
  for (const kind of ['history', 'verified']) {
    assert.deepEqual(defaultModMapping({ kind, worlds: stored }, worlds), { one: 'one' })
  }
  assert.deepEqual(defaultModMapping({ kind: 'preset', worlds: stored }, worlds), { one: 'one', two: 'another' })
  const ambiguous = [...stored, { worldId: 'other', directoryName: 'Caves' }]
  assert.deepEqual(defaultModMapping({ kind: 'preset', worlds: ambiguous }, worlds), { one: 'one' })
  assert.deepEqual(defaultModMapping({ kind: 'preset', worlds: [] }, worlds), {})
})

const mapping = { one: 'one', two: 'another' }
const preview = {
  worlds: [
    { worldId: 'one', sourceWorldId: 'one', changed: true },
    { worldId: 'two', sourceWorldId: 'another', changed: false }
  ],
  topologyRevision: 'placement',
  revisions: { one: 'a', two: 'b', extra: 'c' }
}
test('restore checks room placement, selected sources and every target revision without forwarding extra worlds', () => {
  const expected = { worldMapping: mapping, expectedRevisions: { one: 'a', two: 'b' }, expectedTopologyRevision: 'placement' }
  assert.deepEqual(modRestoreRequest(mapping, preview), expected)
  assert.equal(modRestoreRequest({}, preview), null)
  assert.equal(modRestoreRequest(mapping, null), null)
  assert.equal(modRestoreRequest({ one: 'one' }, preview), null)
  assert.equal(modRestoreRequest({ ...mapping, two: 'different' }, preview), null)
  assert.equal(modRestoreRequest(mapping, { ...preview, topologyRevision: '' }), null)
  assert.equal(modRestoreRequest(mapping, { ...preview, revisions: { one: 'a' } }), null)
  assert.equal(modRestoreRequest(mapping, { ...preview, worlds: [preview.worlds[0], preview.worlds[0]] }), null)
})

test('only explicitly selected, verified and complete file plans can ride alongside a configuration restore', () => {
  const plan = {
    ...preview,
    filePlanRevision: 'files',
    files: [
      { state: 'available', affectedRoomIds: ['x', 'y'] },
      { state: 'available', affectedRoomIds: ['x', 'z'] },
      { state: 'current', affectedRoomIds: ['other'] }
    ]
  }
  assert.equal(modFileImpact(plan.files), 3)
  const selection = { kind: 'verified', includeFiles: true }
  assert.equal(modRestoreRequest(mapping, plan, selection).filePlanRevision, 'files')
  assert.equal(Object.hasOwn(modRestoreRequest(mapping, plan), 'filePlanRevision'), false)
  assert.equal(canRestoreModFiles('preset', plan), false)
  assert.equal(canRestoreModFiles('history', plan), false)
  assert.equal(canRestoreModFiles('verified', { ...plan, filePlanRevision: '' }), false)
  assert.equal(canRestoreModFiles('verified', { ...plan, files: [{ state: 'current' }] }), false)
  for (const state of ['unknown', 'missing', 'new-state']) {
    assert.equal(modRestoreRequest(mapping, { ...plan, files: [...plan.files, { state }] }, selection), null)
  }
})

test('a partial response cannot confirm a multi-world or file-only restore', () => {
  assert.equal(modRestoreConfirmed(preview, false, null), false)
  assert.equal(modRestoreConfirmed(preview, false, { publishedTargets: 1 }), true)
  assert.equal(modRestoreConfirmed(preview, false, { publishedTargets: 1, restoredFiles: 1 }), false)
  const mixed = { ...preview, files: [{ state: 'available' }, { state: 'available' }, { state: 'current' }] }
  assert.equal(modRestoreConfirmed(mixed, true, { publishedTargets: 1, restoredFiles: 1 }), false)
  assert.equal(modRestoreConfirmed(mixed, true, { publishedTargets: 1, restoredFiles: 2 }), true)
  const filesOnly = { ...mixed, worlds: [{ changed: false }] }
  assert.equal(modRestoreConfirmed(filesOnly, true, { restoredFiles: 2 }), true)
  assert.equal(modRestoreConfirmed(filesOnly, false, {}), false)
})

test('mod change labels distinguish disable from remove, and all new labels format in both supported locales', () => {
  const { global } = createI18n({ legacy: false, locale: 'zh-CN', messages: modMessages })
  const label = change => global.t(modChangeLabelKey(change))
  assert.equal(label({ operation: 'enabled_changed', enabled: false }), '停用')
  assert.equal(label({ operation: 'removed' }), '移除')
  assert.equal(label({ operation: 'added', enabled: false }), '新增并停用')
  for (const [locale, { mods }] of Object.entries(modMessages)) {
    global.locale.value = locale
    const visit = (prefix, node) => {
      for (const [key, value] of Object.entries(node)) {
        const path = prefix + '.' + key
        if (typeof value === 'object') visit(path, value)
        else {
          const args = Object.fromEntries([...value.matchAll(/\{(\w+)\}/g)].map(([, arg]) => [arg, 'example']))
          assert.notEqual(global.t(path, args), path)
        }
      }
    }
    visit('mods', { history: mods.history, files: mods.files })
  }
})

test('local upload validates a bounded ZIP and an unambiguous directory without a local-machine fallback', () => {
  for (const invalid of ['', '.', '..', 'a/b', 'a\\b', 'x:y', '.test', ' test', 'test ', 'a\n', 'a\x00b',
    'workshop-123', 'WORKSHOP-any', 'modsettings.lua', 'Dedicated_Server_Mods_Setup.lua', '模'.repeat(86)]) {
    assert.equal(validLocalModName(invalid), false, invalid)
  }
  for (const valid of ['demo_2', '123', '测试 模组', '模'.repeat(85)]) assert.equal(validLocalModName(valid), true)
  assert.equal(modArchiveError({ name: 'mod.ZIP', size: MOD_ZIP_LIMIT }), '')
  assert.equal(modArchiveError({ name: 'mod.zip', size: MOD_ZIP_LIMIT + 1 }), 'mods.files.tooLarge')
  assert.equal(modArchiveError({ name: 'mod.zip', size: 0 }), 'mods.files.invalidZip')
  assert.equal(modArchiveError({ name: 'mod.zip.lua', size: 1 }), 'mods.files.invalidZip')
  const machine = { online: true, targetId: 'agent:one', installationId: 'server' }
  assert.equal(modVersionTarget({ ...machine, online: false }, 'local:123'), null)
  assert.equal(modVersionTarget({ ...machine, installationId: '' }, 'local:123'), null)
  assert.equal(modVersionTarget(machine, 'local:../bad'), null)
  assert.deepEqual(modVersionTarget(machine, 'local:123'), { targetId: 'agent:one', installationId: 'server', modId: 'local:123' })
  assert.deepEqual(modVersionTarget(machine, '123'), { targetId: 'agent:one', installationId: 'server', modId: '123' })
})

test('generated routes keep local ZIP bytes on the chosen installation and apply room previews through the control plane', async () => {
  const source = await readFile(new URL('../src/api/v2.js', import.meta.url), 'utf8')
  const manifest = JSON.parse(await readFile(new URL('../src/api/openapiOperations.json', import.meta.url), 'utf8'))
  const managementAPI = createOpenAPIClient({ request: input => input }, manifest)
  const nodes = babelParse(source, { sourceType: 'module' }).program.body
  function adapter(name) {
    const node = nodes.find(value => value.declaration?.declarations?.[0]?.id.name === name).declaration.declarations[0].init
    return runInNewContext('(' + source.slice(node.start, node.end) + ')', { managementAPI })
  }
  const history = adapter('modHistoryV2API')
  const files = adapter('modFilesV2API')
  assert.equal(history.list('r').url, '/rooms/r/mod-history')
  assert.equal(history.save('r', 'draft').data.name, 'draft')
  assert.equal(history.remove('e').method, 'DELETE')
  assert.equal(history.remove('e').url, '/mod-presets/e')
  assert.equal(history.preview('r', 'e', mapping).data.worldMapping, mapping)
  const body = modRestoreRequest(mapping, preview)
  const write = history.apply('r', 'e', body)
  assert.equal(write.url, '/rooms/r/mod-history/e/actions/apply')
  assert.equal(write.runtimeTarget, false)
  assert.equal(write.timeout, 65_000)
  assert.equal(history.apply('r', 'e', { ...body, filePlanRevision: 'reviewed' }).timeout, 300_000)
  assert.equal(write.data, body)
  const path = { targetId: 'agent:test', installationId: 'game', modId: 'local:demo' }
  const base = '/runtime-targets/agent%3Atest/installations/game/mods/local%3Ademo'
  assert.equal(files.versions(path).url, base + '/versions')
  assert.equal(files.restore(path, 'rev', 'old').url, base + '/actions/restore-version')
  assert.equal(files.restore(path, 'rev', 'old').data.expectedRevision, 'rev')
  assert.equal(files.restore(path, 'rev', 'old').data.revision, 'old')
  const upload = files.upload(path, 'missing', new Blob(['mock']))
  assert.equal(upload.url, base + '/actions/upload')
  assert.equal(upload.runtimeTarget, false)
  assert.ok(upload.data instanceof FormData)
  assert.equal(upload.data.get('expectedRevision'), 'missing')
  assert.equal(await upload.data.get('file').text(), 'mock')
})
