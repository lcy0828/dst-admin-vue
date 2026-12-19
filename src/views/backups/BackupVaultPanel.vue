<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { CloudUpload, ExternalLink, FileSearch, RefreshCw, Settings2 } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { backupVaultV2API } from '@/api/v2'
import { useSharedJobStatus } from '@/composables/useGlobalJobStatus'
import { missingVaultRoute, validBackupJob, validVaultSettings, vaultActionError, vaultImportPayload, vaultSettings } from '@/lib/backupVault.mjs'
import { formatSystemDateTime } from '@/lib/dateTime.mjs'
import { formatJobBytes } from '@/lib/globalJobs.mjs'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldContent, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import BackupVaultSettings from './BackupVaultSettings.vue'

const emit = defineEmits(['prepared', 'saves', 'busy', 'upload'])
const { t, locale } = useI18n()
const jobs = useSharedJobStatus()
const settings = ref(null)
const loading = ref(false)
const busy = ref(false)
const editing = ref(false)
const recovery = ref(null)
const archives = ref(null)
const nextBeforeId = ref('')
const unavailable = ref(0)
const archiveError = ref('')
const listingArchives = ref(false)
const importingArchive = ref('')
const loadError = ref('')
const unsupported = ref(false)
const actionError = ref('')
const machineGuide = 'https://github.com/lcy0828/dst-admin-go/blob/master/docs/machine-recovery.md'
const machinePending = computed(() => settings.value?.records?.some(record => record.kind === 'machine' && record.status === 'pending'))
const destination = computed(() => {
  const item = settings.value
  if (!item?.configured) return ''
  return [t('backupVault.kinds.' + item.kind), item.directory || item.bucket || item.endpoint || item.targetId, item.installationId || item.prefix].filter(Boolean).join(' · ')
})
const time = date => formatSystemDateTime(date, { locale: locale.value, dateStyle: 'medium', timeStyle: 'short' })
let request
let archiveRequest
let disposed = false
let refreshPending = false

async function refresh() {
  if (disposed) return
  if (busy.value || editing.value || recovery.value) {
    refreshPending = true
    return
  }
  refreshPending = false
  request?.abort()
  request = new AbortController()
  const { signal } = request
  loading.value = true
  loadError.value = ''
  try {
    const next = await backupVaultV2API.get({ signal })
    if (!validVaultSettings(next)) throw new Error(t('backupVault.incompatible'))
    if (!signal.aborted) {
      settings.value = next
      unsupported.value = false
    }
  } catch (cause) {
    if (!signal.aborted) {
      settings.value = null
      unsupported.value = missingVaultRoute(cause)
      loadError.value = unsupported.value ? t('backupVault.unsupported') : cause.status === 403 ? t('backupVault.forbidden') : cause.message || t('common.errors.unknown')
    }
  } finally {
    if (!signal.aborted) loading.value = false
  }
}

function closeDialogs() {
  if (busy.value) return
  editing.value = false
  recovery.value = null
  actionError.value = ''
  if (refreshPending) void refresh()
}

async function run(action) {
  if (loading.value || busy.value) return
  busy.value = true
  emit('busy', true)
  actionError.value = ''
  try {
    await action()
  } catch (cause) {
    if (!disposed) actionError.value = vaultActionError(cause, t, locale.value)
  } finally {
    busy.value = false
    emit('busy', false)
    if (refreshPending && !editing.value && !recovery.value) void refresh()
  }
}

function save(body) {
  return run(async () => {
    try {
      const next = await backupVaultV2API.save(body)
      if (!validVaultSettings(next) || !next.configured) {
        editing.value = false
        refreshPending = true
        throw new Error(t('backupVault.unknownResult'))
      }
      settings.value = next
      editing.value = false
      if (!disposed) toast.success(t('backupVault.saved'))
    } catch (cause) {
      if (cause.code !== 'BACKUP_VAULT_CHANGED') throw cause
      editing.value = false
      actionError.value = t('backupVault.conflict')
      refreshPending = true
    }
  })
}

