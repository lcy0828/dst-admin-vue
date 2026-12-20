<template>
  <UiDialog :open="true" @update:open="open => { if (!open && !writing) emit('close') }">
    <DialogContent class="grid-cols-1 sm:max-w-2xl [overflow-wrap:anywhere]" :show-close-button="!writing">
      <DialogHeader class="pr-6">
        <DialogTitle>{{ t(selected ? isPreset ? 'mods.history.applyTitle' : 'mods.history.restoreTitle' : 'mods.history.title') }}</DialogTitle>
        <DialogDescription>{{ t('mods.history.scope', { room: roomName || roomId }) }}</DialogDescription>
      </DialogHeader>

      <template v-if="selected">
        <section class="grid gap-2">
          <strong>{{ entryLabel(selected) }} · {{ formatModDate(selected.createdAt, locale) }}</strong>
          <p v-if="isPreset" class="text-sm text-muted-foreground">{{ t('mods.history.map', { room: selected.roomName }) }}</p>
          <p v-else class="text-sm text-muted-foreground">{{ t(isVerified ? 'mods.history.restoreVerified' : 'mods.history.previous') }}</p>
          <div class="grid gap-2 rounded-lg border p-3">
            <template v-for="world in targetWorlds" :key="world.id">
              <div v-if="isPreset" class="grid min-w-0 gap-1 sm:grid-cols-2 sm:items-center sm:gap-3">
                <FieldLabel :for="'mod-source-' + world.id">{{ worldLabel(world) }}</FieldLabel>
                <UiSelect :model-value="mapping[world.id] || '-'" :disabled="!!busy" @update:model-value="value => assign(world.id, value)">
                  <SelectTrigger :id="'mod-source-' + world.id" class="w-full min-w-0"><SelectValue class="min-w-0 truncate" /></SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="-">{{ t('mods.history.skip') }}</SelectItem>
                      <SelectItem v-for="source in selected.worlds" :key="source.worldId" :value="source.worldId">
                        {{ t('mods.history.from', { world: source.worldName || source.directoryName }) }}
                      </SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </UiSelect>
              </div>
              <label v-else class="flex items-center gap-2">
                <UiCheckbox :model-value="!!mapping[world.id]" :disabled="!!busy" @update:model-value="checked => assign(world.id, checked ? world.id : '-')" />
                {{ worldLabel(world) }}
              </label>
            </template>
            <span v-if="!targetWorlds.length" class="text-muted-foreground">{{ t('mods.history.noWorlds') }}</span>
          </div>
        </section>

        <div v-if="preview" class="grid gap-3" aria-live="polite">
          <h3 class="font-medium">{{ t('mods.history.changes') }}</h3>
          <section v-for="world in preview.worlds" :key="world.worldId" class="grid gap-2 rounded-lg bg-muted/60 p-3">
            <strong>{{ world.worldName }}</strong>
            <p v-if="!world.changes?.length" class="text-muted-foreground">{{ t(world.changed ? 'mods.history.otherChanges' : 'mods.history.same') }}</p>
            <div v-for="change in world.changes" :key="change.modId" class="flex items-baseline gap-2">
              <Badge :variant="change.operation === 'removed' ? 'destructive' : change.operation === 'added' ? 'success' : 'outline'">
                {{ t(modChangeLabelKey(change)) }}
              </Badge>
              <div class="min-w-0">
                <span>{{ modName(change) }}</span>
                <p v-if="change.changedKeys?.length" class="text-xs text-muted-foreground">{{ t('mods.history.keys', { keys: change.changedKeys.join('、') }) }}</p>
              </div>
            </div>
            <Alert v-if="world.unverified || world.missingModIds?.length">
              <TriangleAlert />
              <AlertTitle>{{ t('mods.history.checkFiles') }}</AlertTitle>
              <AlertDescription>
                <div v-if="world.unverified">{{ t('mods.history.unverified') }}</div>
                <div v-if="world.missingModIds?.length">{{ t('mods.history.missing', { mods: world.missingModIds.map(id => modName({ modId: id })).join('、') }) }}</div>
              </AlertDescription>
            </Alert>
          </section>
          <p v-if="isVerified && !preview.files?.length && selected.worlds.some(world => mapping[world.worldId] && world.enabledCount)" class="text-muted-foreground">{{ t('mods.history.fileBlocked') }}</p>
          <p v-if="configChanged" class="text-sm text-muted-foreground">{{ t('mods.history.replace') }}</p>
          <section v-if="isVerified && preview.files?.length" class="grid gap-2 rounded-lg border p-3">
            <h3 class="font-medium">{{ t('mods.history.fileTitle') }}</h3>
            <div v-for="file in preview.files" :key="JSON.stringify([file.targetId, file.installationId, file.modId])" class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <span>{{ modName(file) }}</span>
                <p class="text-xs text-muted-foreground">
                  <template v-if="multiInstallation">{{ fileLocation(file) }} · </template>{{ file.version || t('mods.local.noVersion') }}
                </p>
              </div>
              <Badge :variant="file.state === 'current' ? 'outline' : file.state === 'available' ? 'success' : 'warning'">{{ fileStateLabel(file.state) }}</Badge>
            </div>
            <template v-if="canIncludeFiles">
              <label class="mt-1 flex cursor-pointer items-center gap-2 font-medium">
                <UiCheckbox v-model="includeFiles" :disabled="!!busy" />
                {{ t(configChanged ? 'mods.history.includeFiles' : 'mods.history.onlyFiles') }}
              </label>
              <p class="text-sm text-muted-foreground">
                <template v-if="affectedRooms">{{ t('mods.history.affected', { count: affectedRooms }) }}</template>
                {{ t('mods.history.shared') }}
              </p>
            </template>
            <p v-else-if="preview.files.some(file => file.state !== 'current')" class="text-sm text-muted-foreground">{{ t('mods.history.fileBlocked') }}</p>
          </section>
        </div>
      </template>

      <template v-else-if="catalog">
        <Tabs :model-value="tab" @update:model-value="changeTab">
          <TabsList class="grid w-full grid-cols-2">
            <TabsTrigger value="history" :disabled="!!busy"><History />{{ t('mods.history.recent') }}</TabsTrigger>
            <TabsTrigger value="preset" :disabled="!!busy"><Layers />{{ t('mods.history.presets') }}</TabsTrigger>
          </TabsList>
          <TabsContent value="history" class="grid gap-3">
            <p class="text-sm text-muted-foreground">{{ t('mods.history.description') }}</p>
            <p v-if="!catalog.items?.length" class="py-5 text-center text-muted-foreground">{{ t('mods.history.empty') }}</p>
            <article v-for="item in catalog.items" :key="item.id" class="grid gap-2 rounded-lg border p-3">
              <header class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-2">
                  <strong>{{ entryLabel(item) }}</strong>
                  <Badge v-if="item.kind === 'verified'" variant="success">{{ t('mods.history.verified') }}</Badge>
                  <Badge v-if="item.status === 'uncertain'" variant="warning">{{ t('mods.history.uncertain') }}</Badge>
                  <span class="text-xs text-muted-foreground">{{ formatModDate(item.createdAt, locale) }}</span>
                </div>
                <UiButton size="sm" variant="outline" :disabled="!!busy" @click="selectEntry(item)">
                  <History data-icon="inline-start" />{{ t('mods.history.previewRestore') }}
                </UiButton>
              </header>
              <div v-for="world in item.worlds" :key="world.worldId" class="flex flex-wrap items-baseline gap-x-2 text-sm">
                <span class="font-medium">{{ world.worldName }}</span>
                <span v-if="item.kind === 'verified'" class="text-muted-foreground">{{ t('mods.history.enabledCount', { count: world.enabledCount }) }}</span>
                <Collapsible v-else-if="world.changes?.length > 3" class="min-w-0">
                  <CollapsibleTrigger class="group flex items-center gap-1 text-left text-muted-foreground hover:text-foreground">
                    {{ summarize(world) }}<ChevronDown class="size-4 shrink-0 group-data-[state=open]:rotate-180" />
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <ul class="mt-1 space-y-1 ps-3">
                      <li v-for="change in world.changes" :key="change.modId">{{ t(modChangeLabelKey(change)) }} {{ modName(change) }}</li>
                    </ul>
                  </CollapsibleContent>
                </Collapsible>
                <span v-else-if="world.changes?.length || !world.changesTruncated" class="text-muted-foreground">{{ summarize(world) }}</span>
                <span v-if="world.changesTruncated" class="text-xs text-muted-foreground">{{ t('mods.history.truncated') }}</span>
              </div>
            </article>
          </TabsContent>
          <TabsContent value="preset" class="grid gap-3">
            <p class="text-sm text-muted-foreground">{{ t('mods.history.presetDescription') }}</p>
            <form class="flex min-w-0 flex-wrap items-end gap-2" @submit.prevent="save">
              <Field class="min-w-40 flex-1">
                <FieldLabel for="mod-preset">{{ t('mods.history.name') }}</FieldLabel>
                <UiInput id="mod-preset" v-model="name" :disabled="!!busy" :placeholder="t('mods.history.example')" />
              </Field>
              <UiButton type="submit" :disabled="!!busy || !name.trim() || nameTooLong">
                <Spinner v-if="busy === 'save'" data-icon="inline-start" />
                <Save v-else data-icon="inline-start" />{{ t('mods.history.save') }}
              </UiButton>
            </form>
            <span v-if="nameTooLong" class="text-sm text-destructive">{{ t('mods.history.nameLimit') }}</span>
            <p v-if="!catalog.presets?.length" class="py-5 text-center text-muted-foreground">{{ t('mods.history.noPresets') }}</p>
            <article v-for="item in catalog.presets" :key="item.id" class="grid gap-2 rounded-lg border p-3">
              <header class="flex flex-wrap items-center justify-between gap-2">
                <div class="min-w-0">
                  <strong>{{ item.name }}</strong>
                  <p class="text-xs text-muted-foreground">{{ item.roomName }} · {{ formatModDate(item.createdAt, locale) }}</p>
                </div>
                <div class="flex items-center gap-1">
                  <UiButton size="sm" variant="outline" :disabled="!!busy" @click="selectEntry(item)">{{ t('mods.history.previewApply') }}</UiButton>
                  <UiButton size="icon-sm" variant="ghost" :aria-label="t('mods.history.removeNamed', { name: item.name })" :disabled="!!busy" @click="deleting = item.id"><Trash2 /></UiButton>
                </div>
              </header>
              <div class="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <span v-for="world in item.worlds" :key="world.worldId">
                  {{ t('mods.history.count', { world: world.worldName, total: world.modCount, enabled: world.enabledCount }) }}
                </span>
              </div>
              <div v-if="deleting === item.id" class="flex flex-wrap items-center gap-2 rounded-md bg-muted p-2">
                <span class="min-w-0 flex-auto">{{ t('mods.history.confirmDelete', { name: item.name }) }}</span>
                <UiButton size="sm" variant="outline" :disabled="!!busy" @click="deleting = ''">{{ t('mods.actions.cancel') }}</UiButton>
                <UiButton size="sm" variant="destructive" :disabled="!!busy" @click="remove(item)">{{ t('mods.history.remove') }}</UiButton>
              </div>
            </article>
          </TabsContent>
        </Tabs>
      </template>

      <div v-if="busy === 'load' || busy === 'preview'" class="flex items-center gap-2 text-muted-foreground" role="status">
        <Spinner />{{ t(busy === 'load' ? 'mods.history.loading' : 'mods.history.previewing') }}
      </div>
      <Alert v-if="error" variant="destructive"><TriangleAlert /><AlertDescription>{{ error }}</AlertDescription></Alert>
      <DialogFooter>
        <UiButton v-if="selected" variant="outline" :disabled="!!busy" @click="back">{{ t('mods.history.back') }}</UiButton>
        <UiButton v-else variant="outline" :disabled="writing" @click="emit('close')">{{ t('mods.actions.close') }}</UiButton>
        <UiButton v-if="!catalog && error" :disabled="!!busy" @click="load">{{ t('mods.actions.retry') }}</UiButton>
        <UiButton v-else-if="selected && !preview" :disabled="!!busy || !hasTargets" @click="check">{{ t('mods.history.preview') }}</UiButton>
        <UiButton v-else-if="preview && hasChanges" :disabled="!!busy || !request" @click="apply">
          <Spinner v-if="writing" data-icon="inline-start" />
          {{ confirmLabel }}
        </UiButton>
      </DialogFooter>
    </DialogContent>
  </UiDialog>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, History, Layers, Save, Trash2, TriangleAlert } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { modHistoryV2API } from '@/api/v2'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button as UiButton } from '@/components/ui/button'
