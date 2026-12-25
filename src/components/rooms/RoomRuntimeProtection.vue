<script setup>
import { computed, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, CircleAlert, RefreshCw } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { roomsV2API } from '@/api/v2'
import { useSharedJobStatus } from '@/composables/useGlobalJobStatus'
import { protectionSwitches, useRoomRuntimeProtection } from '@/composables/useRoomRuntimeProtection'
import { roomRuntimeProtectionMessages } from '@/i18n/roomRuntimeProtectionMessages'
import { formatSystemDateTime } from '@/lib/dateTime.mjs'
import { isWorldConsoleUnresponsive } from '@/lib/worldRuntimeStatus.mjs'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Field, FieldContent, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'

const props = defineProps({
  roomId: { type: String, required: true },
  compact: Boolean,
  worlds: { type: Array, default: () => [] }
})
const { t, te, locale } = useI18n({ messages: roomRuntimeProtectionMessages })
const { snapshot, loading, saving, error, conflict, save, refresh, refreshInBackground } =
  useRoomRuntimeProtection(toRef(props, 'roomId'), roomsV2API)
const jobs = useSharedJobStatus()
const formatTime = value => formatSystemDateTime(value, { locale: locale.value, dateStyle: 'short', timeStyle: 'medium' })
const variants = {
  idle: 'outline', watching: 'secondary', pending: 'warning', recovering: 'info',
  recovered: 'success', blocked: 'warning', exhausted: 'destructive'
}

async function toggle(key, value) {
  if (await save(key, value)) toast.success(t('saved'), { id: 'room-maintenance-saved', position: 'bottom-center', duration: 1800 })
}

const worldRows = computed(() => (snapshot.value?.worlds || []).map(world => {
  const state = Object.hasOwn(variants, world.state) ? world.state : 'unknown'
  const reason = world.reason || (state === 'exhausted' ? 'attempts_exhausted' : '')
  const explanation = (locale.value === 'zh-CN' && state === 'blocked' && world.message) ||
    (reason && te(`reasons.${reason}`) ? t(`reasons.${reason}`) : world.message)
  return {
    ...world,
    name: world.worldName || t('worldFallback'),
    stateLabel: t(`states.${state}`),
    variant: variants[state] || 'outline',
    explanation: ['idle', 'watching', 'recovered'].includes(state) ? '' : explanation
  }
}))
const alerts = computed(() => (snapshot.value?.alertsActive || []).map(alert => {
  const world = worldRows.value.find(row => row.worldId === alert.worldId)
  const key = `notices.${alert.code}`
  const message = (locale.value === 'zh-CN' && alert.message) || (te(key) ? t(key) : alert.message || t('notices.unknown'))
  return { ...alert, text: [world?.name, message].filter(Boolean).join(' · ') }
}))

// The workspace already highlights unresponsive worlds with a restart button.
const attention = computed(() => [
  ...worldRows.value.filter(row => ['blocked', 'exhausted'].includes(row.state))
    .map(row => [row.name, row.stateLabel, row.explanation].filter(Boolean).join(' · ')),
  ...alerts.value.filter(alert => alert.code !== 'unresponsive' ||
    !props.worlds.some(world => world.id === alert.worldId && isWorldConsoleUnresponsive(world)))
    .map(alert => alert.text)
])

// Reuse the shared job stream at recovery start and completion. Neither
// telemetry updates nor intermediate progress should cause extra reads.
function recoveryId(list) {
  return list?.find(job => job.kind === 'room.recover' && job.roomId === props.roomId)?.id
}
watch([
  () => props.roomId,
  () => JSON.stringify(props.worlds.map(world => [world.id, world.status, isWorldConsoleUnresponsive(world)])),
  () => recoveryId(jobs?.activeJobs?.value),
  () => recoveryId(jobs?.recentProgressJobs?.value)
], ([roomId], [previousRoom]) => {
  if (roomId === previousRoom) void refreshInBackground()
})
defineExpose({ refresh })
</script>

