import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createRenderer, createSSRApp, h, ssrContextKey } from 'vue'
import { createI18n } from 'vue-i18n'
import { renderToString } from '@vue/server-renderer'
import { luaJITDefaultRelease, luaJITInstallationKey, luaJITJobTerminal, luaJITJobError, luaJITReleaseChannel } from '../src/lib/luajitInstaller.mjs'
import { luajitInstallerMessages } from '../src/i18n/luajitInstallerMessages.js'

test('LuaJIT installations retain both machine and installation identity', () => {
  assert.notEqual(luaJITInstallationKey({ targetId: 'local', installationId: 'second' }), luaJITInstallationKey({ targetId: 'agent:node', installationId: 'second' }))
  assert.notEqual(luaJITInstallationKey({ targetId: 'agent:a/b', installationId: 'c' }), luaJITInstallationKey({ targetId: 'agent:a', installationId: 'b/c' }))
})
test('LuaJIT progress stops on failure and preserves the failing target message', () => {
  const job = { status: 'failed', targets: [{ error: { message: 'Worlds are still running' } }] }
  assert.equal(luaJITJobTerminal(job), true)
  assert.equal(luaJITJobError(job), 'Worlds are still running')
  assert.equal(luaJITJobTerminal({ status: 'running' }), false)
  assert.equal(luaJITJobError({ status: 'succeeded' }), '')
  assert.notEqual(luaJITJobError({ status: 'canceled' }), '')
})
test('LuaJIT installer provides matching Chinese and English messages', () => {
  assert.deepEqual(Object.keys(luajitInstallerMessages['zh-CN'].luajitInstaller).sort(), Object.keys(luajitInstallerMessages['en-US'].luajitInstaller).sort())
})

const stable = { id: 'a'.repeat(64), version: '3.4.3', channel: 'compatibility' }
const preview = { id: 'b'.repeat(64), version: '3.7.0', channel: 'preview' }
const upstream = { id: 'c'.repeat(64), version: '3.7.0', channel: 'upstream' }
const local = { targetId: 'local', installationId: 'default', online: true, canInstall: true, performance: { status: 'not_installed' }, releases: [upstream, preview, stable] }
const settle = () => new Promise(resolve => setImmediate(resolve))
let server, Installer, api
before(async () => {
  server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom' })
  Installer = (await server.ssrLoadModule('/src/components/LuaJITInstaller.vue')).default
  api = await server.ssrLoadModule('/src/api/v2.js')
})
after(async () => { await server?.close() })

test('only stable compatibility packages are defaults, independent of upstream order and version ties', () => {
  assert.equal(luaJITDefaultRelease(local.releases, { status: 'not_installed' }), stable)
  assert.equal(luaJITDefaultRelease([preview, stable], { packageVersion: '3.4.2' }), stable)
  assert.equal(luaJITDefaultRelease([stable], { packageVersion: '3.4.3' }), stable)
  for (const packageVersion of ['3.7.0', 'v3.7.0', '3.10.0', 'unknown']) assert.equal(luaJITDefaultRelease(local.releases, { packageVersion }), null)
  assert.equal(luaJITDefaultRelease(local.releases, { canEnable: true }), null)
  assert.equal(luaJITDefaultRelease(local.releases), null)
  assert.equal(luaJITDefaultRelease(local.releases, { status: 'detected_unverified' }), null)
  assert.equal(luaJITDefaultRelease([preview, upstream]), null)
  assert.equal(luaJITDefaultRelease([preview], { packageVersion: '3.7.0' }), null)
  assert.equal(luaJITReleaseChannel(preview), 'preview')
  assert.equal(luaJITReleaseChannel(upstream), 'upstream')
  assert.equal(luaJITReleaseChannel({ version: '3.7.0' }), 'imported')
  assert.equal(luaJITReleaseChannel({ ...stable, channel: 'future' }), 'imported')
})

function mount(t, catalog) {
  const renderer = createRenderer({
    createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
    insert() {}, remove() {}, patchProp() {}, setElementText() {}, setText() {}, parentNode: () => null, nextSibling: () => null
  })
  let state
  const wrapped = { ...Installer, setup: (props, context) => (state = Installer.setup(props, context)), render: () => null }
  const app = renderer.createApp({ render: () => h(wrapped) })
  app.provide(ssrContextKey, { modules: new Set() })
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: luajitInstallerMessages }))
  t.mock.method(api.luaJITV2API, 'catalog', catalog)
  t.mock.method(api.jobsV2API, 'controlPlaneGet', async id => ({ id, status: 'succeeded' }))
  globalThis.window = new EventTarget()
  t.after(() => { app.unmount(); delete globalThis.window })
  app.mount({})
  return state
}

