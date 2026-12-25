<script setup>
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { roomsV2API } from '@/api/v2'
import { preferredRoomId } from '@/lib/pageScope.mjs'
import { labeledRooms } from '@/lib/roomChoices.mjs'
import { roomMaintenanceMessages } from '@/i18n/roomMaintenanceMessages'
import RoomScopeSelect from '@/components/layout/RoomScopeSelect.vue'
import RoomMaintenancePanel from '@/components/RoomMaintenancePanel.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

const route = useRoute()
const router = useRouter()
const { t } = useI18n({ messages: roomMaintenanceMessages })
const panel = ref(null)
const rooms = ref([])
const roomId = ref('')
const loading = ref(true)
const error = ref('')

async function loadRooms() {
  error.value = ''
  loading.value = true
  try {
    const response = await roomsV2API.list()
    rooms.value = labeledRooms(response.items || [])
    const requested = route.query.roomId
    roomId.value = requested === undefined
      ? preferredRoomId(rooms.value)
      : rooms.value.find(room => room.id === requested)?.id || ''
  } catch (failure) {
    error.value = failure.message || t('unavailable')
  } finally {
    loading.value = false
  }
}

// MainLayout keys this page by full path and machine scope. Each room gets
// fresh controls, even when the previous room still has a read in flight.
function selectRoom(id) {
  if (panel.value?.saving || !rooms.value.some(room => room.id === id)) return
  router.replace({ name: 'RoomMaintenance', query: { ...route.query, roomId: id } })
}
onMounted(loadRooms)
</script>

<template>
  <div class="flex min-w-0 flex-col gap-4">
    <RoomScopeSelect :model-value="roomId" :rooms="rooms" :loading="loading" :disabled="panel?.saving" @update:model-value="selectRoom" />
    <h1 class="text-2xl font-semibold tracking-normal">{{ $t('rooms.settings.automaticMaintenance') }}</h1>
    <Spinner v-if="loading" />
    <Alert v-else-if="error" variant="destructive">
      <AlertTitle>{{ t('unavailable') }}</AlertTitle>
      <AlertDescription>{{ error }}<Button size="sm" variant="outline" @click="loadRooms">{{ $t('common.actions.retry') }}</Button></AlertDescription>
    </Alert>
    <RoomMaintenancePanel v-else-if="roomId" :key="roomId" ref="panel" :room-id="roomId" />
    <div v-else class="space-y-3">
      <p class="text-sm text-muted-foreground">{{ t(rooms.length ? 'missingRoom' : 'emptyRooms') }}</p>
      <Button v-if="!rooms.length" variant="outline" @click="router.push('/rooms/settings')">{{ $t('rooms.list.create') }}</Button>
    </div>
  </div>
</template>
