<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, Download, RefreshCw, Upload, Zap } from '@lucide/vue'
import { jobsV2API, luaJITV2API } from '@/api/v2'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Spinner } from '@/components/ui/spinner'
import { getManagementScope, managementScopeTargetId, MANAGEMENT_SCOPE_CHANGED_EVENT } from '@/lib/managementScope.mjs'
import { luaJITCanPreselect, luaJITDefaultRelease, luaJITInstallationKey, luaJITJobTerminal, luaJITJobError, luaJITReleaseChannel } from '@/lib/luajitInstaller.mjs'
import { compareVersions } from '@/lib/softwareUpdate.mjs'

const { t } = useI18n()
const installations = ref([])
const transfers = ref([])
const packageSource = ref('runtime')
const inspecting = ref(false)
const installationKey = ref('')
const manualReleaseID = ref(null)
const sourceURL = ref('')
const sourceSHA = ref('')
const packageFile = ref(null)
const activeJob = ref(null)
const loading = ref(false)
const submitting = ref(false)
const error = ref('')
const installOptionsOpen = ref(false)
const scope = ref(getManagementScope())
let generation = 0
let timer = 0
let inspection = 0
let pendingReleaseID = ''
let alive = true
const target = computed(() => installations.value.find(item => luaJITInstallationKey(item) === installationKey.value))
// A remote catalog row is only a summary. Keep the last successful inspection
// for this installation while the controls are busy refreshing the same node.
const inspectedTarget = ref(null)
const runtimeStatus = computed(() => target.value?.targetId === 'local' ? target.value : inspectedTarget.value)
const performance = computed(() => runtimeStatus.value?.performance)
const legacyAgent = computed(() => target.value && target.value.targetId !== 'local' && target.value.supportsPluginManifests !== true)
const releases = computed(() => {
  const available = packageSource.value === 'controller' ? transfers.value : (runtimeStatus.value?.releases || [])
  // The controller's transfer list is shared by all installations. Filter it
  // again when the selected Agent changes, including pre-capability responses.
  if (legacyAgent.value) return available.filter(item => compareVersions(item.version, '3.6.0') === -1)
  return available
})
const running = computed(() => Boolean(activeJob.value && !luaJITJobTerminal(activeJob.value)))
const busy = computed(() => submitting.value || loading.value || inspecting.value || running.value)
const installedVersion = computed(() => performance.value?.packageVersion || '')
const selectedRelease = computed(() => manualReleaseID.value === null
  ? luaJITDefaultRelease(releases.value, performance.value)
  : releases.value.find(item => item.id === manualReleaseID.value))
const releaseID = computed({
  get: () => selectedRelease.value?.id || '',
  set: value => { manualReleaseID.value = releases.value.some(item => item.id === value) ? value : '' }
})
const downgrade = computed(() => compareVersions(selectedRelease.value?.version, installedVersion.value) === -1)
const actionLabel = computed(() => {
  const release = selectedRelease.value
  if (release?.channel === 'preview') return t('luajitInstaller.installPreview', { version: release.version })
  if (release?.channel === 'compatibility' && downgrade.value) return t('luajitInstaller.switchStable', { version: release.version })
  if (packageSource.value === 'controller') return t('luajitInstaller.transferInstall')
  return t(installedVersion.value ? 'luajitInstaller.reinstall' : 'luajitInstaller.install')
})
watch(installationKey, () => { inspectedTarget.value = null }, { flush: 'sync' })
watch([installationKey, packageSource, installedVersion], () => { manualReleaseID.value = null }, { flush: 'sync' })
watch(releases, values => {
  if (manualReleaseID.value && !values.some(item => item.id === manualReleaseID.value)) manualReleaseID.value = ''
}, { flush: 'sync' })
const ready = computed(() => performance.value?.canEnable === true)
watch([installationKey, ready], () => { installOptionsOpen.value = Boolean(target.value && !ready.value) })
const storageKey = () => `dstLuaJITJob:${managementScopeTargetId(scope.value) || 'all'}`

