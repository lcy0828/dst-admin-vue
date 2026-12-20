<template>
  <UiDialog :open="true" @update:open="value => { if (!value && !saving) emit('close') }">
    <DialogContent class="grid-cols-1 sm:max-w-xl [overflow-wrap:anywhere]" :show-close-button="!saving">
      <DialogHeader class="pr-6">
        <DialogTitle>{{ mod ? t('mods.files.manageNamed', { name: mod.name || mod.id }) : t('mods.files.upload') }}</DialogTitle>
        <DialogDescription>{{ installation.label }}<template v-if="mod"> · {{ local ? directory : mod.id }}</template></DialogDescription>
      </DialogHeader>

      <template v-if="!restoring">
        <Field v-if="local">
          <FieldLabel for="mod-zip">{{ t('mods.files.zip') }}</FieldLabel>
          <div class="flex min-w-0 items-center gap-1">
            <input id="mod-zip" :key="fileKey" type="file" accept=".zip,application/zip"
              class="w-full min-w-0 rounded-md border p-1 text-sm file:mr-2 file:cursor-pointer file:rounded file:bg-muted file:px-2 file:py-1"
              :disabled="busy" @change="chooseFile" />
            <UiButton v-if="file" size="sm" variant="ghost" :disabled="busy" @click="clearFile">{{ t('mods.actions.reset') }}</UiButton>
          </div>
          <FieldDescription>{{ t('mods.files.trusted') }}</FieldDescription>
          <p v-if="fileError" class="text-sm text-destructive" role="alert">{{ t(fileError) }}</p>
        </Field>
        <Field v-if="!mod">
          <FieldLabel for="mod-folder">{{ t('mods.local.directory') }}</FieldLabel>
          <UiInput id="mod-folder" v-model="directory" maxlength="255" :disabled="busy" :placeholder="t('mods.files.example')" />
          <FieldDescription>{{ t('mods.files.folderHint') }}</FieldDescription>
          <p v-if="directory && !target" class="text-sm text-destructive" role="alert">{{ t('mods.files.invalidDirectory') }}</p>
        </Field>
      </template>

      <div v-if="loading" class="flex items-center gap-2 text-muted-foreground" role="status">
        <Spinner />{{ t('mods.files.checking') }}
      </div>
      <template v-if="snapshot">
        <div class="grid gap-1 rounded-md bg-muted px-3 py-2">
          <span v-if="snapshot.currentRevision === 'missing'">{{ t('mods.files.newFolder', { directory }) }}</span>
          <template v-else>
            <div class="flex flex-wrap items-center gap-2">
              <strong>{{ t('mods.files.current', { version: snapshot.currentVersion || t('mods.local.noVersion') }) }}</strong>
              <Badge v-if="snapshot.confirmedRevision === snapshot.currentRevision" variant="success">{{ t('mods.files.confirmed') }}</Badge>
            </div>
            <span v-if="file && !fileError" class="text-sm">{{ t('mods.files.replaceHint', { directory }) }}</span>
          </template>
          <span v-if="restoring" class="font-medium">{{ t('mods.files.restoreHint', { version: restoring.version || t('mods.local.noVersion'), time: formatModDate(restoring.createdAt, locale) }) }}</span>
        </div>

        <section v-if="mod && !restoring && !file" class="grid gap-2">
          <h3 class="font-medium">{{ t('mods.files.versions') }}</h3>
          <p v-if="!snapshot.versions?.length" class="text-sm text-muted-foreground">{{ t('mods.files.noVersions') }}</p>
          <div v-for="version in snapshot.versions" :key="version.revision" class="flex items-center justify-between gap-2 border-b pb-2 last:border-0">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-medium">{{ version.version || t('mods.local.noVersion') }}</span>
                <Badge v-if="snapshot.confirmedRevision && snapshot.confirmedRevision === version.revision" variant="success">{{ t('mods.files.confirmed') }}</Badge>
              </div>
              <p class="text-xs text-muted-foreground">{{ formatModDate(version.createdAt, locale) }} · {{ formatJobBytes(version.sizeBytes) }}</p>
            </div>
            <Badge v-if="version.revision === snapshot.currentRevision" variant="outline">{{ t('mods.files.same') }}</Badge>
            <UiButton v-else variant="outline" size="sm" :disabled="busy || !version.revision" @click="restoring = version">
              <History data-icon="inline-start" />{{ t('mods.files.restore') }}
            </UiButton>
          </div>
        </section>
        <p v-if="!restoring && file && snapshot.currentRevision === 'missing' && !rooms.length" class="text-muted-foreground">{{ t('mods.files.firstInstall') }}</p>
        <Alert v-else-if="restoring || file">
          <TriangleAlert />
          <AlertTitle>{{ t('mods.files.scope') }}</AlertTitle>
          <AlertDescription>
            <div v-if="rooms.length">{{ t('mods.files.rooms', { rooms: rooms.map(room => room.name).join('、') }) }}</div>
            <div>{{ t('mods.files.effect') }}</div>
            <div v-if="!local">{{ t('mods.files.workshop') }}</div>
          </AlertDescription>
        </Alert>
        <div v-if="saving && file" class="grid gap-2" aria-live="polite">
          <span>{{ uploadPercent < 100 ? t('mods.files.progress', { percent: uploadPercent }) : t('mods.files.installing') }}</span>
          <UiProgress :model-value="uploadPercent" />
        </div>
      </template>
      <Alert v-if="error" variant="destructive">
        <TriangleAlert /><AlertDescription>{{ error }}</AlertDescription>
      </Alert>

      <DialogFooter>
        <UiButton variant="outline" :disabled="saving" @click="restoring ? restoring = null : emit('close')">
          {{ t(restoring ? 'mods.actions.cancel' : 'mods.actions.close') }}
        </UiButton>
        <UiButton v-if="!snapshot" :disabled="busy || !target || (!mod && (!file || !!fileError))" @click="inspect">
          <Spinner v-if="loading" data-icon="inline-start" />{{ t(mod ? 'mods.actions.retry' : 'mods.files.check') }}
        </UiButton>
        <UiButton v-else-if="restoring || file" :disabled="busy || !!fileError" @click="apply">
          <Spinner v-if="saving" data-icon="inline-start" />
          {{ t(restoring ? 'mods.files.confirmRestore' : snapshot.currentRevision === 'missing' ? 'mods.files.install' : 'mods.files.replace') }}
        </UiButton>
      </DialogFooter>
    </DialogContent>
  </UiDialog>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { History, TriangleAlert } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { useI18n } from 'vue-i18n'
