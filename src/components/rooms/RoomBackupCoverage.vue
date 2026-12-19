<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronRight, RefreshCw, ShieldAlert, ShieldCheck } from '@lucide/vue'
import { backupSetsV2API, backupVaultV2API } from '@/api/v2'
import { useSharedJobStatus } from '@/composables/useGlobalJobStatus'
import { backupCoverageState, missingVaultRoute } from '@/lib/backupVault.mjs'
import { formatSystemDateTime } from '@/lib/dateTime.mjs'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const props = defineProps({ roomId: { type: String, required: true }, compact: Boolean })
const emit = defineEmits(['status', 'vault'])
const { locale, t } = useI18n()
const jobs = useSharedJobStatus()
const facts = ['localVerifiedAt', 'copyVerifiedAt', 'restoredAt', 'startedAt']
const coverage = ref(null)
const latestBackup = ref(null)
const unsupported = ref(false)
const open = ref(false)
const loading = ref(false)
const state = computed(() => backupCoverageState(coverage.value))
const attention = computed(() => ['empty', 'failed', 'behind', 'noCopy'].includes(state.value))
const label = computed(() => t(unsupported.value ? 'backupVault.unsupportedLabel' : 'backupVault.coverage.states.' + state.value))
let request

// Older servers have no summary. Only the workspace needs this fallback.
async function loadLegacyBackup(roomId, signal) {
  try {
    const result = await backupSetsV2API.list(roomId, { signal })
    if (signal.aborted || props.roomId !== roomId) return
    let latest = null, latestTime = 0
    for (const item of result?.items || []) {
      if ((item.roomId && item.roomId !== roomId) || (item.status && item.status !== 'verified') ||
          item.restorable === false || ['missing', 'corrupt'].includes(item.artifactState)) continue
      const time = Date.parse(item.createdAt || item.create_time)
      if (time > latestTime) {
        latest = item
        latestTime = time
      }
    }
    latestBackup.value = latest
  } catch {
    if (!signal.aborted && props.roomId === roomId) latestBackup.value = null
  }
}

async function refresh() {
  request?.abort()
  if (!props.roomId) return
  request = new AbortController()
  const { signal } = request
  loading.value = true
  try {
    const value = await backupVaultV2API.coverage(props.roomId, { signal })
    if (!signal.aborted) {
      coverage.value = value
      latestBackup.value = null
      unsupported.value = false
    }
  } catch (error) {
    if (!signal.aborted) {
      coverage.value = null
      unsupported.value = missingVaultRoute(error)
      if (props.compact && unsupported.value) void loadLegacyBackup(props.roomId, signal)
      else latestBackup.value = null
    }
  } finally {
    if (!signal.aborted) {
      loading.value = false
      emit('status', unsupported.value ? { unsupported: true } : coverage.value)
    }
  }
}

watch(() => props.roomId, () => {
  coverage.value = null
  latestBackup.value = null
  unsupported.value = false
  open.value = false
  emit('status', null)
  void refresh()
}, { immediate: true })
function relatedJobs(items = []) {
  return items.filter(job => (!job.roomId || job.roomId === props.roomId) && /^(backup[.-]|automation\.run)/.test(job.kind)).map(job => job.id)
}
watch(() => ({ active: relatedJobs(jobs?.activeJobs.value), done: relatedJobs(jobs?.recentProgressJobs?.value), room: props.roomId }), (next, previous) => {
  if (previous.room !== next.room || unsupported.value) return
  if (previous.active.some(id => !next.active.includes(id)) || next.done.some(id => !previous.done.includes(id))) void refresh()
})
onBeforeUnmount(() => request?.abort())
defineExpose({ refresh })
</script>

<template>
  <Dialog v-model:open="open">
    <slot :show="() => open = true" :label="label" :attention="attention" :coverage="coverage" :latestBackup="latestBackup">
      <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
        <button type="button" class="flex items-center gap-2 text-start hover:underline" @click="open = true">
          <ShieldAlert v-if="attention" class="size-4 text-warning-foreground" />
          <ShieldCheck v-else class="size-4" />
          {{ t('backupVault.coverage.title') }} · {{ label }}
          <ChevronRight class="size-4 text-muted-foreground" />
        </button>
        <Button v-if="!unsupported" size="sm" variant="outline" @click="emit('vault')">{{ t(coverage?.configured ? 'backupVault.copies' : 'backupVault.configure') }}</Button>
      </div>
    </slot>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{{ t('backupVault.coverage.title') }}</DialogTitle>
        <DialogDescription>{{ t('backupVault.coverage.hint') }}</DialogDescription>
      </DialogHeader>
      <template v-if="coverage">
        <dl class="grid gap-3 text-sm">
          <div v-for="key in facts" :key="key" class="flex flex-wrap justify-between gap-2">
            <dt class="text-muted-foreground">{{ t('backupVault.coverage.' + key) }}</dt>
            <dd class="font-medium tabular-nums">
              {{ coverage[key] ? formatSystemDateTime(coverage[key], { locale, dateStyle: 'medium', timeStyle: 'short' }) : t('backupVault.coverage.noRecord') }}
            </dd>
          </div>
        </dl>
        <p class="text-sm">{{ t(!coverage.configured ? 'backupVault.unconfigured' : coverage.automatic ? 'backupVault.autoOn' : 'backupVault.autoOff') }}</p>
        <p v-if="coverage.lastError" class="break-words text-sm text-destructive">{{ coverage.lastError }}</p>
      </template>
      <p v-else class="text-sm text-muted-foreground">{{ unsupported ? t('backupVault.unsupported') : label }}</p>
      <DialogFooter>
        <Button variant="outline" :disabled="loading" @click="refresh"><RefreshCw :class="{ 'animate-spin': loading }" />{{ t('common.actions.refresh') }}</Button>
        <Button v-if="compact" as-child>
          <RouterLink :to="{ path: '/backups', query: { roomId } }">{{ t('backups.title') }}</RouterLink>
        </Button>
        <Button v-else-if="!unsupported" @click="emit('vault')">{{ t('backupVault.title') }}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