function persistJob(id = '') {
  try { if (id) sessionStorage.setItem(storageKey(), id); else sessionStorage.removeItem(storageKey()) } catch { /* optional */ }
}
async function load() {
  const current = generation
  loading.value = true
  error.value = ''
  try {
    const data = await luaJITV2API.catalog(managementScopeTargetId(scope.value))
    if (!alive || current !== generation) return
    installations.value = data.installations || []
    transfers.value = data.transfers || []
    if (!transfers.value.length) packageSource.value = 'runtime'
    if (!target.value) installationKey.value = installations.value.length ? luaJITInstallationKey(installations.value[0]) : ''
    if (target.value?.targetId !== 'local') await inspectSelected(current)
  } catch (e) {
    if (alive && current === generation) {
      inspectedTarget.value = null
      manualReleaseID.value = ''
      error.value = e.message
    }
  } finally { if (alive && current === generation) loading.value = false }
}
async function inspectSelected(current = generation, refreshUpstream = false) {
  const selected = target.value
  if (!selected?.online) {
    inspectedTarget.value = null
    return
  }
  const selectedKey = luaJITInstallationKey(selected)
  const check = ++inspection
  inspecting.value = true
  try {
    const value = await luaJITV2API.status(selected.targetId, selected.installationId, refreshUpstream)
    if (!alive || current !== generation || selectedKey !== installationKey.value || check !== inspection) return
    if (luaJITInstallationKey(value) !== selectedKey) throw new Error(t('luajitInstaller.unknown'))
    installations.value = installations.value.map(item => luaJITInstallationKey(item) === selectedKey ? value : item)
    inspectedTarget.value = value
  } catch (e) {
    if (alive && current === generation && selectedKey === installationKey.value && check === inspection) {
      inspectedTarget.value = null
      manualReleaseID.value = ''
      error.value = e.message
    }
  } finally { if (alive && current === generation && check === inspection) inspecting.value = false }
}
function selectInstallation() {
  packageSource.value = 'runtime'
  error.value = ''
  inspectSelected()
}
function chooseImportedPackage(id) {
  const release = releases.value.find(item => item.id === id)
  releaseID.value = luaJITCanPreselect(release, performance.value) ? id : ''
}
async function poll(id, current = generation) {
  clearTimeout(timer)
  try {
    const job = await jobsV2API.controlPlaneGet(id)
    if (!alive || current !== generation) return
    activeJob.value = job
    if (luaJITJobTerminal(job)) {
      persistJob()
      await load()
      if (!alive || current !== generation) return
      if (pendingReleaseID && job.status === 'succeeded') chooseImportedPackage(pendingReleaseID)
      pendingReleaseID = ''
      error.value = luaJITJobError(job) || error.value
      return
    }
    timer = window.setTimeout(() => poll(id, current), 1500)
  } catch (e) {
    if (alive && current === generation) error.value = t('luajitInstaller.trackingFailed', { message: e.message })
  }
}
async function submit(action) {
  if (busy.value) return
  const current = generation
  submitting.value = true
  error.value = ''
  try {
    const job = await action()
    if (!alive || current !== generation) return
    activeJob.value = job
    persistJob(job.id)
    poll(job.id, current)
  } catch (e) {
    if (alive && current === generation) {
      pendingReleaseID = ''
      error.value = e.message
    }
  } finally { if (alive && current === generation) submitting.value = false }
}
function install() {
  if (!target.value?.canInstall || !releaseID.value || busy.value) return
  const { targetId, installationId } = target.value
  submit(() => luaJITV2API.install({ targetId, installationId, releaseId: releaseID.value, source: packageSource.value }))
}
function download() {
  if (!target.value?.canInstall || busy.value) return
  const { targetId, installationId } = target.value
  packageSource.value = 'runtime'
  pendingReleaseID = sourceSHA.value.trim().toLowerCase()
  submit(() => luaJITV2API.download({ targetId, installationId, url: sourceURL.value.trim(), sha256: pendingReleaseID }))
}
async function upload() {
  if (!packageFile.value || busy.value) return
  const current = generation
  submitting.value = true
  error.value = ''
  try {
    const release = await luaJITV2API.upload(packageFile.value)
    if (!alive || current !== generation) return
    await load()
    if (!alive || current !== generation) return
    packageSource.value = 'controller'
    chooseImportedPackage(release.id)
  } catch (e) { if (alive && current === generation) error.value = e.message }
  finally { if (alive && current === generation) submitting.value = false }
}
async function refresh() {
  await load()
  if (running.value) poll(activeJob.value.id)
}
async function resetScope() {
  generation += 1
  clearTimeout(timer)
  scope.value = getManagementScope()
  installations.value = []
  transfers.value = []
  installationKey.value = ''
  activeJob.value = null
  submitting.value = false
  inspecting.value = false
  packageSource.value = 'runtime'
  pendingReleaseID = ''
  const current = generation
  await load()
  if (!alive || current !== generation) return
  try {
    const id = sessionStorage.getItem(storageKey())
    if (id) { activeJob.value = { id, status: 'pending' }; poll(id, current) }
  } catch { /* optional */ }
}
onMounted(() => { window.addEventListener(MANAGEMENT_SCOPE_CHANGED_EVENT, resetScope); resetScope() })
onBeforeUnmount(() => { alive = false; generation += 1; clearTimeout(timer); window.removeEventListener(MANAGEMENT_SCOPE_CHANGED_EVENT, resetScope) })
</script>