import { modFilesV2API } from '@/api/v2'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button as UiButton } from '@/components/ui/button'
import { Dialog as UiDialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input as UiInput } from '@/components/ui/input'
import { Progress as UiProgress } from '@/components/ui/progress'
import { Spinner } from '@/components/ui/spinner'
import { formatModDate } from '@/i18n/modMessages'
import { formatJobBytes } from '@/lib/globalJobs.mjs'
import { modArchiveError, modVersionTarget } from '@/lib/modFileVersions.mjs'
import { modDirectoryName, isLocalMod } from '@/lib/modReference.mjs'
import { groupRuntimeModRoomReferences } from '@/lib/runtimeModInventory.mjs'

const props = defineProps({
  installation: { type: Object, required: true },
  mod: { type: Object, default: null },
  inventory: { type: Array, required: true }
})
const emit = defineEmits(['close', 'changed'])
const { t, locale } = useI18n()
const local = !props.mod || isLocalMod(props.mod)
const directory = ref(props.mod ? modDirectoryName(props.mod) : '')
const target = computed(() => modVersionTarget(props.installation, props.mod?.id || 'local:' + directory.value))
const rooms = computed(() => groupRuntimeModRoomReferences(props.inventory.find(item => item.id === target.value?.modId)?.roomReferences))
const file = ref(null)
const fileKey = ref(0)
const fileError = computed(() => file.value ? modArchiveError(file.value) : '')
const snapshot = ref(null)
const restoring = ref(null)
const loading = ref(false)
const saving = ref(false)
const busy = computed(() => loading.value || saving.value)
const uploadPercent = ref(0)
const error = ref('')

