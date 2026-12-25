<script setup>
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Eye, EyeOff, KeyRound } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { authAPI } from '@/api/v2'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'

const router = useRouter()
const { t } = useI18n()
const passwordOpen = defineModel('open', { type: Boolean, required: true })
const passwordSaving = ref(false)
const passwordsVisible = ref(false)
const passwordForm = reactive({ currentPassword: '', newPassword: '', confirmPassword: '' })
const passwordErrors = reactive({ currentPassword: '', newPassword: '', confirmPassword: '' })

function resetPasswordForm() {
  passwordForm.currentPassword = ''
  passwordForm.newPassword = ''
  passwordForm.confirmPassword = ''
  passwordErrors.currentPassword = ''
  passwordErrors.newPassword = ''
  passwordErrors.confirmPassword = ''
  passwordsVisible.value = false
}

function validatePasswordField(field) {
  const value = passwordForm[field]
  let message = ''
  if (!value) {
    message = field === 'currentPassword' ? t('app.password.currentRequired') : t('app.password.nextRequired')
    if (field === 'confirmPassword') message = t('app.password.confirmRequired')
  } else if (field === 'newPassword' && value.length < 6) {
    message = t('app.password.tooShort')
  } else if (field === 'confirmPassword' && value !== passwordForm.newPassword) {
    message = t('app.password.mismatch')
  }
  passwordErrors[field] = message
  return !message
}

async function changePassword() {
  if (passwordSaving.value) return
  const valid = ['currentPassword', 'newPassword', 'confirmPassword']
    .map(validatePasswordField)
    .every(Boolean)
  if (!valid) return

  passwordSaving.value = true
  try {
    await authAPI.changePassword(passwordForm.currentPassword, passwordForm.newPassword)
    passwordOpen.value = false
    resetPasswordForm()
    toast.success(t('app.password.success'))
    await router.push('/login')
  } catch (error) {
    toast.error(error.message || t('app.password.failed'))
  } finally {
    passwordSaving.value = false
  }
}
</script>

<template>
  <Dialog v-model:open="passwordOpen" @update:open="open => !open && resetPasswordForm()">
    <DialogContent class="sm:max-w-md">
      <form class="flex flex-col gap-5" novalidate @submit.prevent="changePassword">
        <DialogHeader>
          <DialogTitle>{{ t('app.changePassword') }}</DialogTitle>
          <DialogDescription>{{ t('app.password.description') }}</DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <Field :data-invalid="Boolean(passwordErrors.currentPassword)">
            <FieldLabel for="v2-current-password">{{ t('app.password.current') }}</FieldLabel>
            <Input id="v2-current-password" v-model="passwordForm.currentPassword" :type="passwordsVisible ? 'text' : 'password'" autocomplete="current-password" :aria-invalid="Boolean(passwordErrors.currentPassword)" @blur="validatePasswordField('currentPassword')" />
            <FieldError v-if="passwordErrors.currentPassword">{{ passwordErrors.currentPassword }}</FieldError>
          </Field>
          <Field :data-invalid="Boolean(passwordErrors.newPassword)">
            <FieldLabel for="v2-new-password">{{ t('app.password.next') }}</FieldLabel>
            <Input id="v2-new-password" v-model="passwordForm.newPassword" :type="passwordsVisible ? 'text' : 'password'" autocomplete="new-password" :aria-invalid="Boolean(passwordErrors.newPassword)" @blur="validatePasswordField('newPassword')" />
            <FieldError v-if="passwordErrors.newPassword">{{ passwordErrors.newPassword }}</FieldError>
          </Field>
          <Field :data-invalid="Boolean(passwordErrors.confirmPassword)">
            <FieldLabel for="v2-confirm-password">{{ t('app.password.confirm') }}</FieldLabel>
            <Input id="v2-confirm-password" v-model="passwordForm.confirmPassword" :type="passwordsVisible ? 'text' : 'password'" autocomplete="new-password" :aria-invalid="Boolean(passwordErrors.confirmPassword)" @blur="validatePasswordField('confirmPassword')" />
            <FieldError v-if="passwordErrors.confirmPassword">{{ passwordErrors.confirmPassword }}</FieldError>
          </Field>
        </FieldGroup>
        <Button type="button" variant="ghost" class="self-start" @click="passwordsVisible = !passwordsVisible">
          <EyeOff v-if="passwordsVisible" data-icon="inline-start" />
          <Eye v-else data-icon="inline-start" />
          {{ passwordsVisible ? t('app.password.hide') : t('app.password.show') }}
        </Button>
        <DialogFooter>
          <DialogClose as-child><Button type="button" variant="outline">{{ t('common.actions.cancel') }}</Button></DialogClose>
          <Button type="submit" :disabled="passwordSaving">
            <Spinner v-if="passwordSaving" data-icon="inline-start" />
            <KeyRound v-else data-icon="inline-start" />
            {{ passwordSaving ? t('app.password.changing') : t('app.password.submit') }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
