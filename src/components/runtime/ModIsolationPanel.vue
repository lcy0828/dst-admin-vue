<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, FlaskConical, RefreshCw } from '@lucide/vue'
import {
  backupSetsV2API, backupVaultV2API, configurationV2API, jobsV2API, modDiagnosticsV2API,
  modsV2API, roomsV2API, runtimeV2API, saveImportsV2API
} from '@/api/v2'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { formatSystemDateTime } from '@/lib/dateTime.mjs'
import {
  findTestRoom, isolationGroups, matchesTestPreview, newTestPlan, recordIsolation, startIsolation,
  testBackups, testChanges, testRoomStatus, waitTestJob
} from '@/lib/modIsolation.mjs'
import ModCompatibilityReport from './ModCompatibilityReport.vue'

const props = defineProps({
  roomId: { type: String, required: true }, worldId: { type: String, required: true },
  report: { type: Object, default: null }
})
const { t, locale } = useI18n()
const label = (key, values) => t('modDiagnostics.test.' + key, values || {})
const source = { roomId: props.roomId, worldId: props.worldId }
const backups = ref(null), selected = ref(''), copy = ref(null), status = ref(null), evidence = ref(null)
const busy = ref(''), error = ref(''), trial = ref(null), mods = ref([]), current = ref([]), attempted = ref(false)
const modNames = computed(() => new Map(mods.value.map(m => [m.id, m.name || m.id])))
const names = ids => ids.map(id => modNames.value.get(id) || id).join('、') || label('none')
const changes = computed(() => testChanges(mods.value.map(m => m.id), current.value, trial.value?.enabled || []))
const needsWrite = computed(() => Object.keys(changes.value).length > 0)
const groupsReady = computed(() => trial.value && !trial.value.outcome)
let mounted = true, revisions = null
const active = () => mounted && props.roomId === source.roomId && props.worldId === source.worldId
onBeforeUnmount(() => { mounted = false })

function ensure(condition, message = 'unknown') {
  if (!condition || !active()) throw new Error(label(message))
}
async function task(kind, action) {
  if (busy.value || !active()) return
  busy.value = kind
  error.value = ''
  try { await action() } catch (cause) {
    if (active()) error.value = cause?.status === 0 ? label('unknown') : (cause.message || label('unknown'))
  } finally { busy.value = '' }
}
async function wait(job, kind, target) {
  const result = await waitTestJob(job, { kind, target, active, read: jobsV2API.controlPlaneGet })
  ensure(result)
  if (result.status !== 'succeeded') throw new Error(label('failed'))
}

function loadBackups() {
  return task('loading', async () => {
    const result = await backupSetsV2API.list(source.roomId)
    backups.value = testBackups(result.items, source)
    selected.value = backups.value[0]?.id || ''
  })
}

function createCopy() {
  const backup = backups.value?.find(item => item.id === selected.value)
  if (!backup || copy.value) return
  return task('creating', async () => {
    const receipt = await backupVaultV2API.importSet(backup.id)
    const id = receipt?.import?.id
    ensure(id && receipt.import.newRoomOnly === true)
    await wait(receipt.job, 'save-import.analyze', id)
    const session = await saveImportsV2API.get(id)
    const plan = newTestPlan(session, label('name'))
    ensure(plan && session.id === id, 'invalidBackup')
    await wait(await saveImportsV2API.apply(id, plan), 'save-import.apply', id)
    const rooms = await roomsV2API.controlPlaneList({ all: true })
    const target = findTestRoom(rooms.items, source, plan)
    ensure(target, 'missingCopy')
    copy.value = target
    await observe()
  })
}

// Check identity and placement before each control action. Never look up a
// fallback room by display name, the selected machine or the first list item.
async function inspect({ stop = false } = {}) {
  const target = copy.value
  ensure(target && target.roomId !== source.roomId, 'missingCopy')
  const [overview, config] = await Promise.all([
    runtimeV2API.overview(target.roomId), configurationV2API.room(target.roomId)
  ])
  status.value = testRoomStatus(source, target, overview, config)
  ensure(status.value, 'missingCopy')
  if (stop) return
  const file = await modsV2API.configurationFile(target.roomId, target.worldId)
  ensure(file.roomId === target.roomId && file.worldId === target.worldId && file.revision && file.topologyRevision &&
    file.worldRevisions?.[target.worldId] === file.revision &&
    Object.keys(file.worldRevisions).length === status.value.worldIds.length &&
    status.value.worldIds.every(id => file.worldRevisions[id]), 'changed')
  if (revisions) {
    ensure(config.revision === revisions.room && file.topologyRevision === revisions.topology &&
      Object.keys(file.worldRevisions || {}).length === Object.keys(revisions.worlds).length &&
      Object.entries(revisions.worlds).every(([id, revision]) => file.worldRevisions[id] === revision), 'changed')
  }
  return file
}