import { Checkbox as UiCheckbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Dialog as UiDialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input as UiInput } from '@/components/ui/input'
import { Select as UiSelect, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { canRestoreModFiles, defaultModMapping, modChangeLabelKey, modFileImpact, modRestoreConfirmed, modRestoreRequest } from '@/lib/modHistory.mjs'
import { formatModDate } from '@/i18n/modMessages'

const props = defineProps({
  roomId: { type: String, required: true },
  roomName: { type: String, default: '' },
  worlds: { type: Array, required: true },
  mods: { type: Array, required: true }
})
const emit = defineEmits(['close', 'applied'])
const { t, locale } = useI18n()
const catalog = ref(null)
const selected = ref(null)
const mapping = ref({})
const preview = ref(null)
const includeFiles = ref(false)
const tab = ref('history')
const deleting = ref('')
const name = ref('')
const error = ref('')
const busy = ref('')
const writing = computed(() => ['apply', 'save', 'remove'].includes(busy.value))
const nameTooLong = computed(() => Array.from(name.value.trim()).length > 40)
const isPreset = computed(() => selected.value?.kind === 'preset')
const targetWorlds = computed(() => props.worlds.filter(world => isPreset.value || selected.value?.worlds?.some(source => source.worldId === world.id)))
const hasTargets = computed(() => Object.keys(mapping.value).length > 0)
const configChanged = computed(() => preview.value?.worlds.some(world => world.changed))
const isVerified = computed(() => selected.value?.kind === 'verified')
const canIncludeFiles = computed(() => canRestoreModFiles(selected.value?.kind, preview.value))
const affectedRooms = computed(() => modFileImpact(preview.value?.files))
const hasChanges = computed(() => configChanged.value || includeFiles.value)
const hasWarnings = computed(() => preview.value?.worlds.some(world => world.unverified || world.missingModIds?.length))
const request = computed(() => modRestoreRequest(mapping.value, preview.value, {
  kind: selected.value?.kind,
  includeFiles: includeFiles.value
}))
const multiInstallation = computed(() => new Set(props.worlds.map(world => JSON.stringify([world.appliedTargetId, world.appliedInstallationId]))).size > 1)
const confirmLabel = computed(() => {
  if (includeFiles.value) return t(configChanged.value ? 'mods.history.confirmBoth' : 'mods.history.confirmFiles')
  if (hasWarnings.value) return t('mods.history.saveOnly')
  return t(isPreset.value ? 'mods.history.confirmApply' : 'mods.history.confirmRestore')
})
const names = computed(() => new Map(props.mods.map(mod => [mod.id, mod.name])))

function worldLabel(world) {
  return multiInstallation.value && world.appliedTargetName ? world.name + ' · ' + world.appliedTargetName : world.name
}

function fileLocation(file) {
  const world = props.worlds.find(item => item.appliedTargetId === file.targetId && item.appliedInstallationId === file.installationId)
  const machine = world?.appliedTargetName || file.targetId
  const multiple = props.worlds.some(item => item.appliedTargetId === file.targetId && item.appliedInstallationId !== file.installationId)
  return multiple ? machine + ' · ' + file.installationId : machine
}

function fileStateLabel(state) {
  return t('mods.history.fileState.' + (['current', 'available', 'missing'].includes(state) ? state : 'unknown'))
}

function entryLabel(item) {
  if (item.kind === 'verified') return t('mods.history.updated')
  if (item.kind === 'preset') return item.name
  const action = ['add', 'enable', 'remove', 'configure', 'restore', 'apply', 'save'].includes(item.action) ? item.action : 'configure'
  return t('mods.history.actions.' + action)
}

function modName(change) {
  return change.name || names.value.get(change.modId) || change.directoryName || change.modId
}

function summarize(world) {
  const changes = world.changes || []
  if (!changes.length) return t('mods.history.otherChanges')
  const summary = changes.slice(0, 3).map(change => t(modChangeLabelKey(change)) + ' ' + modName(change)).join('、')
  return changes.length > 3 ? t('mods.history.more', { summary, count: changes.length }) : summary
}

function describeError(cause) {
  if (['MOD_CONFIGURATION_PARTIALLY_APPLIED', 'MOD_RESTORE_PARTIAL'].includes(cause?.code)) {
    const { publishedWorlds, restoredFiles } = cause.details || {}
    if (!Number.isInteger(publishedWorlds)) return t('mods.history.partial')
    return t('mods.history.partialCount', { worlds: publishedWorlds, files: restoredFiles || 0 })
  }
  const keys = {
    MOD_RESTORE_CHANGED: 'changedPlan',
    MOD_HISTORY_UNAVAILABLE: 'storage', MOD_HISTORY_NOT_FOUND: 'missingEntry', MOD_PRESET_LIMIT: 'presetLimit',
    MOD_HISTORY_TOO_LARGE: 'tooLarge', CONFIG_REVISION_CONFLICT: 'conflict',
    REVISION_CONFLICT: 'conflict', TOPOLOGY_CHANGED: 'conflict'
  }
  if (keys[cause?.code]) return t('mods.history.' + keys[cause.code])
  if (cause?.status === 404 && !catalog.value) return t('mods.history.unavailable')
  return cause?.message || t('mods.history.failed')
}

async function run(action, operation) {
  if (busy.value) return
  busy.value = action
  error.value = ''
  try {
    await operation()
  } catch (cause) {
    error.value = describeError(cause)
  } finally {
    busy.value = ''
  }
}

function load() {
  return run('load', async () => {
    const result = await modHistoryV2API.list(props.roomId)
    if (!Array.isArray(result?.items) || !Array.isArray(result?.presets)) throw new Error(t('mods.history.unavailable'))
    catalog.value = result
  })
}

onMounted(load)

function changeTab(value) {
  tab.value = value
  deleting.value = ''
  error.value = ''
}

function back() {
  selected.value = null
  preview.value = null
  includeFiles.value = false
  error.value = ''
}

function selectEntry(item) {
  deleting.value = ''
  selected.value = item
  mapping.value = defaultModMapping(item, props.worlds)
  error.value = ''
  if (hasTargets.value) void check()
}

function assign(id, source) {
  if (busy.value || !source || mapping.value[id] === source) return
  if (source === '-') delete mapping.value[id]
  else mapping.value[id] = source
  preview.value = null
  includeFiles.value = false
  error.value = ''
}

function check() {
  if (!hasTargets.value || !selected.value) return
  return run('preview', async () => {
    const result = await modHistoryV2API.preview(props.roomId, selected.value.id, { ...mapping.value })
    if (!modRestoreRequest(mapping.value, result)) throw new Error(t('mods.history.incomplete'))
    preview.value = result
  })
}

function apply() {
  if (!request.value || !hasChanges.value) return
  return run('apply', async () => {
    try {
      const result = await modHistoryV2API.apply(props.roomId, selected.value.id, request.value)
      if (!modRestoreConfirmed(preview.value, includeFiles.value, result)) {
        throw new Error(t('mods.history.uncertain'))
      }
      toast.success(t(includeFiles.value ? 'mods.history.filesDone' : 'mods.history.done'))
      emit('close')
    } finally {
      // A partial write or lost response must be inspected again before any retry.
      preview.value = null
      includeFiles.value = false
      emit('applied')
    }
  })
}

function save() {
  if (!name.value.trim() || nameTooLong.value) return
  return run('save', async () => {
    const item = await modHistoryV2API.save(props.roomId, name.value.trim())
    if (!item?.id || item.kind !== 'preset') throw new Error(t('mods.history.uncertain'))
    catalog.value.presets.unshift(item)
    name.value = ''
    toast.success(t('mods.history.saved'))
  })
}

function remove(item) {
  if (item.id !== deleting.value) return
  return run('remove', async () => {
    const result = await modHistoryV2API.remove(item.id)
    if (result?.id !== item.id) throw new Error(t('mods.history.uncertain'))
    catalog.value.presets = catalog.value.presets.filter(preset => preset.id !== item.id)
    deleting.value = ''
    toast.success(t('mods.history.removed'))
  })
}
</script>