<template>
  <Card id="luajit" size="sm" class="min-w-0 scroll-mt-6">
    <CardHeader>
      <CardTitle class="flex items-center gap-2"><Zap class="size-4 text-muted-foreground" />{{ t('luajitInstaller.title') }}</CardTitle>
      <CardAction><Button variant="ghost" size="icon-sm" :disabled="loading || submitting" :aria-label="t('luajitInstaller.refresh')" :title="t('luajitInstaller.refresh')" @click="refresh"><RefreshCw /></Button></CardAction>
    </CardHeader>
    <CardContent class="flex min-w-0 flex-1 flex-col gap-3 pt-0 group-data-[size=sm]/card:pt-0">
      <p v-if="loading && !installations.length" role="status" class="flex items-center gap-2 text-sm text-muted-foreground"><Spinner />{{ t('luajitInstaller.loading') }}</p>
      <FieldGroup v-if="installations.length > 1"><Field>
        <FieldLabel for="luajit-target">{{ t('luajitInstaller.target') }}</FieldLabel>
        <Select v-model="installationKey" :disabled="busy" @update:model-value="selectInstallation">
          <SelectTrigger id="luajit-target" class="w-full"><SelectValue /></SelectTrigger>
          <SelectContent><SelectGroup><SelectItem v-for="item in installations" :key="luaJITInstallationKey(item)" :value="luaJITInstallationKey(item)">{{ item.targetName }} / {{ item.installationId }}</SelectItem></SelectGroup></SelectContent>
        </Select>
      </Field></FieldGroup>
      <div v-if="target" class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex min-w-0 flex-col gap-1">
          <span class="text-xs text-muted-foreground">{{ t('luajitInstaller.currentVersion') }}</span>
          <strong class="text-2xl font-semibold tabular-nums">{{ installedVersion || '—' }}</strong>
        </div>
        <Badge :variant="!target.online ? 'outline' : ready ? 'success' : installedVersion ? 'destructive' : 'secondary'">{{ !target.online ? t('gameInstallation.offline') : t(ready ? 'luajitInstaller.ready' : installedVersion ? 'luajitInstaller.needsRepair' : performance?.status === 'not_installed' ? 'luajitInstaller.notInstalled' : 'luajitInstaller.unknown') }}</Badge>
      </div>
      <p v-else-if="!loading" class="text-sm text-muted-foreground">{{ t('luajitInstaller.noInstallation') }}</p>
      <div class="flex flex-col gap-1 text-sm text-muted-foreground">
        <span>{{ t('luajitInstaller.description') }}</span>
        <span v-if="ready">{{ t('luajitInstaller.usage') }}</span>
      </div>
      <p v-if="target && !target.canInstall" class="text-sm text-muted-foreground">{{ target.reason }}</p>
      <Collapsible v-model:open="installOptionsOpen" class="mt-auto flex min-w-0 flex-col gap-3 pt-1">
        <div class="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" :disabled="busy || !target?.online" @click="installOptionsOpen = true; error = ''; inspectSelected(generation, true)"><Spinner v-if="inspecting" data-icon="inline-start" /><RefreshCw v-else data-icon="inline-start" />{{ t('luajitInstaller.checkUpstream') }}</Button>
          <CollapsibleTrigger as-child><Button size="sm" variant="outline" class="group">{{ t('luajitInstaller.options') }}<ChevronDown data-icon="inline-end" class="transition-transform group-data-[state=open]:rotate-180" /></Button></CollapsibleTrigger>
        </div>
        <CollapsibleContent class="flex min-w-0 flex-col gap-3 border-t pt-3">
          <FieldGroup class="gap-3">
            <Field v-if="transfers.length">
              <FieldLabel id="luajit-source-label">{{ t('luajitInstaller.source') }}</FieldLabel>
              <ToggleGroup type="single" :model-value="packageSource" variant="outline" :disabled="busy" aria-labelledby="luajit-source-label" @update:model-value="value => { if (value) packageSource = value }">
                <ToggleGroupItem value="runtime">{{ t('luajitInstaller.runtimeSource') }}</ToggleGroupItem>
                <ToggleGroupItem value="controller">{{ t('luajitInstaller.controllerSource') }}</ToggleGroupItem>
              </ToggleGroup>
            </Field>
            <Field v-if="releases.length">
              <FieldLabel for="luajit-release">{{ t('luajitInstaller.version') }}</FieldLabel>
              <Select v-model="releaseID" :disabled="busy">
                <SelectTrigger id="luajit-release" class="w-full"><SelectValue :placeholder="t('luajitInstaller.chooseVersion')" /></SelectTrigger>
                <SelectContent><SelectGroup><SelectItem v-for="item in releases" :key="item.id" :value="item.id">{{ t('luajitInstaller.releaseLabel', { version: item.version }) }} · {{ t(`luajitInstaller.${luaJITReleaseChannel(item)}`) }}</SelectItem></SelectGroup></SelectContent>
              </Select>
              <FieldDescription v-if="installedVersion && !selectedRelease">{{ t('luajitInstaller.keepCurrent') }}</FieldDescription>
              <FieldDescription v-if="selectedRelease?.channel === 'preview'">{{ t('luajitInstaller.previewHint') }}</FieldDescription>
              <FieldDescription v-if="downgrade">{{ t('luajitInstaller.downgrade', { current: installedVersion, selected: selectedRelease.version }) }}</FieldDescription>
            </Field>
            <p v-else-if="!loading && !legacyAgent" class="text-sm text-muted-foreground">{{ t('luajitInstaller.noPackage') }}</p>
            <p v-if="legacyAgent && target?.canInstall" class="text-sm text-muted-foreground">{{ t('luajitInstaller.updateAgent') }}</p>
          </FieldGroup>
          <Button size="sm" class="self-start" :disabled="busy || !target?.canInstall || !releaseID" @click="install"><Spinner v-if="submitting || running" data-icon="inline-start" /><Download v-else data-icon="inline-start" />{{ actionLabel }}</Button>
          <p v-if="target?.canInstall" class="text-xs text-muted-foreground">{{ t('luajitInstaller.stopFirst') }}</p>
          <Collapsible>
            <CollapsibleTrigger as-child><Button variant="ghost" size="sm" class="group w-full justify-between">{{ t('luajitInstaller.importTitle') }}<ChevronDown data-icon="inline-end" class="transition-transform group-data-[state=open]:rotate-180" /></Button></CollapsibleTrigger>
            <CollapsibleContent class="flex min-w-0 flex-col gap-3 pt-3">
              <p class="text-sm text-muted-foreground">{{ t('luajitInstaller.importDescription') }}</p>
              <FieldGroup>
                <Field><FieldLabel for="luajit-url">{{ t('luajitInstaller.url') }}</FieldLabel><Input id="luajit-url" v-model="sourceURL" type="url" placeholder="https://…/luajit.zip" :disabled="busy" /></Field>
                <Field><FieldLabel for="luajit-sha">SHA-256</FieldLabel><Input id="luajit-sha" v-model="sourceSHA" autocomplete="off" :disabled="busy" /></Field>
              </FieldGroup>
              <Button variant="outline" class="self-start" :disabled="busy || !target?.canInstall || !sourceURL.startsWith('https://') || !/^[a-fA-F0-9]{64}$/.test(sourceSHA.trim())" @click="download"><Download data-icon="inline-start" />{{ t('luajitInstaller.download') }}</Button>
              <p class="text-sm text-muted-foreground">{{ t('luajitInstaller.transferDescription') }}</p>
              <FieldGroup><Field><FieldLabel for="luajit-file">{{ t('luajitInstaller.file') }}</FieldLabel><Input id="luajit-file" type="file" accept=".zip,application/zip" :disabled="busy" @change="packageFile = $event.target.files?.[0] || null" /></Field></FieldGroup>
              <Button variant="outline" class="self-start" :disabled="busy || !packageFile" @click="upload"><Upload data-icon="inline-start" />{{ t('luajitInstaller.upload') }}</Button>
            </CollapsibleContent>
          </Collapsible>
        </CollapsibleContent>
      </Collapsible>
      <div v-if="activeJob" role="status" aria-live="polite" class="flex flex-col gap-2">
        <p class="text-sm">{{ luaJITJobTerminal(activeJob) ? t(`luajitInstaller.job.${luaJITJobError(activeJob) ? 'failed' : 'done'}`) : (activeJob.message || t('luajitInstaller.job.running')) }}</p>
        <Progress :model-value="Number(activeJob.progress || 0)" :aria-label="t('luajitInstaller.progress')" />
      </div>
      <Alert v-if="error" variant="destructive"><AlertTitle>{{ t('luajitInstaller.failed') }}</AlertTitle><AlertDescription class="break-words">{{ error }}</AlertDescription></Alert>
    </CardContent>
  </Card>
</template>
