<script setup>
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { teamAPI } from '@/api/team'
import { accountErrors } from '@/lib/initialSetup.mjs'
import { memberPayload, roleDefaults, validGrants } from '@/lib/team.mjs'
import RolePermissions from './RolePermissions.vue'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'

const props = defineProps({ member: { type: Object, required: true }, rooms: { type: Array, required: true }, catalog: { type: Object, required: true } })
const emit = defineEmits(['saved', 'close'])
const { t } = useI18n()
const busy = ref(false)
const error = ref('')
const form = reactive({
  username: '', password: '', confirmPassword: '', role: 'viewer', ...props.member,
  roomIds: props.member.id ? [...(props.member.roomIds || [])] : (props.rooms.length === 1 ? [props.rooms[0].id] : []),
  permissions: props.member.id ? [...props.member.permissions] : roleDefaults(props.catalog, 'viewer')
})
const reset = ref(!form.id)
const policy = props.catalog.passwordPolicy || {}
const available = new Set(props.rooms.map(room => room.id))
const unavailable = computed(() => form.roomIds.filter(id => !available.has(id)))
const canSave = computed(() => !busy.value && form.username.trim() && !unavailable.value.length && validGrants(form))
function changeRoom(id, checked) {
  form.roomIds = checked ? [...new Set([...form.roomIds, id])] : form.roomIds.filter(other => other !== id)
}

async function save() {
  if (!canSave.value) return
  error.value = ''
  if (reset.value) {
    const invalid = Object.values(accountErrors(form, policy))[0]
    if (invalid) {
      error.value = t('setup.validation.' + invalid, { min: policy.minimumLength || 6 })
      return
    }
  }
  busy.value = true
  try {
    await teamAPI.save(form.id, memberPayload({ ...form, password: reset.value ? form.password : '' }))
    toast.success(t('team.saved'))
    emit('saved')
  } catch (failure) {
    error.value = failure.message
  } finally {
    busy.value = false
    form.password = ''
    form.confirmPassword = ''
  }
}
</script>

<template>
  <Dialog open @update:open="open => !open && !busy && emit('close')">
    <DialogContent class="sm:max-w-xl" :show-close-button="!busy">
      <DialogHeader class="pr-6">
        <DialogTitle>{{ t(form.id ? 'team.edit' : 'team.add') }}</DialogTitle>
        <DialogDescription>{{ t(form.id ? 'team.editHint' : 'team.addHint') }}</DialogDescription>
      </DialogHeader>
      <form class="grid min-w-0 gap-5" @submit.prevent="save">
        <div class="grid gap-2">
          <FieldLabel for="member-name">{{ t('login.username') }}</FieldLabel>
          <Input id="member-name" v-model="form.username" :disabled="busy" required maxlength="128" autocomplete="off" />
        </div>
        <div v-if="form.id" class="flex flex-wrap gap-x-5 gap-y-3">
          <div class="flex items-center gap-2">
            <Switch id="member-reset" v-model="reset" :disabled="busy" />
            <FieldLabel for="member-reset">{{ t('team.resetPassword') }}</FieldLabel>
          </div>
          <div class="flex items-center gap-2">
            <Switch id="member-active" :model-value="!form.disabled" :disabled="busy" @update:model-value="enabled => form.disabled = !enabled" />
            <FieldLabel for="member-active">{{ t('team.active') }}</FieldLabel>
          </div>
        </div>
        <div v-if="reset" class="grid gap-3 sm:grid-cols-2">
          <div class="grid gap-2">
            <FieldLabel for="member-password">{{ t('app.password.next') }}</FieldLabel>
            <Input id="member-password" v-model="form.password" :disabled="busy" required type="password" autocomplete="new-password" />
          </div>
          <div class="grid gap-2">
            <FieldLabel for="member-confirm">{{ t('app.password.confirm') }}</FieldLabel>
            <Input id="member-confirm" v-model="form.confirmPassword" :disabled="busy" required type="password" autocomplete="new-password" />
          </div>
          <p class="text-xs text-muted-foreground sm:col-span-2">
            {{ t('setup.passwordHint', { min: policy.minimumLength || 6 }) }}
            {{ policy.requireComplexity ? t('setup.validation.passwordComplexity') : '' }}
          </p>
        </div>
        <fieldset class="grid min-w-0 gap-2">
          <legend class="mb-2 font-medium">{{ t('team.rooms', { count: form.roomIds.length }) }}</legend>
          <div class="max-h-40 space-y-2 overflow-y-auto p-1">
            <div v-for="room in rooms" :key="room.id" class="flex items-center gap-2">
              <Checkbox :id="'member-room-' + room.id" :model-value="form.roomIds.includes(room.id)"
                :disabled="busy || (form.roomIds.length >= 64 && !form.roomIds.includes(room.id))"
                @update:model-value="checked => changeRoom(room.id, checked === true)" />
              <FieldLabel :for="'member-room-' + room.id" class="min-w-0 font-normal [overflow-wrap:anywhere]">{{ room.name || room.id }}</FieldLabel>
            </div>
            <div v-for="roomId in unavailable" :key="roomId" class="flex items-center gap-2">
              <Checkbox :id="'missing-' + roomId" :model-value="true" :disabled="busy" @update:model-value="changeRoom(roomId, false)" />
              <FieldLabel :for="'missing-' + roomId" class="text-destructive">{{ t('team.unavailable', { id: roomId }) }}</FieldLabel>
            </div>
          </div>
          <p v-if="!form.roomIds.length" class="text-xs text-muted-foreground">{{ t('team.assignFirst') }}</p>
        </fieldset>
        <RolePermissions v-model:role="form.role" v-model:permissions="form.permissions" :catalog="catalog" :disabled="busy" />
        <p v-if="error" role="alert" class="text-destructive">{{ error }}</p>
        <DialogFooter>
          <Button type="button" variant="outline" :disabled="busy" @click="emit('close')">{{ t('common.actions.cancel') }}</Button>
          <Button type="submit" :disabled="!canSave"><Spinner v-if="busy" />{{ t('common.actions.save') }}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
