<script setup>
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Checkbox } from '@/components/ui/checkbox'
import { FieldLabel } from '@/components/ui/field'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { roleDefaults, togglePermission } from '@/lib/team.mjs'

const props = defineProps({ catalog: { type: Object, required: true }, disabled: Boolean })
const role = defineModel('role', { type: String, required: true })
const permissions = defineModel('permissions', { type: Array, required: true })
const { t, locale } = useI18n()
const id = useId()

function changeRole(value) {
  if (!value || value === role.value) return
  role.value = value
  permissions.value = roleDefaults(props.catalog, value)
}
</script>

<template>
  <div class="grid min-w-0 gap-2">
    <FieldLabel :for="id">{{ t('team.role') }}</FieldLabel>
    <Select :model-value="role" :disabled="disabled" @update:model-value="changeRole">
      <SelectTrigger :id="id" class="w-full"><SelectValue /></SelectTrigger>
      <SelectContent><SelectGroup>
        <SelectItem v-for="entry in catalog.roles" :key="entry.id" :value="entry.id">{{ t('team.roles.' + entry.id) }}</SelectItem>
      </SelectGroup></SelectContent>
    </Select>
    <p class="text-xs text-muted-foreground">{{ t('team.roleHint') }}</p>
    <div class="grid gap-2 pt-1 sm:grid-cols-2">
      <div v-for="item in catalog.permissions" :key="item.id" class="flex items-center gap-2 py-1">
        <Checkbox :id="id + item.id" :disabled="disabled || item.id === 'room.view'"
          :model-value="permissions.includes(item.id)"
          @update:model-value="checked => permissions = togglePermission(permissions, item.id, checked === true)" />
        <FieldLabel :for="id + item.id" class="text-sm font-normal">{{ locale === 'en-US' ? item.labelEn || item.label : item.label }}</FieldLabel>
      </div>
    </div>
  </div>
</template>
