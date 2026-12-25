<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RefreshCw, ShieldCheck } from '@lucide/vue'
import { managementAPI } from '@/api/v2'
import { hasWorldSample, roomActions, roomOperation } from '@/lib/memberOperations.mjs'
import { worldStatusLabel, worldStatusVariant } from '@/lib/worldRuntimeStatus.mjs'
import { translateWorldStateValue } from '@/i18n/worldStateMessages'
import { formatSystemDateTime } from '@/lib/dateTime.mjs'
import { confirmAction } from '@/lib/feedback'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Spinner } from '@/components/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useMemberOperation } from './useMemberOperation'
import MemberPlayers from './MemberPlayers.vue'

const RoomChatPanel = defineAsyncComponent(() => import('@/components/RoomChatPanel.vue'))
const RoomReadinessDialog = defineAsyncComponent(() => import('@/components/rooms/RoomReadinessDialog.vue'))
const props = defineProps({ room: { type: Object, required: true }, permissions: { type: Array, required: true } })
const { t, te, locale } = useI18n()
const worlds = ref([])
const loading = ref(false)
const loadError = ref('')
const readiness = ref(false)
const showPlayers = computed(() => props.permissions.includes('players.view'))
const showChat = computed(() => props.permissions.includes('chat.view'))
const tab = ref(showPlayers.value ? 'players' : 'chat')
const players = ref(null)
const actions = computed(() => Object.keys(roomActions).filter(key => props.permissions.includes(roomActions[key])))
const controller = new AbortController()
const { signal } = controller
const { busy, receipt, state, canCheck, pending, operation, error, check, submit } = useMemberOperation(() => {
  loadWorlds()
  players.value?.refresh()
})

async function loadWorlds() {
  if (loading.value || signal.aborted) return
  loading.value = true
  loadError.value = ''
  const args = { path: { roomId: props.room.id } }
  const [list, snapshots] = await Promise.allSettled([
    managementAPI('listRoomWorlds', args, { signal }),
    managementAPI('listWorldStates', args, { signal })
  ])
  if (signal.aborted) return
  const states = new Map(snapshots.value?.items?.map(item => [item.worldId, item]))
  worlds.value = (list.value?.items || []).map(world => ({ ...world, snapshot: states.get(world.id) }))
  loadError.value = list.reason?.message || snapshots.reason?.message || ''
  loading.value = false
}

function describe(snapshot) {
  return [
    Number.isFinite(snapshot.cycles) ? t('servers.workspace.worlds.dayValue', { count: snapshot.cycles + 1 }) : '',
    snapshot.season && translateWorldStateValue(t, te, 'seasons', snapshot.season),
    snapshot.phase && translateWorldStateValue(t, te, 'phases', snapshot.phase)
  ].filter(Boolean).join(' · ')
}

async function run(action) {
  if (!actions.value.includes(action)) return
  if (action === 'stop' || action === 'restart') {
    const title = t('team.actions.' + action)
    try {
      await confirmAction(t('team.confirm.' + action, { name: props.room.displayName || props.room.name }), title, { confirmButtonText: title, type: 'warning' })
    } catch { return }
  }
  if (!signal.aborted) submit(action, roomOperation(props.room.id, action))
}
onMounted(loadWorlds)
onBeforeUnmount(() => controller.abort())
</script>

<template>
  <section class="grid min-w-0 gap-3">
    <div class="flex flex-wrap items-center gap-2">
      <h2 class="mr-auto text-base font-semibold">{{ t('team.worlds') }}</h2>
      <Button v-if="permissions.includes('room.check')" variant="outline" size="sm" @click="readiness = true">
        <ShieldCheck />{{ t('team.actions.checkRoomReadiness') }}
      </Button>
      <Button variant="outline" size="sm" :disabled="loading" @click="loadWorlds">
        <Spinner v-if="loading" /><RefreshCw v-else />{{ t('common.actions.refresh') }}
      </Button>
    </div>
    <p v-if="loadError" role="alert" class="text-sm text-destructive">{{ loadError }}</p>
    <div v-if="worlds.length" class="grid min-w-0 gap-3 sm:grid-cols-2">
      <Card v-for="world in worlds" :key="world.id" class="min-w-0 gap-1 p-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <strong class="break-all">{{ world.name || world.id }}</strong>
          <Badge :variant="worldStatusVariant(world)">{{ worldStatusLabel(world, t) }}</Badge>
        </div>
        <template v-if="hasWorldSample(world.snapshot)">
          <p class="text-sm">{{ describe(world.snapshot) }}</p>
          <p class="text-xs text-muted-foreground">
            <span v-if="!['live', 'paused'].includes(world.snapshot.freshness)">{{ t('team.stale') }} · </span>
            <span v-if="world.snapshot.observedAt">{{ t('team.sample', { time: formatSystemDateTime(world.snapshot.observedAt, { locale }) }) }}</span>
          </p>
        </template>
        <p v-else class="text-xs text-muted-foreground">{{ t('team.noSample') }}</p>
      </Card>
    </div>
    <p v-else-if="!loading && !loadError" class="text-sm text-muted-foreground">{{ t('team.noWorlds') }}</p>
    <div v-if="actions.length" class="flex flex-wrap gap-2">
      <Button v-for="key in actions" :key="key" size="sm" variant="outline" :disabled="busy || pending" @click="run(key)">
        {{ t('team.actions.' + key) }}
      </Button>
    </div>
    <Card v-if="operation" role="status" class="min-w-0 gap-1 p-3 text-sm">
      <div class="flex flex-wrap items-center gap-2">
        <strong>{{ t('team.actions.' + operation) }}</strong>
        <Spinner v-if="busy" />
        <span v-if="receipt">{{ t('team.result.' + state) }}</span>
        <Button v-if="canCheck" size="sm" variant="outline" :disabled="busy" @click="check">{{ t('team.checkResult') }}</Button>
      </div>
      <p v-if="error" class="text-destructive">{{ error }}</p>
      <p v-if="state === 'failedGrant' && receipt.mayHaveExecuted">{{ t('team.result.possibleGrant') }}</p>
      <p v-if="state === 'granted'">{{ t('team.granted', { name: locale === 'en-US' ? receipt.prefab : receipt.name || receipt.prefab, count: receipt.granted }) }}</p>
      <p v-if="receipt && state === 'unknown'">{{ t('team.unknownHint') }}</p>
      <p v-if="receipt?.id || receipt?.runId" class="break-all text-xs text-muted-foreground">{{ t('team.jobId') }} · {{ receipt.id || receipt.runId }}</p>
    </Card>
  </section>
  <Tabs v-if="showPlayers || showChat" v-model="tab" class="min-w-0 gap-3">
    <TabsList variant="line">
      <TabsTrigger v-if="showPlayers" value="players">{{ t('team.players') }}</TabsTrigger>
      <TabsTrigger v-if="showChat" value="chat">{{ t('team.chat') }}</TabsTrigger>
    </TabsList>
    <TabsContent v-if="showPlayers && tab === 'players'" value="players" class="min-w-0">
      <MemberPlayers ref="players" :room="room" :permissions="permissions" :disabled="busy || pending" @submit="submit" />
    </TabsContent>
    <TabsContent v-if="showChat && tab === 'chat'" value="chat" class="min-w-0">
      <RoomChatPanel :room-id="room.id" :worlds="worlds" read-only />
    </TabsContent>
  </Tabs>
  <RoomReadinessDialog v-if="readiness" :room-id="room.id" :room-name="room.displayName || room.name" read-only @close="readiness = false" />
</template>
