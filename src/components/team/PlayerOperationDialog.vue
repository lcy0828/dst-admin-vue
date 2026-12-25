<script setup>
import { computed, onMounted, reactive, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { loadGrantItems } from '@/api/inventoryNames'
import { PLAYER_BAN_DURATION_IDS, playerBanDurationLabel } from '@/i18n/playerMessages'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

const props = defineProps({
  room: { type: Object, required: true }, player: { type: Object, required: true }, action: { type: String, required: true }
})
const emit = defineEmits(['close', 'confirm'])
const { t, locale } = useI18n()
const form = reactive({ item: '', count: 1, reason: '', duration: '1d', mode: '' })
const items = shallowRef([])
const suggestions = computed(() => {
  const query = form.item.trim().toLowerCase()
  if (!query) return []
  return items.value.filter(item => [item.zh, item.en, item.id].some(text => text?.toLowerCase().includes(query))).slice(0, 6)
})
onMounted(async () => {
  if (props.action !== 'giveRoomPlayerItem') return
  try { items.value = await loadGrantItems() } catch { /* Manual entry still works. */ }
})
const mode = computed(() => ['setRoomPlayerCreativeMode', 'setRoomPlayerGodMode'].includes(props.action))
const ready = computed(() => {
  if (mode.value) return ['enable', 'disable'].includes(form.mode)
  if (props.action === 'banRoomPlayer') return !!form.reason.trim() && PLAYER_BAN_DURATION_IDS.includes(form.duration)
  if (props.action === 'giveRoomPlayerItem') return !!form.item.trim() && Number.isInteger(Number(form.count)) && form.count >= 1 && form.count <= 400
  return true
})
</script>

<template>
  <Dialog open @update:open="open => !open && emit('close')">
    <DialogContent>
      <DialogHeader class="pr-6">
        <DialogTitle>{{ t('team.actions.' + action) }}</DialogTitle>
        <DialogDescription class="[overflow-wrap:anywhere]">{{ t('team.target', { room: room.displayName || room.name, name: player.name || player.id, id: player.id }) }}</DialogDescription>
      </DialogHeader>
      <form class="grid min-w-0 gap-3" @submit.prevent="ready && emit('confirm', { ...form, enabled: form.mode === 'enable' })">
        <template v-if="mode">
          <FieldLabel id="mode-label">{{ t('team.chooseMode') }}</FieldLabel>
          <ToggleGroup v-model="form.mode" type="single" variant="outline" aria-labelledby="mode-label">
            <ToggleGroupItem value="enable">{{ t('common.actions.enable') }}</ToggleGroupItem>
            <ToggleGroupItem value="disable">{{ t('common.actions.disable') }}</ToggleGroupItem>
          </ToggleGroup>
        </template>
        <template v-else-if="action === 'giveRoomPlayerItem'">
          <FieldLabel for="grant-item">{{ t('team.item') }}</FieldLabel>
          <Input id="grant-item" v-model="form.item" required maxlength="100" autocomplete="off" />
          <div v-if="suggestions.length && !suggestions.some(item => item.id === form.item)" class="flex flex-wrap gap-1">
            <Button v-for="item in suggestions" :key="item.id" size="sm" variant="outline" type="button" @click="form.item = item.id">
              {{ locale === 'en-US' ? item.en : item.zh }} · {{ item.id }}
            </Button>
          </div>
          <FieldLabel for="grant-count">{{ t('team.count') }}</FieldLabel>
          <Input id="grant-count" v-model="form.count" type="number" required min="1" max="400" step="1" />
        </template>
        <template v-else-if="action === 'banRoomPlayer'">
          <FieldLabel for="ban-reason">{{ t('team.reason') }}</FieldLabel>
          <Input id="ban-reason" v-model="form.reason" required maxlength="300" />
          <FieldLabel for="ban-duration">{{ t('team.duration') }}</FieldLabel>
          <Select v-model="form.duration">
            <SelectTrigger id="ban-duration" class="w-full"><SelectValue /></SelectTrigger>
            <SelectContent><SelectGroup>
              <SelectItem v-for="id in PLAYER_BAN_DURATION_IDS" :key="id" :value="id">{{ playerBanDurationLabel(id, t) }}</SelectItem>
            </SelectGroup></SelectContent>
          </Select>
        </template>
        <DialogFooter>
          <Button type="button" variant="outline" @click="emit('close')">{{ t('common.actions.cancel') }}</Button>
          <Button type="submit" :disabled="!ready" :variant="['banRoomPlayer', 'kickRoomPlayer'].includes(action) ? 'destructive' : 'default'">
            {{ t('common.actions.confirm') }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
