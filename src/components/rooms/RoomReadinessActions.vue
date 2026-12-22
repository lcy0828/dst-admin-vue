<script setup>
import { defineAsyncComponent, ref, watch } from 'vue'
import { Stethoscope, UserRoundPlus } from '@lucide/vue'
import { Button } from '@/components/ui/button'

const RoomReadinessDialog = defineAsyncComponent(() => import('./RoomReadinessDialog.vue'))
const RoomShareDialog = defineAsyncComponent(() => import('@/views/rooms/RoomShareDialog.vue'))
const props = defineProps({
  roomId: { type: String, required: true },
  roomName: { type: String, default: '' },
  invite: Boolean,
  disabled: Boolean
})
defineEmits(['navigate'])
const active = ref('')
watch(() => props.roomId, () => { active.value = '' })
</script>

<template>
  <div class="flex min-w-0 flex-wrap items-center gap-2">
    <Button type="button" variant="outline" size="sm" aria-haspopup="dialog"
      :disabled="disabled || !roomId" @click="active = 'check'">
      <Stethoscope data-icon="inline-start" />
      {{ $t('roomReadiness.title') }}
    </Button>
    <Button v-if="invite" type="button" variant="outline" size="sm" aria-haspopup="dialog"
      :disabled="disabled || !roomId" @click="active = 'share'">
      <UserRoundPlus data-icon="inline-start" />
      {{ $t('roomShare.title') }}
    </Button>
    <RoomReadinessDialog v-if="active === 'check'" :key="roomId" :room-id="roomId" :room-name="roomName"
      @navigate="$emit('navigate', $event)" @close="active = ''" @share="active = 'share'" />
    <RoomShareDialog v-else-if="active === 'share'" :key="roomId" :room-id="roomId" :room-name="roomName"
      @close="active = ''" />
  </div>
</template>