async function observe() {
  const target = copy.value
  const file = await inspect()
  const report = await modDiagnosticsV2API.analyze(target.roomId, target.worldId)
  const observed = report.observation
  ensure(observed?.roomId === target.roomId && observed.worldId === target.worldId &&
    observed.targetId === 'local' && observed.configurationRevision === file.revision &&
    !report.limitations?.some(item => ['MOD_FACTS_UNAVAILABLE', 'MOD_LIMIT_REACHED', 'PLACEMENT_CHANGED'].includes(item)), 'changed')
  evidence.value = report
  ensure(Array.isArray(observed.mods) && observed.mods.every(item => item.fileStatus === 'present'), 'filesMissing')
  if (trial.value) {
    const enabled = new Map(observed.mods.map(item => [item.id, item]))
    ensure(current.value.length === enabled.size && current.value.every(id => {
      const initial = mods.value.find(mod => mod.id === id)
      const seen = enabled.get(id)
      return seen && seen.version === initial.version && seen.manifest === initial.manifest
    }), 'changed')
    return
  }
  ensure(observed.mods.length, 'noMods')
  const groups = isolationGroups(observed.mods, props.report?.findings)
  revisions = { room: status.value.revision, topology: file.topologyRevision, worlds: { ...file.worldRevisions } }
  mods.value = observed.mods
  trial.value = startIsolation(groups)
  current.value = trial.value.enabled
}

function applyGroup() {
  if (!groupsReady.value || !needsWrite.value) return
  return task('saving', async () => {
    const file = await inspect()
    ensure(status.value.stopped, 'stopFirst')
    const { roomId, worldId } = copy.value
    const scope = { worldIds: [worldId], expectedRevision: file.revision, expectedTopologyRevision: file.topologyRevision }
    const preview = await modsV2API.previewConfigurationFile(roomId, worldId, {
      ...scope, content: file.content, enabledOverrides: changes.value
    })
    ensure(matchesTestPreview(preview, file, changes.value), 'changed')
    const result = await modsV2API.applyConfigurationFile(roomId, worldId, {
      ...scope, content: preview.normalizedContent, downloadMissing: false
    })
    ensure(result?.revisions?.[worldId] === preview.nextRevision && result.publishedTargets === 1)
    revisions.worlds[worldId] = preview.nextRevision
    current.value = trial.value.enabled
    evidence.value = null
    attempted.value = false
  })
}

function control(action) {
  const starting = action === 'start'
  if (!starting && action !== 'stop') return
  if (starting && (!groupsReady.value || needsWrite.value)) return
  return task(action, async () => {
    await inspect({ stop: !starting })
    ensure(starting ? status.value.stopped : status.value.running, 'checkState')
    const { roomId } = copy.value
    const worldIds = status.value.worldIds
    status.value = null
    if (starting) {
      attempted.value = false
      evidence.value = null
    }
    const job = await roomsV2API.action(roomId, action, worldIds)
    const result = await waitTestJob(job, { kind: 'room.' + action, target: roomId, active, read: jobsV2API.controlPlaneGet })
    ensure(result)
    await observe()
    if (starting) {
      const freshFailure = result.status === 'failed' && evidence.value.logCorrelation === 'matched' &&
        Date.parse(evidence.value.logStartedAt) >= Date.parse(result.createdAt) - 1000
      attempted.value = result.status === 'succeeded' || freshFailure
    }
    if (result.status !== 'succeeded') throw new Error(label('failed'))
  })
}

function record(reproduced) {
  if (!groupsReady.value || busy.value || needsWrite.value || !attempted.value || !status.value?.stopped) return
  return task('reading', async () => {
    await observe()
    ensure(status.value.stopped, 'stopFirst')
    trial.value = recordIsolation(trial.value, reproduced)
    attempted.value = false
  })
}
</script>

