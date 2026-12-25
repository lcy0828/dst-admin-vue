<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Blocks, Gamepad2, Megaphone, RefreshCw, Settings2 } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { automationV2API, gameNotificationsV2API, modUpdatesV2API } from '@/api/v2'
import { roomMaintenanceMessages } from '@/i18n/roomMaintenanceMessages'
import RoomMaintenanceHistory from '@/components/rooms/RoomMaintenanceHistory.vue'
import RoomRuntimeProtection from '@/components/rooms/RoomRuntimeProtection.vue'
import { formatSystemDateTime, systemTimeZone } from '@/lib/dateTime.mjs'
import {
  GAME_AUTO_UPDATE_SCHEDULES, buildModUpdatePolicyPayload,
  normalizeModUpdateDraft
} from '@/lib/roomAutoUpdateSupport.mjs'
import {
  checkedModOverview, checkNoticePolicy, readGameSchedule, saveGameSchedule, modHistory, modProgress, saveNoticePolicy, scheduledGameRuns
} from '@/lib/roomMaintenance.mjs'
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card'
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel, FieldDescription } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectGroup, SelectItem } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'

const props = defineProps({ roomId: { type: String, required: true } })
const emit = defineEmits(['updated'])
const { t, locale } = useI18n({ messages: roomMaintenanceMessages })
const loading = ref(true)
const saving = ref(false)
const game = ref(null)
const mods = ref(null)
const notice = ref(null)
const runs = ref(null)
const editing = ref('')
const draft = ref({})
const error = ref('')
const modPolicy = computed(() => normalizeModUpdateDraft(mods.value?.policy))
const state = computed(() => mods.value?.state)
const progress = computed(() => modProgress(state.value))
const history = computed(() => modHistory(state.value))
const zone = systemTimeZone()
const formatTime = value => formatSystemDateTime(value, { locale: locale.value, dateStyle: 'short', timeStyle: 'short' })
const interval = value => t('minutes', { count: value })
defineExpose({ saving })

let sequence = 0
async function load() {
  const request = ++sequence
  const id = props.roomId
  loading.value = true
  editing.value = ''
  saving.value = false
  // A missing history or notification endpoint on an older installation
  // must not disable the remaining cards or imply that a policy is off.
  const gameRead = readGameSchedule(id, automationV2API)
  const [schedule, overview, policy, recent] = await Promise.allSettled([
    gameRead,
    modUpdatesV2API.overview(id).then(result => checkedModOverview(id, result)),
    gameNotificationsV2API.policy(id).then(result => checkNoticePolicy(id, result)),
    gameRead.then(value => request === sequence ? scheduledGameRuns(id, automationV2API, value.tasks, () => request === sequence) : [])
  ])
  if (request !== sequence) return
  game.value = schedule.value
  mods.value = overview.value
  notice.value = policy.value
  runs.value = recent.value
  loading.value = false
}
watch(() => props.roomId, load, { immediate: true })
onBeforeUnmount(() => { sequence++ })

function edit(kind) {
  error.value = ''
  if (kind === 'game') {
    const { enabled, preset, schedule, timezone } = game.value
    draft.value = { enabled, preset, schedule, timezone: timezone || zone }
  } else {
    draft.value = { ...(kind === 'mods' ? modPolicy.value : notice.value) }
  }
  editing.value = kind
}

function setFrequency(preset) {
  draft.value.preset = preset
  draft.value.schedule = GAME_AUTO_UPDATE_SCHEDULES[preset] || game.value.schedule
  if (preset !== 'custom') draft.value.timezone = game.value.timezone || zone
}

async function saveGame(id, input, active) {
  if (game.value.issue) throw new Error(t(game.value.issue))
  if (!input.schedule.trim() || !input.timezone.trim()) throw new Error(t('invalidGame'))
  const outcome = await saveGameSchedule(id, automationV2API, game.value, { ...input, taskName: t('gameTaskName') }, active)
  if (!active()) return
  game.value = outcome.schedule
  runs.value = undefined
  editing.value = ''
  if (outcome.warning) toast.warning(t('gameReleases.autoUpdate.' + outcome.warning))
  else toast.success(t('saved'), { id: 'room-maintenance-saved', position: 'bottom-center', duration: 1800 })
  emit('updated')
  if (!outcome.schedule) return
  try {
    const history = await scheduledGameRuns(id, automationV2API, outcome.schedule.tasks, active)
    if (active()) runs.value = history
  } catch { /* The schedule is confirmed independently of optional history. */ }
}