test('preview install and manual return to stable submit the chosen package only once, with the existing API shape', async t => {
  let version = stable.version
  const state = mount(t, async () => ({ installations: [{ ...local, performance: { packageVersion: version, canEnable: true } }] }))
  const install = t.mock.method(api.luaJITV2API, 'install', async input => {
    version = local.releases.find(item => item.id === input.releaseId).version
    return { id: 'job', status: 'queued' }
  })
  await settle()
  assert.equal(state.releaseID.value, stable.id)
  state.releaseID.value = preview.id
  assert.match(state.actionLabel.value, /安装预览版 3.7.0/)
  state.install()
  state.install()
  await settle()
  assert.deepEqual(install.mock.calls[0].arguments[0], { targetId: 'local', installationId: 'default', releaseId: preview.id, source: 'runtime' })
  assert.equal(state.installedVersion.value, preview.version)
  assert.equal(state.releaseID.value, '')
  await state.refresh()
  state.install()
  assert.equal(install.mock.callCount(), 1)
  state.releaseID.value = stable.id
  assert.equal(state.downgrade.value, true)
  assert.equal(state.actionLabel.value, '切回稳定版 3.4.3')
  state.install()
  await settle()
  assert.equal(install.mock.callCount(), 2)
  assert.equal(install.mock.calls[1].arguments[0].releaseId, stable.id)
  assert.equal(state.installedVersion.value, stable.version)
})

test('changing machines or losing a package clears the previous choice, including older Agent catalogs', async t => {
  const remote = { ...local, targetId: 'agent:worker', releases: [] }
  let releases = local.releases
  const state = mount(t, async () => ({ installations: [{ ...local, releases }, remote] }))
  const inspect = t.mock.method(api.luaJITV2API, 'status', async () => ({ ...remote, releases: [stable] }))
  const install = t.mock.method(api.luaJITV2API, 'install', async () => ({ id: 'old', status: 'queued' }))
  await settle()
  state.releaseID.value = preview.id
  releases = [stable]
  await state.refresh()
  state.install()
  assert.equal(install.mock.callCount(), 0)
  releases = local.releases
  await state.refresh()
  state.releaseID.value = preview.id
  state.installationKey.value = luaJITInstallationKey(remote)
  state.selectInstallation()
  await settle()
  assert.equal(state.releaseID.value, stable.id)
  assert.deepEqual(inspect.mock.calls[0].arguments, [remote.targetId, remote.installationId, false])
  state.releaseID.value = preview.id
  state.install()
  assert.equal(install.mock.callCount(), 0)
  state.releaseID.value = stable.id
  state.install()
  await settle()
  assert.equal(install.mock.calls[0].arguments[0].targetId, remote.targetId)
  assert.equal(install.mock.calls[0].arguments[0].releaseId, stable.id)
})

test('a failed live inspection does not use stale Agent status to preselect a downgrade', async t => {
  const remote = { ...local, targetId: 'agent:worker', supportsPluginManifests: true, releases: null }
  const state = mount(t, async () => ({ installations: [remote], transfers: [stable, preview] }))
  t.mock.method(api.luaJITV2API, 'status', async () => { throw new Error('offline') })
  const install = t.mock.method(api.luaJITV2API, 'install', async () => ({}))
  await settle()
  assert.equal(state.error.value, 'offline')
  state.packageSource.value = 'controller'
  assert.equal(state.releaseID.value, '')
  state.install()
  assert.equal(install.mock.callCount(), 0)
})

test('checking updates and refreshing a healthy Agent preserve the open version picker and explicit package', async t => {
  const summary = { ...local, targetId: 'agent:worker', supportsPluginManifests: true, releases: null }
  let current = { ...summary, performance: { packageVersion: stable.version, canEnable: true }, releases: [stable, preview] }
  const state = mount(t, async () => ({ installations: [summary] }))
  const status = t.mock.method(api.luaJITV2API, 'status', async () => current)
  const install = t.mock.method(api.luaJITV2API, 'install', async () => ({}))
  await settle()
  state.installOptionsOpen.value = true
  state.releaseID.value = preview.id
  current = { ...current, releases: [upstream, preview, stable] }
  const check = state.inspectSelected(undefined, true)
  assert.equal(state.busy.value, true)
  state.install()
  await check
  await settle()
  assert.deepEqual(status.mock.calls.at(-1).arguments, [summary.targetId, summary.installationId, true])
  assert.equal(state.installOptionsOpen.value, true)
  assert.equal(state.releaseID.value, preview.id)
  assert.deepEqual(state.releases.value.map(r => r.id), [upstream.id, preview.id, stable.id])
  await state.refresh()
  await settle()
  assert.equal(state.installOptionsOpen.value, true)
  assert.equal(state.releaseID.value, preview.id)
  assert.equal(install.mock.callCount(), 0)
  current = { ...current, releases: [stable] }
  await state.refresh()
  assert.equal(state.releaseID.value, '')
})

