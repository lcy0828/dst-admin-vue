<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { runtimeTargetsV2API } from '@/api/v2'
import { keepVaultSecret, vaultAgentOptions, vaultKinds, vaultPayload, vaultSettings } from '@/lib/backupVault.mjs'
import { Button } from '@/components/ui/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogScrollContent, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldContent, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'

const props = defineProps({ settings: { type: Object, required: true }, saving: Boolean, error: { type: String, default: '' } })
const emit = defineEmits(['close', 'save'])
const { t } = useI18n()
// Keep the revision read when the editor was opened, even if a job refreshes the list.
const previous = props.settings
const form = ref(vaultSettings(previous))
const validation = ref('')
const agents = ref([])
const loading = ref(false)
const agentError = ref('')
const agentKey = computed(() => agents.value.find(option => option.targetId === form.value.targetId &&
  option.installationId === form.value.installationId)?.key || '')
const cloud = computed(() => ['s3', 'oss', 'cos'].includes(form.value.kind))
const canKeepSecret = computed(() => keepVaultSecret(form.value, previous))

async function loadAgents() {
  loading.value = true
  agentError.value = ''
  try {
    agents.value = vaultAgentOptions(await runtimeTargetsV2API.list())
  } catch (error) {
    agentError.value = error.message || t('common.errors.unknown')
  } finally { loading.value = false }
}

watch(() => form.value.kind, kind => {
  if (kind === 'agent') void loadAgents()
}, { immediate: true })

watch(() => [form.value.endpoint, form.value.bucket, form.value.region, form.value.prefix, form.value.username], () => {
  form.value.secret = ''
}, { flush: 'sync' })

function chooseKind(kind) {
  if (kind === form.value.kind) return
  const { automatic, password, repeatPassword } = form.value
  form.value = { ...vaultSettings(kind === previous.kind ? previous : { kind }), automatic, password, repeatPassword }
  validation.value = ''
}

function chooseAgent(key) {
  const option = agents.value.find(option => option.key === key)
  if (option?.online) {
    form.value.targetId = option.targetId
    form.value.installationId = option.installationId
  }
}

function submit() {
  if (props.saving) return
  const { body, error } = vaultPayload(form.value, previous)
  validation.value = error ? t('backupVault.errors.' + error) : ''
  if (body) emit('save', body)
}
</script>

<template>
  <Dialog :open="true" @update:open="!saving && emit('close')">
    <DialogScrollContent class="sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>{{ t('backupVault.configure') }}</DialogTitle>
        <DialogDescription>{{ t('backupVault.controller') }}</DialogDescription>
      </DialogHeader>
      <form class="grid gap-4" @submit.prevent="submit">
        <fieldset class="grid gap-4" :disabled="saving">
          <Field>
            <FieldLabel for="vault-kind">{{ t('backupVault.destination') }}</FieldLabel>
            <NativeSelect id="vault-kind" :model-value="form.kind" class="w-full" @update:model-value="chooseKind">
              <NativeSelectOption v-for="kind in vaultKinds" :key="kind" :value="kind">{{ t('backupVault.kinds.' + kind) }}</NativeSelectOption>
            </NativeSelect>
            <FieldDescription>{{ t('backupVault.hints.' + form.kind) }}</FieldDescription>
          </Field>
          <Field v-if="form.kind === 'local'">
            <FieldLabel for="vault-directory">{{ t('backupVault.directory') }}</FieldLabel>
            <Input id="vault-directory" v-model="form.directory" placeholder="/mnt/backup" maxlength="1024" />
          </Field>
          <Field v-else-if="form.kind === 'agent'">
            <FieldLabel for="vault-agent">{{ t('backupVault.agent') }}</FieldLabel>
            <NativeSelect id="vault-agent" :disabled="loading" :model-value="agentKey" class="w-full" @update:model-value="chooseAgent">
              <NativeSelectOption value="" disabled>{{ t('backupVault.selectAgent') }}</NativeSelectOption>
              <NativeSelectOption v-for="agent in agents" :key="agent.key" :value="agent.key" :disabled="!agent.online">
                {{ agent.label }} {{ agent.online ? '' : t('backupVault.offline') }}
              </NativeSelectOption>
            </NativeSelect>
            <FieldDescription v-if="!loading && !agents.length">{{ agentError || t('backupVault.noAgent') }}</FieldDescription>
            <Button type="button" variant="outline" size="sm" :disabled="loading" @click="loadAgents">{{ t('common.actions.refresh') }}</Button>
          </Field>
          <template v-else>
            <Field v-if="['webdav', 's3'].includes(form.kind)">
              <FieldLabel for="vault-endpoint">{{ t('backupVault.endpoint') }}</FieldLabel>
              <Input id="vault-endpoint" v-model="form.endpoint" type="url" maxlength="1024" :placeholder="form.kind === 's3' ? 'https://s3.example.org' : 'https://dav.example.org/backups/'" />
              <FieldDescription>{{ t('backupVault.https') }}</FieldDescription>
            </Field>
            <div v-if="cloud" class="grid gap-3 sm:grid-cols-2">
              <Field v-for="key in ['bucket', 'region']" :key="key">
                <FieldLabel :for="'vault-' + key">{{ t('backupVault.' + key) }}</FieldLabel>
                <Input :id="'vault-' + key" v-model="form[key]" maxlength="63" />
              </Field>
            </div>
            <Field>
              <FieldLabel for="vault-prefix">{{ t('backupVault.prefix') }}</FieldLabel>
              <Input id="vault-prefix" v-model="form.prefix" maxlength="512" />
            </Field>
            <div class="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel for="vault-user">{{ t(cloud ? 'backupVault.access' : 'backupVault.account') }}</FieldLabel>
                <Input id="vault-user" v-model="form.username" autocomplete="off" maxlength="256" />
              </Field>
              <Field>
                <FieldLabel for="vault-secret">{{ t(cloud ? 'backupVault.key' : 'backupVault.secret') }}</FieldLabel>
                <Input id="vault-secret" v-model="form.secret" type="password" autocomplete="new-password" :placeholder="canKeepSecret ? t('backupVault.keep') : ''" maxlength="1024" />
              </Field>
            </div>
          </template>
          <Field class="border-t pt-4">
            <FieldLabel for="vault-password">{{ t('backupVault.password') }}</FieldLabel>
            <Input id="vault-password" v-model="form.password" type="password" autocomplete="new-password" :placeholder="previous.hasPassword ? t('backupVault.keep') : ''" maxlength="128" />
            <FieldDescription>{{ t('backupVault.passwordHint') }}</FieldDescription>
          </Field>
          <Field v-if="form.password">
            <FieldLabel for="vault-repeat">{{ t('backupVault.repeatPassword') }}</FieldLabel>
            <Input id="vault-repeat" v-model="form.repeatPassword" type="password" autocomplete="new-password" maxlength="128" />
          </Field>
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel for="vault-auto">{{ t('backupVault.automatic') }}</FieldLabel>
              <FieldDescription>{{ t('backupVault.autoHint') }}</FieldDescription>
            </FieldContent>
            <Switch id="vault-auto" v-model="form.automatic" />
          </Field>
        </fieldset>
        <p v-if="validation || error" role="alert" class="text-sm text-destructive">{{ validation || error }}</p>
        <DialogFooter>
          <Button type="button" variant="outline" :disabled="saving" @click="emit('close')">{{ t('common.actions.cancel') }}</Button>
          <Button type="submit" :disabled="saving || (form.kind === 'agent' && !agentKey)">{{ t('common.actions.save') }}</Button>
        </DialogFooter>
      </form>
    </DialogScrollContent>
  </Dialog>
</template>
