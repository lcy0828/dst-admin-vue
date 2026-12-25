<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ChevronDown, RefreshCw } from '@lucide/vue'
import { playerSelfAPI } from '@/api/playerSelf'
import { playerSelfCommands } from '@/i18n/playerSelfMessages'
import { authAPI, roomsV2API, systemV2API } from '@/api/v2'
import { confirmAction, toast } from '@/lib/feedback'
import { isSelfDashboard, playerSelfAvailable, playerSelfChecks, reviewActions, reviewSucceeded, roomChoices, selectSelfRoom } from '@/lib/playerSelf.mjs'
import { formatSystemDateTime } from '@/lib/dateTime.mjs'
import { readWorkspaceSelection } from '@/lib/workspacePreferences.mjs'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import PlayerSelfRecords from '@/components/players/PlayerSelfRecords.vue'
import PlayerSelfChecks from '@/components/players/PlayerSelfChecks.vue'

const { t, te, tm, rt, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const mountedPath = route.fullPath
let requestedRoomId = route.query.roomId
const abort = new AbortController()
const active = () => !abort.signal.aborted && route.fullPath === mountedPath
const rooms = ref([])
const room = ref(null)
const dashboard = ref(null)
const settings = computed(() => dashboard.value?.settings)
const checks = computed(() => playerSelfChecks(dashboard.value))
const checkSummary = computed(() => checks.value && t('playerSelf.check.next.' + checks.value.step, {
  ...playerSelfCommands, page: t('ai.title'), tab: t('ai.connection'), toggle: t('ai.enabled'), profile: t('ai.profiles.panel-manage'),
  time: formatSystemDateTime(checks.value.report?.receivedAt, { locale: locale.value })
}))
const busy = ref(false)
const error = ref('')
const notice = ref('')

function fail(failure, write) {
  dashboard.value = null
  const key = 'playerSelf.errors.' + failure?.code
  error.value = t(te(key) ? key : write ? 'playerSelf.errors.write' : 'playerSelf.errors.read') + ' ' + t('playerSelf.reload')
}

async function readDashboard() {
  const result = await playerSelfAPI.dashboard(room.value.id, abort.signal)
  if (!isSelfDashboard(result)) throw new Error('Invalid self-service response')
  if (active()) dashboard.value = result
}

async function load() {
  if (busy.value || !active()) return
  busy.value = true
  error.value = notice.value = ''
  try {
    const [session, capabilities] = await Promise.all([authAPI.session(), systemV2API.capabilities()])
    if (!session.authenticated || session.user?.role !== 'owner' || !playerSelfAvailable(capabilities)) {
      rooms.value = []
      dashboard.value = null
      notice.value = t('playerSelf.unavailable')
      return
    }
    if (!active()) return
    const directory = await roomsV2API.controlPlaneList({ all: true })
    if (!active()) return
    rooms.value = roomChoices(directory.items ?? [])
    // Refresh must not silently move the controls to a different room.
    room.value = selectSelfRoom(rooms.value, requestedRoomId, readWorkspaceSelection().roomId)
    if (!room.value) {
      dashboard.value = null
      notice.value = t(rooms.value.length ? 'playerSelf.missingRoom' : 'playerSelf.noRoom')
      return
    }
    requestedRoomId = room.value.id
    await readDashboard()
  } catch (failure) {
    if (active()) fail(failure, false)
  } finally { busy.value = false }
}

// The layout keys this view by fullPath. Switching rooms resets every selection.
function selectRoom(roomId) {
  if (active() && !busy.value && rooms.value.some(item => item.id === roomId)) {
    return router.replace({ name: 'PlayerSelfService', query: { roomId } })
  }
}

async function submit(action, row, perform) {
  if (busy.value || !active() || !dashboard.value) return
  busy.value = true
  let confirmed = false
  try {
    if (action) {
      const key = action === 'approve' && row.verified !== true ? 'manual' : action
      try {
        await confirmAction(t('playerSelf.confirm.' + key, { room: room.value.name, player: row?.playerId }),
          t('playerSelf.title'), { confirmButtonText: t('playerSelf.actions.' + action), type: 'warning' })
      } catch { return }
    }
    if (!active()) return
    confirmed = await perform(room.value.id)
    if (!active()) return
    if (!confirmed) return fail(null, true)
    toast.success(t(row ? 'playerSelf.complete' : 'playerSelf.saved'))
    await readDashboard()
  } catch (failure) {
    if (active()) fail(failure, !confirmed)
  } finally { busy.value = false }
}

function configure(field, value) {
  const current = settings.value
  if (!current || !['enabled', 'selfOnly'].includes(field) || typeof value !== 'boolean' || value === current[field]) return
  const input = { ...current, [field]: value }
  const confirmation = field === 'enabled' && !value ? 'disable' : input.enabled && !input.selfOnly ? 'relax' : null
  return submit(confirmation, null, async roomId => {
    const result = await playerSelfAPI.configure(roomId, input)
    return result?.enabled === input.enabled && result.selfOnly === input.selfOnly && result.revision === current.revision + 1
  })
}

function act(row, action) {
  const current = dashboard.value
  if (!current) return
  if (action === 'revoke') {
    if (!current.bindings.includes(row)) return
  } else if (!current.applications.includes(row) || !reviewActions(row.status, current.settings.enabled).includes(action)) return
  return submit(action, row, async roomId => {
    const result = action === 'revoke'
      ? await playerSelfAPI.revoke(roomId, row.id)
      : await playerSelfAPI.review(roomId, row.id, action === 'approve' || action === 'checkPresent')
    return reviewSucceeded(row, action, result)
  })
}

onMounted(load)
onBeforeUnmount(() => abort.abort())
</script>

<template>
  <div class="grid min-w-0 gap-5 pb-16" :aria-busy="busy">
    <header class="flex min-w-0 flex-wrap items-start justify-between gap-3">
      <div>
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="text-2xl font-semibold">{{ t('playerSelf.title') }}</h1>
          <Badge variant="outline">{{ t('systemSettings.controllerScope') }}</Badge>
        </div>
        <p class="mt-1 text-sm text-muted-foreground">{{ t('playerSelf.description') }}</p>
      </div>
      <div class="flex min-w-0 max-w-full items-center gap-2">
        <Select v-if="rooms.length > 1 || (rooms.length && !room)" :model-value="room?.id" :disabled="busy" @update:model-value="selectRoom">
          <SelectTrigger class="min-w-0 max-w-xs" :aria-label="t('playerSelf.room')">
            <SelectValue :placeholder="t('playerSelf.room')" />
          </SelectTrigger>
          <SelectContent><SelectGroup>
            <SelectItem v-for="item in rooms" :key="item.id" :value="item.id">{{ item.name }}</SelectItem>
          </SelectGroup></SelectContent>
        </Select>
        <strong v-else-if="rooms.length && room" class="min-w-0 text-sm [overflow-wrap:anywhere]">{{ room.name }}</strong>
        <Button size="sm" variant="outline" :disabled="busy" @click="load">
          <Spinner v-if="busy" /><RefreshCw v-else />{{ t('common.actions.refresh') }}
        </Button>
      </div>
    </header>
    <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
    <p v-else-if="notice" role="status" class="text-sm text-muted-foreground">{{ notice }}</p>
    <template v-if="dashboard">
      <Card class="divide-y">
        <div v-for="field in ['enabled', 'selfOnly']" :key="field" class="flex items-center justify-between gap-4 p-4">
          <div class="space-y-1">
            <label :for="'self-' + field" class="font-medium">{{ t('playerSelf.' + field) }}</label>
            <template v-if="field === 'enabled' && !checks">
              <p class="text-muted-foreground">
                <RouterLink :to="{ name: 'AIAssistant', query: { tab: 'connection' } }" class="text-primary underline underline-offset-2">
                  {{ t('ai.title') }} → {{ t('ai.connection') }}
                </RouterLink>
                {{ t('playerSelf.setup', { toggle: t('ai.enabled'), profile: t('ai.profiles.panel-manage') }) }}
              </p>
              <p class="text-muted-foreground [overflow-wrap:anywhere]">{{ t('playerSelf.connector') }}</p>
            </template>
            <p v-if="field === 'selfOnly'" class="text-muted-foreground">{{ t(settings.enabled ? 'playerSelf.privacy' : 'playerSelf.privacyPaused') }}</p>
            <p v-if="field === 'selfOnly' && settings.enabled && !settings.selfOnly" class="font-medium">{{ t('playerSelf.privacyOff') }}</p>
            <p v-if="field === 'enabled' && !settings.enabled && (dashboard.bindings.length || dashboard.applications.length)"
              class="text-muted-foreground">{{ t('playerSelf.disabled') }}</p>
          </div>
          <Switch :id="'self-' + field" :model-value="settings[field]" :disabled="busy" @update:model-value="configure(field, $event)" />
        </div>
        <Collapsible v-if="checks" class="min-w-0 px-4 py-3">
          <CollapsibleTrigger class="group flex w-full items-center justify-between gap-2 text-left">
            <span class="min-w-0 space-y-1">
              <span class="flex flex-wrap items-center gap-2 font-medium">
                {{ t('playerSelf.check.title') }}
                <Badge :variant="checks.variant">{{ t('playerSelf.check.summary.' + checks.step) }}</Badge>
              </span>
              <span class="block text-muted-foreground [overflow-wrap:anywhere]">{{ checkSummary }}</span>
            </span>
            <ChevronDown class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent class="pt-3">
            <PlayerSelfChecks :checks="checks" :multiple="rooms.length > 1" />
          </CollapsibleContent>
        </Collapsible>
        <Collapsible class="px-4 py-3">
          <CollapsibleTrigger class="group flex w-full items-center justify-between gap-1 font-medium">
            {{ t('playerSelf.guide') }}<ChevronDown class="size-4 transition-transform group-data-[state=open]:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent class="space-y-3 pt-3">
            <ol class="list-decimal space-y-1 pl-5"><li v-for="(step, n) in tm('playerSelf.steps')" :key="n">{{ rt(step, playerSelfCommands) }}</li></ol>
            <p class="text-muted-foreground">{{ t('playerSelf.more') }}</p>
            <ul class="space-y-1"><li v-for="(line, n) in tm('playerSelf.commands')" :key="n">{{ rt(line, playerSelfCommands) }}</li></ul>
          </CollapsibleContent>
        </Collapsible>
      </Card>
      <PlayerSelfRecords :dashboard="dashboard" :busy="busy" @act="act" />
    </template>
  </div>
</template>