test('a failed recheck invalidates the previous Agent result and controller transfer selection', async t => {
  const remote = { ...local, targetId: 'agent:worker', supportsPluginManifests: true, performance: { packageVersion: stable.version, canEnable: true } }
  const state = mount(t, async () => ({ installations: [remote], transfers: [stable, preview] }))
  let fail = false
  t.mock.method(api.luaJITV2API, 'status', async () => {
    if (fail) throw new Error('offline')
    return remote
  })
  const install = t.mock.method(api.luaJITV2API, 'install', async () => ({}))
  await settle()
  state.packageSource.value = 'controller'
  assert.equal(state.releaseID.value, stable.id)
  state.releaseID.value = preview.id
  fail = true
  await state.inspectSelected(undefined, true)
  assert.equal(state.error.value, 'offline')
  assert.equal(state.installedVersion.value, '')
  assert.equal(state.releaseID.value, '')
  state.packageSource.value = 'runtime'
  assert.equal(state.releaseID.value, '')
  state.packageSource.value = 'controller'
  assert.equal(state.releaseID.value, '')
  state.install()
  assert.equal(install.mock.callCount(), 0)
})

test('old Agents keep stable transfers but cannot receive a manifest package from another target', async t => {
  let remote = { ...local, targetId: 'agent:legacy', supportsPluginManifests: false }
  const imported = { id: 'd'.repeat(64), version: '3.6.0' }
  const state = mount(t, async () => ({ installations: [local, remote], transfers: [stable, preview, imported] }))
  t.mock.method(api.luaJITV2API, 'status', async () => remote)
  const install = t.mock.method(api.luaJITV2API, 'install', async () => ({ id: 'install', status: 'queued' }))
  await settle()
  state.installationKey.value = luaJITInstallationKey(remote)
  state.selectInstallation()
  await settle()
  assert.deepEqual(state.releases.value.map(item => item.id), [stable.id])
  state.packageSource.value = 'controller'
  assert.deepEqual(state.releases.value.map(item => item.id), [stable.id])
  state.releaseID.value = preview.id
  state.install()
  assert.equal(install.mock.callCount(), 0)
  remote = { ...remote, supportsPluginManifests: true }
  await state.refresh()
  assert.equal(state.legacyAgent.value, false)
  assert.equal(state.releaseID.value, '')
  state.releaseID.value = preview.id
  state.install()
  await settle()
  assert.equal(install.mock.calls[0].arguments[0].releaseId, preview.id)
})

test('preview downloads and uploads require a deliberate choice after switching package source', async t => {
  const state = mount(t, async () => ({ installations: [local], transfers: [stable, preview] }))
  t.mock.method(api.luaJITV2API, 'upload', async () => preview)
  t.mock.method(api.luaJITV2API, 'download', async () => ({ id: 'download', status: 'queued' }))
  const install = t.mock.method(api.luaJITV2API, 'install', async () => ({ id: 'install', status: 'queued' }))
  await settle()
  state.packageFile.value = { name: 'test.zip' }
  await state.upload()
  assert.equal(state.packageSource.value, 'controller')
  assert.equal(state.releaseID.value, '')
  state.install()
  assert.equal(install.mock.callCount(), 0)
  state.releaseID.value = preview.id
  state.install()
  await settle()
  assert.equal(install.mock.calls[0].arguments[0].source, 'controller')
  state.sourceURL.value = 'https://example.org/package.zip'
  state.sourceSHA.value = preview.id
  state.download()
  await settle()
  assert.equal(state.packageSource.value, 'runtime')
  assert.equal(state.releaseID.value, '')
  state.install()
  assert.equal(install.mock.callCount(), 1)
})

test('rendered installer explains preview and downgrade choices in both languages', async () => {
  for (const locale of ['zh-CN', 'en-US']) {
    for (const release of [preview, stable]) {
      const component = { ...Installer, setup(props, context) {
        const state = Installer.setup(props, context)
        state.installations.value = [{ ...local, performance: { packageVersion: preview.version, canEnable: true } }]
        state.installationKey.value = luaJITInstallationKey(local)
        state.releaseID.value = release.id
        state.installOptionsOpen.value = true
        return state
      } }
      const app = createSSRApp({ render: () => h(component) })
      app.use(createI18n({ legacy: false, locale, messages: luajitInstallerMessages }))
      const html = await renderToString(app)
      assert.doesNotMatch(html, /luajitInstaller\./)
      if (release === preview) {
        assert.match(html, locale === 'zh-CN' ? /安装预览版 3.7.0/ : /Install preview 3.7.0/)
        assert.match(html, locale === 'zh-CN' ? /建议先备份存档/ : /Back up your saves first/)
      } else {
        assert.match(html, locale === 'zh-CN' ? /切回稳定版 3.4.3/ : /Switch back to stable 3.4.3/)
        assert.match(html, locale === 'zh-CN' ? /较早的版本/ : /older version/)
      }
    }
  }
})