onMounted(() => {
  if (props.mod) void inspect()
})

watch(directory, () => {
  snapshot.value = null
  error.value = ''
}, { flush: 'sync' })

function clearFile() {
  if (!props.mod && directory.value === file.value?.name.replace(/\.zip$/i, '')) directory.value = ''
  fileKey.value++
  file.value = null
  if (!props.mod) snapshot.value = null
}

function chooseFile(event) {
  const previous = file.value?.name.replace(/\.zip$/i, '')
  file.value = event.target.files?.[0] || null
  if (!props.mod) {
    const stem = file.value?.name.replace(/\.zip$/i, '') || ''
    if (!directory.value || directory.value === previous) directory.value = stem
    snapshot.value = null
  }
  error.value = ''
}

function describeError(cause) {
  const codes = {
    MOD_UPLOAD_BUSY: 'busy', MOD_FILE_UNSAFE: 'unsafe', MOD_FILE_INVALID: 'invalidDirectory',
    MOD_FILE_TOO_LARGE: 'integrity', MOD_FILE_NO_SPACE: 'noSpace', MOD_FILE_MANUAL: 'manual',
    MOD_FILE_VERSION_MISSING: 'expired', MOD_FILE_CHANGED: 'changed'
  }
  if (codes[cause?.code]) return t('mods.files.' + codes[cause.code])
  if (cause?.code === 'MOD_ARCHIVE_TOO_LARGE' || cause?.status === 413) return t('mods.files.tooLarge')
  if (cause?.code === 'MOD_ARCHIVE_INVALID') return t('mods.files.invalidArchive')
  if (cause?.code === 'MOD_FILE_VERSIONS_UNAVAILABLE' || cause?.status === 404) return t('mods.files.unavailable')
  return cause?.message || t('mods.files.failed')
}

async function inspect() {
  if (busy.value) return
  const path = target.value
  if (!path) {
    error.value = t('mods.files.invalidDirectory')
    return
  }
  loading.value = true
  error.value = ''
  try {
    const result = await modFilesV2API.versions(path)
    if (result?.modId !== path.modId || !result.currentRevision) throw new Error(t('mods.files.unavailable'))
    snapshot.value = result
  } catch (cause) {
    error.value = describeError(cause)
  } finally {
    loading.value = false
  }
}

async function apply() {
  const path = target.value
  const expectedRevision = snapshot.value?.currentRevision
  if (busy.value || !path || path.modId !== snapshot.value?.modId || !expectedRevision) return
  if (!restoring.value && (!local || !file.value || fileError.value)) return
  saving.value = true
  error.value = ''
  uploadPercent.value = 0
  try {
    const result = restoring.value
      ? await modFilesV2API.restore(path, expectedRevision, restoring.value.revision)
      : await modFilesV2API.upload(path, expectedRevision, file.value, event => {
        if (event.total) uploadPercent.value = Math.min(100, Math.floor(event.loaded / event.total * 100))
      })
    if (result?.modId !== path.modId || !result.currentRevision || result.currentRevision === 'missing' ||
        (restoring.value && result.currentRevision !== restoring.value.revision)) throw new Error(t('mods.files.uncertain'))
    if (result.currentRevision === expectedRevision) toast.info(t('mods.files.unchanged'))
    else toast.success(t(expectedRevision === 'missing' ? 'mods.files.installed' : 'mods.files.done'))
    emit('changed')
    emit('close')
  } catch (cause) {
    snapshot.value = null
    restoring.value = null
    if (cause?.code === 'MOD_ARCHIVE_INVALID' || cause?.status === 413) clearFile()
    error.value = describeError(cause)
  } finally {
    saving.value = false
  }
}
</script>