async function saveMods(id, input) {
  // A draft field the current mode hides should never block a pause or
  // overwrite the last saved choice when maintenance is re-enabled.
  if (input.mode === 'manual') input.checkIntervalMinutes = modPolicy.value.checkIntervalMinutes
  if (input.mode !== 'auto') input.emptyGraceSeconds = modPolicy.value.emptyGraceSeconds
  if (input.mode !== 'auto' && input.mode !== 'prepare') input.gameAnnouncement = modPolicy.value.gameAnnouncement
  const minutes = Number(input.checkIntervalMinutes)
  const grace = Number(input.emptyGraceSeconds)
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 1440 ||
      !Number.isInteger(grace) || grace < 30 || grace > 1800) throw new Error(t('invalid'))
  const payload = buildModUpdatePolicyPayload(input, mods.value.policy.revision)
  return checkedModOverview(id, await modUpdatesV2API.updatePolicy(id, payload))
}

async function save() {
  if (saving.value || loading.value || !editing.value) return
  const request = sequence
  const id = props.roomId
  const active = () => sequence === request && props.roomId === id
  const kind = editing.value
  const input = { ...draft.value }
  const destination = { mods, notice }[kind]
  saving.value = true
  error.value = ''
  try {
    let result
    if (kind === 'game') {
      await saveGame(id, input, active)
      return
    }
    if (kind === 'mods') result = await saveMods(id, input)
    else {
      input.countdownSeconds = input.enabled ? Number(input.countdownSeconds) : notice.value.countdownSeconds
      if (!Number.isInteger(input.countdownSeconds) || input.countdownSeconds < 10 || input.countdownSeconds > 600) {
        throw new Error(t('invalidNotice'))
      }
      result = await saveNoticePolicy(gameNotificationsV2API, id, notice.value, input, t('conflict'), active)
    }
    if (!active()) return
    destination.value = result
    editing.value = ''
    emit('updated')
    toast.success(t('saved'), { id: 'room-maintenance-saved', position: 'bottom-center', duration: 1800 })
  } catch (failure) {
    if (request === sequence) error.value = failure instanceof TypeError ? t('conflict') : failure.message || t('failed')
  } finally {
    if (request === sequence) saving.value = false
  }
}
</script>