function toggleAutomatic(automatic) {
  if (!validVaultSettings(settings.value) || !settings.value.configured || typeof automatic !== 'boolean' || automatic === settings.value.automatic) return
  return save({ ...vaultSettings(settings.value), revision: settings.value.revision, automatic })
}

function snapshot() {
  if (!settings.value?.configured || machinePending.value) return
  return run(async () => {
    const job = await backupVaultV2API.snapshot()
    refreshPending = true
    if (!validBackupJob(job, 'backup-vault.snapshot')) throw new Error(t('backupVault.unknownResult'))
    if (['failed', 'canceled'].includes(job.status)) throw new Error(t('backupVault.failed'))
    if (!disposed) toast.success(t('backupVault.submitted'))
  })
}

function recover(record = null) {
  if (busy.value || (record && (record.kind !== 'room' || record.status !== 'verified'))) return
  actionError.value = ''
  recovery.value = { fileName: record?.fileName || '', fixed: Boolean(record), password: '' }
}

async function findArchives() {
  if (busy.value || listingArchives.value || disposed || unsupported.value) return
  archiveRequest = new AbortController()
  const { signal } = archiveRequest
  const beforeId = nextBeforeId.value
  listingArchives.value = true
  archiveError.value = ''
  try {
    const response = await backupVaultV2API.archives({ signal, beforeId })
    if (signal.aborted) return
    // The server returns the latest known archive for every room after each
    // batch. Replace the list so an older entry cannot duplicate a room.
    archives.value = response.items || []
    nextBeforeId.value = response.nextBeforeId || ''
    unavailable.value = (beforeId ? unavailable.value : 0) + (response.unavailable || 0)
  } catch (cause) {
    if (!signal.aborted) archiveError.value = cause.code === 'BACKUP_VAULT_BUSY' ? t('backupVault.busy') : cause.message || t('common.errors.unknown')
  } finally {
    if (!signal.aborted) listingArchives.value = false
  }
}

function prepareArchive(id) {
  if (listingArchives.value || !id || !archives.value?.some(item => item.id === id)) return
  return run(async () => {
    importingArchive.value = id
    try {
      const result = await backupVaultV2API.importSet(id)
      finishPreparation(result, false)
    } finally {
      importingArchive.value = ''
    }
  })
}

function finishPreparation(result, allowReplace) {
  if (!result?.import?.id || !validBackupJob(result.job, 'save-import.analyze', result.import.id)) throw new Error(t('backupVault.unknownResult'))
  if (!disposed) {
    recovery.value = null
    emit('prepared', { ...result, allowReplace })
  }
}

function prepareRoom() {
  if (!recovery.value || busy.value) return
  const { body, error } = vaultImportPayload(recovery.value.fileName, recovery.value.password)
  if (error) {
    actionError.value = t('backupVault.errors.' + error)
    return
  }
  return run(async () => finishPreparation(await backupVaultV2API.importCopy(body), true))
}

function vaultJobIds(items = []) {
  return items.filter(job => job.kind?.startsWith('backup-vault.')).map(job => job.id).join(',')
}
watch([() => vaultJobIds(jobs?.activeJobs.value), () => vaultJobIds(jobs?.recentProgressJobs?.value)], () => void refresh())
onMounted(() => void refresh())
onBeforeUnmount(() => { disposed = true; request?.abort(); archiveRequest?.abort() })
</script>