<template>
  <template v-if="compact">
    <Alert v-if="attention.length" class="mb-3" variant="destructive">
      <CircleAlert />
      <AlertTitle>{{ t('attention') }}</AlertTitle>
      <AlertDescription class="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <span v-if="error" class="min-w-0">{{ t('lastKnown') }}</span>
        <span class="min-w-0 wrap-anywhere">{{ attention[0] }}</span>
        <span v-if="attention.length > 1">{{ t('more', { count: attention.length - 1 }) }}</span>
        <RouterLink :to="{ path: '/rooms/settings', query: { id: roomId, tab: 'maintenance' } }">{{ t('details') }}</RouterLink>
      </AlertDescription>
    </Alert>
  </template>
  <Card v-else size="sm" class="min-w-0" :aria-busy="loading || Boolean(saving)">
    <CardHeader>
      <CardTitle>{{ t('title') }}</CardTitle>
      <CardDescription>{{ t('help') }}</CardDescription>
      <CardAction>
        <Button type="button" size="sm" variant="outline" :disabled="loading || Boolean(saving)" @click="refresh">
          <RefreshCw data-icon="inline-start" />{{ t('refresh') }}
        </Button>
      </CardAction>
    </CardHeader>
    <CardContent class="flex min-w-0 flex-col gap-4">
      <p v-if="loading && !snapshot" role="status" class="flex items-center gap-2 text-sm text-muted-foreground"><Spinner />{{ t('loading') }}</p>
      <Alert v-if="conflict">
        <CircleAlert />
        <AlertTitle>{{ t('changed') }}</AlertTitle>
      </Alert>
      <Alert v-if="error" :variant="error.key === 'unsupported' ? 'default' : 'destructive'">
        <AlertTitle>{{ t(error.key) }}</AlertTitle>
        <AlertDescription v-if="error.message">{{ error.message }}</AlertDescription>
      </Alert>
      <template v-if="snapshot">
        <div class="grid min-w-0 gap-5 xl:grid-cols-3">
          <Field v-for="key in protectionSwitches" :key="key" orientation="horizontal">
            <FieldContent>
              <FieldLabel :for="`protection-${key}`">{{ t(key) }}<Spinner v-if="saving === key" /></FieldLabel>
              <FieldDescription :id="`protection-${key}-hint`">{{ t(`${key}Hint`) }}</FieldDescription>
            </FieldContent>
            <Switch
              :id="`protection-${key}`"
              :aria-describedby="`protection-${key}-hint`"
              :model-value="snapshot[key]"
              :disabled="loading || Boolean(saving) || Boolean(error)"
              @update:model-value="toggle(key, $event)"
            />
          </Field>
        </div>
        <p v-if="snapshot.alerts" class="text-sm text-muted-foreground">
          {{ t('subscription') }}
          <RouterLink class="text-primary underline-offset-4 hover:underline" to="/system/settings?tab=notification">{{ t('channels') }}</RouterLink>
        </p>
        <Alert v-if="alerts.length" variant="destructive">
          <CircleAlert />
          <AlertTitle>{{ t('alertsActive') }}</AlertTitle>
          <AlertDescription>
            <ul class="space-y-1">
              <li v-for="alert in alerts" :key="`${alert.code}/${alert.worldId}`" class="flex flex-wrap items-baseline gap-x-2">
                <span class="min-w-0 wrap-anywhere">{{ alert.text }}</span>
                <span v-if="alert.since" class="text-xs text-muted-foreground">{{ t('since', { time: formatTime(alert.since) }) }}</span>
              </li>
            </ul>
          </AlertDescription>
        </Alert>
        <div v-if="worldRows.length && (snapshot.autoRecover || snapshot.restoreOnBoot || worldRows.some(row => row.state !== 'idle'))" class="border-t">
          <ul class="divide-y">
            <li v-for="row in worldRows" :key="row.worldId" class="flex min-w-0 flex-col gap-1 py-2">
              <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <span class="min-w-0 font-medium wrap-anywhere">{{ row.name }}</span>
                <Badge :variant="row.variant">{{ row.stateLabel }}</Badge>
                <span v-if="row.attempts > 0" class="text-sm">{{ t('attempts', { count: row.attempts }) }}</span>
                <span v-if="row.lastIncidentAt" class="text-xs text-muted-foreground">{{ t('incident', { time: formatTime(row.lastIncidentAt) }) }}</span>
                <span v-if="row.nextAttemptAt" class="text-xs">{{ t('next', { time: formatTime(row.nextAttemptAt) }) }}</span>
              </div>
              <p v-if="row.explanation" class="text-sm wrap-anywhere">{{ row.explanation }}</p>
              <Collapsible v-if="row.firstError" :key="row.lastIncidentAt" class="min-w-0">
                <CollapsibleTrigger as-child>
                  <Button size="xs" variant="ghost" type="button" class="group text-muted-foreground">
                    <ChevronDown data-icon="inline-start" class="group-aria-expanded:rotate-180" />{{ t('firstError') }}
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <pre class="mt-2 max-h-40 overflow-auto rounded bg-muted p-2 text-xs whitespace-pre-wrap wrap-anywhere">{{ row.firstError }}</pre>
                </CollapsibleContent>
              </Collapsible>
            </li>
          </ul>
          <p v-if="worldRows.some(row => row.attempts > 0)" class="text-xs text-muted-foreground">{{ t('reset') }}</p>
        </div>
      </template>
    </CardContent>
  </Card>
</template>