<template>
  <section class="flex min-w-0 flex-col gap-4 pb-16">
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div class="flex min-w-0 flex-1 basis-64 flex-col gap-1">
        <h2 class="text-lg font-semibold">{{ t('title') }}</h2>
        <p class="text-sm text-muted-foreground">{{ t('description') }}</p>
      </div>
      <Button size="sm" variant="outline" :disabled="loading || saving" @click="load"><RefreshCw data-icon="inline-start" />{{ t('refresh') }}</Button>
    </header>
    <p v-if="loading" role="status" class="flex items-center gap-2 text-sm text-muted-foreground"><Spinner />{{ t('loading') }}</p>
    <div v-else class="grid min-w-0 gap-4 lg:grid-cols-2">
      <Card size="sm" class="min-w-0">
        <CardHeader>
          <CardTitle class="flex flex-wrap items-center gap-2">
            <Gamepad2 class="size-4" />{{ t('game') }}
            <Badge v-if="game" :variant="game.enabled ? 'success' : 'outline'">
              {{ t(game.enabled ? 'active' : game.issue === 'missingGroup' ? 'unknown' : game.configured ? 'paused' : 'manual') }}
            </Badge>
          </CardTitle>
          <CardDescription v-if="game?.enabled" class="wrap-anywhere">
            {{ game.multiple ? t('several', { count: game.tasks.length }) : game.preset === 'custom' ? t('custom') : t(game.preset) }}
            · {{ game.next ? t('next', { time: formatTime(game.next) }) : t('pending') }}
          </CardDescription>
        </CardHeader>
        <CardContent class="flex flex-1 flex-col gap-3">
          <p v-if="!game" class="text-destructive">{{ t('unavailable') }}</p>
          <p v-else-if="game.issue" class="text-sm">{{ t(game.issue) }}</p>
          <p v-else class="text-sm">{{ t('gameHelp') }}</p>
          <RoomMaintenanceHistory :room-id="roomId" :entries="runs" :unavailable="!runs" />
        </CardContent>
        <CardFooter class="flex flex-wrap gap-2">
          <Button v-if="game && !game.issue" size="sm" :disabled="saving" :aria-label="t('editGame')" @click="edit('game')"><Settings2 data-icon="inline-start" />{{ t('edit') }}</Button>
          <Button variant="outline" size="sm" as-child><RouterLink :to="{ path: '/cron/tasks', query: { roomId } }">{{ t('tasks') }}</RouterLink></Button>
          <Button variant="ghost" size="sm" as-child><RouterLink to="/servers/releases">{{ t('versions') }}</RouterLink></Button>
        </CardFooter>
      </Card>
      <Card size="sm" class="min-w-0">
        <CardHeader>
          <CardTitle class="flex flex-wrap items-center gap-2">
            <Blocks class="size-4" />{{ t('mods') }}
            <Badge v-if="mods" :variant="modPolicy.mode === 'auto' ? 'success' : 'outline'">{{ t(modPolicy.mode) }}</Badge>
          </CardTitle>
          <CardDescription v-if="mods?.policy.autoCheck">
            {{ interval(modPolicy.checkIntervalMinutes) }}
            · {{ state.nextCheckAt ? t('next', { time: formatTime(state.nextCheckAt) }) : t('pending') }}
          </CardDescription>
        </CardHeader>
        <CardContent class="flex flex-1 flex-col gap-3">
          <p v-if="!mods" class="text-destructive">{{ t('unavailable') }}</p>
          <template v-else>
            <div class="space-y-1 text-sm">
              <p v-if="progress" class="wrap-anywhere" :class="{ 'text-destructive': state.errorCode && progress !== 'results.presence_unknown' }">
                {{ progress.startsWith('mods.') ? $t(progress) : t(progress) }}
              </p>
              <p v-else-if="!state.availableModIds?.length">{{ t(modPolicy.mode + 'Description') }}</p>
              <p v-if="state.availableModIds?.length">{{ t('pendingMods', { count: state.availableModIds.length }) }}</p>
              <p v-if="modPolicy.mode === 'auto' && state.nextActionAt" class="text-xs text-muted-foreground">{{ t('recheck', { time: formatTime(state.nextActionAt) }) }}</p>
              <p v-if="state.lastCheckedAt" class="text-xs text-muted-foreground">{{ t('lastCheck', { time: formatTime(state.lastCheckedAt) }) }}</p>
            </div>
            <RoomMaintenanceHistory :room-id="roomId" :entries="history" />
          </template>
        </CardContent>
        <CardFooter class="flex flex-wrap gap-2">
          <Button v-if="mods" size="sm" :aria-label="t('editMods')" @click="edit('mods')"><Settings2 data-icon="inline-start" />{{ t('edit') }}</Button>
          <Button variant="outline" size="sm" as-child><RouterLink :to="{ path: '/mods', query: { roomId } }">{{ t('manageMods') }}</RouterLink></Button>
        </CardFooter>
      </Card>
      <Card size="sm" class="min-w-0 lg:col-span-2">
        <CardHeader>
          <CardTitle class="flex flex-wrap items-center gap-2">
            <Megaphone class="size-4" />{{ t('notice') }}
            <Badge v-if="notice" :variant="notice.enabled ? 'success' : 'outline'">{{ notice.enabled ? t('countdown', { seconds: notice.countdownSeconds }) : t('manual') }}</Badge>
          </CardTitle>
          <CardDescription :class="{ 'text-destructive': !notice }">{{ t(notice ? 'noticeHelp' : 'unavailable') }}</CardDescription>
        </CardHeader>
        <CardFooter class="flex flex-wrap gap-2">
          <Button v-if="notice" size="sm" :aria-label="t('editNotice')" @click="edit('notice')"><Settings2 data-icon="inline-start" />{{ t('edit') }}</Button>
          <Button variant="outline" size="sm" as-child><RouterLink :to="{ path: '/announcements', query: { roomId } }">{{ t('noticeHistory') }}</RouterLink></Button>
        </CardFooter>
      </Card>
    </div>
    <RoomRuntimeProtection :key="roomId" :room-id="roomId" />
    <Dialog :open="Boolean(editing)" @update:open="value => { if (!value && !saving) editing = '' }">
      <DialogContent v-if="editing" :show-close-button="!saving">
        <DialogHeader>
          <DialogTitle>{{ t(editing) }}</DialogTitle>
          <DialogDescription>{{ t(editing + 'Help') }}</DialogDescription>
        </DialogHeader>
        <FieldGroup v-if="editing === 'game'">
          <Field orientation="horizontal"><Switch id="maintenance-game-enabled" v-model="draft.enabled" :disabled="saving" /><FieldLabel for="maintenance-game-enabled">{{ t('enabled') }}</FieldLabel></Field>
          <Field>
            <FieldLabel for="maintenance-game-frequency">{{ t('frequency') }}</FieldLabel>
            <Select :model-value="draft.preset" :disabled="saving" @update:model-value="setFrequency">
              <SelectTrigger id="maintenance-game-frequency"><SelectValue /></SelectTrigger>
              <SelectContent><SelectGroup><SelectItem v-for="value in ['every15', 'every30', 'hourly', 'custom']" :key="value" :value="value">{{ t(value) }}</SelectItem></SelectGroup></SelectContent>
            </Select>
          </Field>
          <template v-if="draft.preset === 'custom'">
            <Field><FieldLabel for="maintenance-game-cron">{{ t('cron') }}</FieldLabel><Input id="maintenance-game-cron" v-model="draft.schedule" :disabled="saving" /><FieldDescription>{{ t('cronHelp') }}</FieldDescription></Field>
            <Field><FieldLabel for="maintenance-game-zone">{{ t('timezone') }}</FieldLabel><Input id="maintenance-game-zone" v-model="draft.timezone" :disabled="saving" /></Field>
          </template>
        </FieldGroup>
        <FieldGroup v-else-if="editing === 'mods'">
          <Field>
            <FieldLabel for="maintenance-mods-mode">{{ t('modeTitle') }}</FieldLabel>
            <Select v-model="draft.mode" :disabled="saving">
              <SelectTrigger id="maintenance-mods-mode"><SelectValue /></SelectTrigger>
              <SelectContent><SelectGroup>
                <SelectItem v-for="value in ['manual', 'notify', 'auto']" :key="value" :value="value">{{ t(value) }}</SelectItem>
                <SelectItem v-if="modPolicy.mode === 'prepare'" value="prepare">{{ t('prepare') }}</SelectItem>
              </SelectGroup></SelectContent>
            </Select>
            <FieldDescription>{{ t(draft.mode + 'Description') }}</FieldDescription>
          </Field>
          <Field v-if="draft.mode !== 'manual'"><FieldLabel for="maintenance-mods-interval">{{ t('interval') }}</FieldLabel><Input id="maintenance-mods-interval" v-model="draft.checkIntervalMinutes" type="number" min="5" max="1440" :disabled="saving" /></Field>
          <Field v-if="draft.mode === 'auto'"><FieldLabel for="maintenance-mods-grace">{{ t('grace') }}</FieldLabel><Input id="maintenance-mods-grace" v-model="draft.emptyGraceSeconds" type="number" min="30" max="1800" :disabled="saving" /></Field>
          <Field v-if="draft.mode === 'auto' || draft.mode === 'prepare'" orientation="horizontal"><Switch id="maintenance-mods-announce" v-model="draft.gameAnnouncement" :disabled="saving" /><FieldLabel for="maintenance-mods-announce">{{ t('announce') }}</FieldLabel></Field>
        </FieldGroup>
        <FieldGroup v-else>
          <Field orientation="horizontal"><Switch id="maintenance-notice-enabled" v-model="draft.enabled" :disabled="saving" /><FieldLabel for="maintenance-notice-enabled">{{ t('noticeEnabled') }}</FieldLabel></Field>
          <Field v-if="draft.enabled">
            <FieldLabel for="maintenance-notice-seconds">{{ t('seconds') }}</FieldLabel>
            <Input id="maintenance-notice-seconds" v-model="draft.countdownSeconds" type="number" min="10" max="600" :disabled="saving" />
          </Field>
          <FieldDescription>{{ t('noticeDetail') }}</FieldDescription>
        </FieldGroup>
        <Alert v-if="error" variant="destructive"><AlertTitle>{{ t('failed') }}</AlertTitle><AlertDescription>{{ error }}</AlertDescription></Alert>
        <DialogFooter>
          <Button variant="outline" :disabled="saving" @click="editing = ''">{{ $t('common.actions.cancel') }}</Button>
          <Button :disabled="saving || (editing === 'game' && !game.configured && !draft.enabled)" @click="save">
            <Spinner v-if="saving" data-icon="inline-start" />{{ t('save') }}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>
</template>
