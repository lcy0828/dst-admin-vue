<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RefreshCw, Search } from '@lucide/vue'
import { managementAPI } from '@/api/v2'
import { playerActions, playerOperation } from '@/lib/memberOperations.mjs'
import { playerCharacterLabel, playerPresenceMeta } from '@/i18n/playerMessages'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import PlayerOperationDialog from './PlayerOperationDialog.vue'

const PlayerInventoryDialog = defineAsyncComponent(() => import('@/components/players/PlayerInventoryDialog.vue'))
const props = defineProps({ room: { type: Object, required: true }, permissions: { type: Array, required: true }, disabled: Boolean })
const emit = defineEmits(['submit'])
const { t } = useI18n()
const draft = ref('')
const result = ref(null)
const loading = ref(false)
const error = ref('')
const inventory = ref(null)
const selected = ref(null)
const limit = 25
const controller = new AbortController()
const { signal } = controller

const rows = computed(() => (result.value?.items || []).map(item => {
  const player = { ...item, roomId: props.room.id }
  const status = player.presenceStatus === 'stale' || (player.online && player.presenceStatus !== 'live')
    ? 'stale' : player.online ? 'online' : 'offline'
  return {
    player,
    badge: playerPresenceMeta({ status, gameplay_state: player.gameplayState, history_only: player.historical }, t),
    actions: playerActions(player, props.permissions)
  }
}))

async function load(offset = 0, query = draft.value.trim()) {
  if (loading.value || signal.aborted) return
  loading.value = true
  error.value = ''
  try {
    const response = await managementAPI('listRoomPlayers', {
      path: { roomId: props.room.id }, query: { scope: 'current', includeAccessLists: false, query, limit, offset }
    }, { signal })
    if (!signal.aborted) result.value = {
      ...response, offset, query, items: (response.items || []).filter(item => !item.roomId || item.roomId === props.room.id)
    }
  } catch (failure) {
    if (!signal.aborted) {
      error.value = failure.message
      result.value = null
    }
  } finally { loading.value = false }
}

function choose(player, action) {
  if (action === 'getRoomPlayerInventory') inventory.value = player
  else selected.value = { player, action }
}

function confirm(options) {
  if (!selected.value) return
  const { action, player } = selected.value
  selected.value = null
  if (props.disabled || signal.aborted || !playerActions(player, props.permissions).includes(action)) return
  emit('submit', action, playerOperation(props.room, player, action, options))
}
defineExpose({ refresh: () => load(result.value?.offset, result.value?.query) })
onMounted(() => load())
onBeforeUnmount(() => controller.abort())
</script>

<template>
  <div class="grid min-w-0 gap-3">
    <form class="flex min-w-0 gap-2" @submit.prevent="load()">
      <Input v-model="draft" :disabled="loading" maxlength="100" class="max-w-md min-w-0" :aria-label="t('team.playerSearch')" :placeholder="t('team.playerSearch')" />
      <Button type="submit" variant="outline" :disabled="loading">
        <Spinner v-if="loading" /><Search v-else-if="draft.trim()" /><RefreshCw v-else />{{ t(draft.trim() ? 'common.actions.search' : 'common.actions.refresh') }}
      </Button>
    </form>
    <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
    <template v-if="result">
      <p v-if="result.warnings?.length || result.staleOnline" class="text-sm text-muted-foreground">{{ t('team.stalePlayers') }}</p>
      <Card v-if="rows.length" class="divide-y">
        <article v-for="{ player, badge, actions } in rows" :key="player.id" class="grid min-w-0 gap-3 p-4">
          <div class="flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
            <strong>{{ player.name || player.id }}</strong>
            <Badge :variant="badge.variant">{{ badge.label }}</Badge>
            <span v-if="player.prefab">{{ playerCharacterLabel(player.prefab, t) }}</span>
            <span v-if="player.worldName">{{ player.worldName }}</span>
            <span class="text-xs text-muted-foreground sm:ml-auto">{{ player.id }}</span>
          </div>
          <div v-if="actions.length" class="flex flex-wrap gap-2">
            <Button v-for="action in actions" :key="action" size="sm" variant="outline" :disabled="loading || disabled" @click="choose(player, action)">
              {{ t('team.actions.' + action) }}
            </Button>
          </div>
        </article>
      </Card>
      <p v-else class="text-sm text-muted-foreground">{{ t('team.noPlayers') }}</p>
      <div v-if="result.total > limit" class="flex flex-wrap items-center justify-end gap-2">
        <span class="mr-auto text-sm text-muted-foreground">{{ t('team.total', { total: result.total }) }}</span>
        <Button variant="outline" size="sm" :disabled="loading || result.offset === 0" @click="load(result.offset - limit, result.query)">{{ t('team.previous') }}</Button>
        <Button variant="outline" size="sm" :disabled="loading || result.offset + limit >= result.total" @click="load(result.offset + limit, result.query)">{{ t('team.next') }}</Button>
      </div>
    </template>
    <PlayerInventoryDialog v-if="inventory" open hide-artwork :player="inventory" @update:open="open => !open && (inventory = null)" />
    <PlayerOperationDialog v-if="selected" :room="room" v-bind="selected" @close="selected = null" @confirm="confirm" />
  </div>
</template>