<template>
  <Collapsible class="min-w-0 rounded-lg border p-3" @update:open="open => open && !backups && loadBackups()">
    <CollapsibleTrigger as-child>
      <Button type="button" variant="ghost" size="sm" class="group w-full justify-between gap-2 px-0 hover:bg-transparent">
        <span class="inline-flex items-center gap-2"><FlaskConical class="size-4" />{{ label('title') }}</span>
        <ChevronDown class="size-4 shrink-0 group-data-[state=open]:rotate-180" />
      </Button>
    </CollapsibleTrigger>
    <CollapsibleContent class="flex min-w-0 flex-col gap-3 pt-2 text-sm">
      <template v-if="!copy">
        <p class="text-muted-foreground">{{ label('intro') }}</p>
        <div v-if="backups?.length" class="flex min-w-0 flex-col gap-2 sm:flex-row">
          <Select v-model="selected" :disabled="Boolean(busy)">
            <SelectTrigger class="min-w-0 flex-1" :aria-label="label('backup')"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem v-for="item in backups" :key="item.id" :value="item.id">
                {{ formatSystemDateTime(item.createdAt, { locale }) }} · {{ item.name }}
              </SelectItem>
            </SelectContent>
          </Select>
          <Button size="sm" :disabled="Boolean(busy) || !selected" @click="createCopy">{{ label('create') }}</Button>
        </div>
        <p v-else-if="backups" class="text-muted-foreground">{{ label('noBackup') }}</p>
        <div class="flex flex-wrap gap-2">
          <Button v-if="!backups?.length" variant="outline" size="sm" :disabled="Boolean(busy)" @click="loadBackups">{{ label('reload') }}</Button>
          <Button variant="link" size="sm" as-child><RouterLink :to="{ path: '/backups', query: { roomId } }">{{ label('backups') }}</RouterLink></Button>
        </div>
      </template>
      <template v-else>
        <p class="font-medium">{{ copy.name }} · {{ evidence?.observation?.worldName || report?.observation?.worldName || worldId }}</p>
        <p class="text-xs text-muted-foreground">{{ label('safety') }}</p>
        <template v-if="groupsReady">
          <p class="font-medium">{{ label('round', { count: trial.rounds.length + 1 }) }} · {{ label('phase.' + trial.phase) }}</p>
          <p class="max-h-32 overflow-y-auto break-all text-muted-foreground">{{ label('enabled', { names: names(trial.enabled) }) }}</p>
          <p v-if="needsWrite" class="max-h-32 overflow-y-auto break-all text-muted-foreground">{{ label('disabled', { names: names(mods.map(item => item.id).filter(id => !trial.enabled.includes(id))) }) }}</p>
        </template>
        <Alert v-else-if="trial?.outcome">
          <AlertDescription class="break-all">{{ label('outcome.' + trial.outcome, { names: names(trial.candidates.flat()) }) }}</AlertDescription>
        </Alert>
        <div class="flex flex-wrap items-center gap-2">
          <Button v-if="groupsReady && status?.stopped && needsWrite" size="sm" :disabled="Boolean(busy)" @click="applyGroup">{{ label('apply') }}</Button>
          <Button v-if="groupsReady && status?.stopped && !needsWrite" size="sm" :disabled="Boolean(busy)" @click="control('start')">{{ label('startCopy') }}</Button>
          <Button v-if="status?.running" size="sm" :disabled="Boolean(busy)" @click="control('stop')">{{ label('stopCopy') }}</Button>
          <Button size="sm" variant="outline" :disabled="Boolean(busy)" @click="task('reading', observe)"><RefreshCw data-icon="inline-start" />{{ label('read') }}</Button>
        </div>
        <template v-if="attempted">
          <p class="text-muted-foreground">{{ label(status?.stopped ? 'record' : 'stopFirst') }}</p>
          <div v-if="status?.stopped" class="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" :disabled="Boolean(busy)" @click="record(true)">{{ label('repeated') }}</Button>
            <Button variant="outline" size="sm" :disabled="Boolean(busy)" @click="record(false)">{{ label('absent') }}</Button>
          </div>
        </template>
        <ol v-if="trial?.rounds.length" class="max-h-36 list-decimal overflow-y-auto pl-5 text-xs text-muted-foreground">
          <li v-for="(round, i) in trial.rounds" :key="i" class="break-all">{{ label(round.reproduced ? 'repeated' : 'absent') }} · {{ names(round.enabled) }}</li>
        </ol>
      </template>
      <p v-if="busy" role="status" class="flex items-center gap-2 text-muted-foreground"><Spinner />{{ label(busy) }}</p>
      <Alert v-if="error" variant="destructive"><AlertDescription>{{ error }}</AlertDescription></Alert>
      <Collapsible v-if="evidence" class="min-w-0">
        <CollapsibleTrigger as-child>
          <Button type="button" variant="outline" size="sm">{{ label('logs') }}<ChevronDown data-icon="inline-end" /></Button>
        </CollapsibleTrigger>
        <CollapsibleContent class="pt-3"><ModCompatibilityReport :report="evidence" /></CollapsibleContent>
      </Collapsible>
      <p v-if="copy" class="text-xs text-muted-foreground">{{ label('cleanup') }}</p>
    </CollapsibleContent>
  </Collapsible>
</template>