<template>
  <section class="grid min-w-0 gap-4">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div class="min-w-0">
        <h2 class="text-base font-semibold">{{ t('backupVault.title') }}</h2>
        <p class="mt-0.5 text-sm text-muted-foreground">{{ t('backupVault.controller') }}</p>
      </div>
      <Button variant="outline" :disabled="loading || busy" @click="refresh">
        <RefreshCw :class="{ 'animate-spin': loading }" />{{ t('common.actions.refresh') }}
      </Button>
    </div>

    <Alert v-if="loadError || (actionError && !editing && !recovery)" variant="destructive">
      <AlertTitle>{{ t('backupVault.problem') }}</AlertTitle>
      <AlertDescription>{{ loadError || actionError }}</AlertDescription>
    </Alert>
    <Card v-if="settings" class="min-w-0">
      <CardHeader class="max-sm:flex max-sm:flex-col">
        <CardTitle class="break-all">{{ destination || t('backupVault.unconfigured') }}</CardTitle>
        <CardDescription>{{ t(settings.configured ? 'backupVault.destinationHint' : 'backupVault.intro') }}</CardDescription>
        <CardAction>
          <Button :variant="settings.configured ? 'outline' : 'default'" :disabled="busy || loading" @click="actionError = ''; editing = true">
            <Settings2 />{{ t(settings.configured ? 'backupVault.change' : 'backupVault.configure') }}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent v-if="settings.configured">
        <p v-if="settings.kind === 'local'" class="mb-3 text-sm text-muted-foreground">{{ t('backupVault.sameDisk') }}</p>
        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel for="vault-automatic">{{ t('backupVault.automatic') }}</FieldLabel>
            <FieldDescription>{{ t('backupVault.autoHint') }}</FieldDescription>
          </FieldContent>
          <Switch id="vault-automatic" :model-value="settings.automatic" :disabled="busy || loading" @update:model-value="toggleAutomatic" />
        </Field>
      </CardContent>
    </Card>

    <Card v-if="settings?.configured" class="min-w-0">
      <CardHeader class="max-sm:flex max-sm:flex-col">
        <CardTitle>{{ t('backupVault.copies') }}</CardTitle>
        <CardDescription>{{ t('backupVault.recordsHint') }}</CardDescription>
        <CardAction>
          <Button variant="outline" :disabled="busy || loading || listingArchives" @click="recover()"><FileSearch />{{ t('backupVault.find') }}</Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <div v-if="!settings.records?.length" class="flex flex-wrap items-center gap-2">
          <span class="text-sm text-muted-foreground">{{ t('backupVault.empty') }}</span>
          <Button variant="outline" size="sm" :disabled="busy || loading" @click="emit('saves')">{{ t('backupVault.chooseSet') }}</Button>
        </div>
        <ul v-else class="max-h-[28rem] divide-y overflow-auto">
          <li v-for="record in settings.records" :key="record.id" class="flex flex-wrap items-center justify-between gap-3 py-3">
            <div class="min-w-0 space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <Badge :variant="record.status === 'verified' ? 'success' : record.status === 'failed' ? 'destructive' : 'outline'">{{ t('backupVault.status.' + record.status) }}</Badge>
                <span class="break-all text-sm font-medium">{{ record.kind === 'machine' ? t('backupVault.machine') : record.name }}</span>
              </div>
              <p class="text-xs text-muted-foreground">{{ [time(record.verifiedAt || record.createdAt), formatJobBytes(record.size)].filter(Boolean).join(' · ') }}</p>
              <p class="select-all break-all font-mono text-xs text-muted-foreground">{{ record.fileName }}</p>
              <p v-if="record.message && record.status === 'failed'" class="text-sm text-destructive">{{ record.message }}</p>
            </div>
            <Button v-if="record.kind === 'room' && record.status === 'verified'" variant="outline" size="sm" :disabled="busy || loading || listingArchives" @click="recover(record)">{{ t('backupVault.recoverRoom') }}</Button>
            <Button v-if="record.kind === 'machine' && record.status === 'verified'" as-child size="sm" variant="outline">
              <a :href="machineGuide" target="_blank" rel="noopener noreferrer">{{ t('backupVault.guide') }}<ExternalLink /></a>
            </Button>
          </li>
        </ul>
      </CardContent>
    </Card>

    <Card v-if="!unsupported" class="min-w-0">
      <CardHeader class="max-sm:flex max-sm:flex-col">
        <CardTitle>{{ t('backupVault.machine') }}</CardTitle>
        <CardDescription>{{ t('backupVault.machineHint') }}</CardDescription>
        <CardAction v-if="settings?.configured">
          <Button variant="outline" :disabled="machinePending || busy || loading || listingArchives" @click="snapshot">
            <CloudUpload />{{ t('backupVault.snapshot') }}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent class="grid gap-3">
        <p class="text-sm text-muted-foreground">{{ t('backupVault.archiveHint') }}</p>
        <div class="flex flex-wrap items-center gap-3">
          <Button variant="outline" :disabled="busy || listingArchives" @click="findArchives">
            <Spinner v-if="listingArchives" /><FileSearch v-else />
            {{ t(listingArchives ? 'backupVault.checking' : archiveError ? 'common.actions.retry' : nextBeforeId ? 'backupVault.continue' : archives ? 'common.actions.refresh' : 'backupVault.findArchives') }}
          </Button>
          <a class="inline-flex items-center gap-1 text-sm text-primary hover:underline" :href="machineGuide" target="_blank" rel="noopener noreferrer">
            {{ t('backupVault.guide') }}<ExternalLink class="size-3.5" />
          </a>
        </div>
        <p v-if="archiveError" role="alert" class="text-sm text-destructive">{{ archiveError }}</p>
        <p v-if="nextBeforeId" role="status" class="text-sm text-muted-foreground">{{ t('backupVault.moreArchives') }}</p>
        <p v-if="unavailable" role="status" class="text-sm text-warning-foreground">{{ t('backupVault.unavailableArchives', { count: unavailable }) }}</p>
        <p v-if="archives && !archives.length && !nextBeforeId && !listingArchives && !archiveError" role="status" class="text-sm text-muted-foreground">{{ t('backupVault.noArchive') }}</p>
        <ul v-if="archives?.length" class="max-h-[24rem] divide-y overflow-auto">
          <li v-for="item in archives" :key="item.id" class="flex flex-wrap items-center justify-between gap-3 py-3">
            <div class="min-w-0 space-y-1 text-sm">
              <p class="break-all font-medium">{{ item.roomName || item.name }}</p>
              <p class="break-all text-muted-foreground">{{ [item.roomName && item.name, time(item.verifiedAt)].filter(Boolean).join(' · ') }}</p>
            </div>
            <Button size="sm" variant="outline" :disabled="busy || loading || listingArchives" @click="prepareArchive(item.id)">
              <Spinner v-if="importingArchive === item.id" />{{ t('backupVault.recoverArchive') }}
            </Button>
          </li>
        </ul>
        <p v-if="importingArchive" role="status" class="text-sm">{{ t('backupVault.preparing') }}</p>
        <div v-if="archives" class="flex flex-wrap items-center gap-2 border-t pt-3 text-sm text-muted-foreground">
          {{ t('backupVault.legacyHint') }}
          <Button size="sm" variant="outline" :disabled="busy || listingArchives" @click="emit('upload')">{{ t('backups.actions.import') }}</Button>
        </div>
      </CardContent>
    </Card>

    <BackupVaultSettings v-if="editing" :settings="settings" :saving="busy" :error="actionError" @save="save" @close="closeDialogs" />
    <Dialog v-if="recovery" :open="true" @update:open="closeDialogs">
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{{ t('backupVault.recoverRoom') }}</DialogTitle>
          <DialogDescription>{{ t('backupVault.findHint') }}</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel for="vault-file">{{ t('backupVault.fileName') }}</FieldLabel>
          <Input id="vault-file" v-model="recovery.fileName" :disabled="busy || recovery.fixed" maxlength="40" />
        </Field>
        <Field>
          <FieldLabel for="vault-restore-password">{{ t('backupVault.oldPassword') }}</FieldLabel>
          <Input id="vault-restore-password" v-model="recovery.password" :disabled="busy" type="password" autocomplete="off" :placeholder="t('backupVault.keep')" maxlength="128" />
        </Field>
        <p v-if="actionError" role="alert" class="text-sm text-destructive">{{ actionError }}</p>
        <p v-if="busy" role="status" class="flex items-center gap-2 text-sm"><Spinner />{{ t('backupVault.preparing') }}</p>
        <DialogFooter>
          <Button variant="outline" :disabled="busy" @click="closeDialogs">{{ t('common.actions.cancel') }}</Button>
          <Button :disabled="busy" @click="prepareRoom">{{ t('backupVault.analyze') }}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>
</template>
