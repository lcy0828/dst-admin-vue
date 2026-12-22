<script setup>
import { computed, ref, onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ExternalLink, Link2, Share2, TriangleAlert } from '@lucide/vue'
import { roomShares } from '@/api/roomShares'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import {
  directEndpoint, expireInvite, inviteURL, isLocalPanel, shareDraft, shareInput, shareLifetimes, shareLimits, shareTime
} from '@/lib/roomShare.mjs'
import ShareCopy from './ShareCopy.vue'

const props = defineProps({ roomId: { type: String, required: true }, roomName: { type: String, default: '' } })
const emit = defineEmits(['close'])
const { t, locale } = useI18n()
const record = ref(null)
const draft = ref(shareDraft({}))
const busy = ref('')
const message = ref('')
const notice = ref(null)
const error = ref('')
const confirm = ref('')
const hours = ref(168)
const rotationHours = ref(168)
const saving = computed(() => busy.value === 'save')
const local = isLocalPanel(location.hostname)
const insecure = location.protocol !== 'https:'
const url = computed(() => record.value?.active && inviteURL(location.origin, record.value.token))
const endpoint = computed(() => draft.value.direct && directEndpoint(draft.value.host, draft.value.port))
const input = computed(() => shareInput(record.value, draft.value,
  Number(confirm.value === 'rotate' ? rotationHours.value : hours.value), confirm.value === 'rotate'))
const blocked = computed(() => Boolean(error.value && error.value !== 'invalid'))
const changed = computed(() => input.value && (!record.value.active || JSON.stringify(input.value) !==
  JSON.stringify(shareInput(record.value, shareDraft(record.value), 0))))
let request
let cancelTimer
let generation = 0

function accept(value) {
  if (typeof value?.revision !== 'string' || !value.revision || typeof value.active !== 'boolean') return false
  if (value.active && (!inviteURL(location.origin, value.token) || !(Date.parse(value.expiresAt) > Date.now()))) return false
  cancelTimer?.()
  record.value = value
  draft.value = shareDraft(value)
  hours.value = value.active ? 0 : 168
  confirm.value = ''
  if (value.active) {
    cancelTimer = expireInvite(value.expiresAt, () => {
      if (saving.value) return
      record.value = null
      message.value = ''
      error.value = 'expired'
    })
  }
  return true
}

async function load() {
  const current = ++generation
  request?.abort()
  cancelTimer?.()
  request = new AbortController()
  busy.value = 'load'
  record.value = null
  message.value = error.value = confirm.value = ''
  try {
    const value = await roomShares.get(props.roomId, request.signal)
    if (current === generation && !accept(value)) error.value = 'failed'
  } catch (cause) {
    if (current === generation) error.value = cause?.status === 404 ? 'unavailable' : 'failed'
  } finally {
    if (current === generation) busy.value = ''
  }
}

function ask(mode) {
  message.value = error.value = ''
  if (mode === 'rotate') rotationHours.value = Number(hours.value) || 168
  confirm.value = mode
}

async function save() {
  if (busy.value || blocked.value || !record.value) return
  const previous = record.value
  const revoke = confirm.value === 'revoke'
  const rotate = confirm.value === 'rotate'
  const body = input.value
  if (!revoke && !body) return
  if (!confirm.value && previous.active && body.host &&
      (body.host !== previous.host || body.port !== previous.port)) return ask('direct')
  const current = generation
  busy.value = 'save'
  message.value = error.value = ''
  try {
    const value = revoke
      ? await roomShares.revoke(props.roomId, previous.revision)
      : await roomShares.save(props.roomId, body)
    if (current !== generation) return
    const changedToken = previous.token !== value?.token
    if (value?.active !== !revoke || value?.revision === previous.revision ||
        (previous.active && !revoke && changedToken !== rotate) || !accept(value)) {
      error.value = 'uncertain'
      return
    }
    message.value = revoke ? 'revoked' : rotate ? 'rotated' : previous.active ? 'saved' : 'created'
  } catch (cause) {
    if (current !== generation) return
    error.value = cause?.status === 423 ? 'member' : cause?.status === 409 ? 'conflict' : [400, 422].includes(cause?.status) ? 'invalid' : 'uncertain'
  } finally {
    if (current === generation) {
      busy.value = confirm.value = ''
      // A lost response may have changed or revoked a link. Require an
      // explicit fresh read before allowing it to be copied or submitted.
      if (record.value?.active && Date.parse(record.value.expiresAt) <= Date.now()) error.value = 'expired'
      if (blocked.value) {
        cancelTimer?.()
        record.value = null
      }
    }
  }
}

watch([draft, hours], () => {
  if (busy.value) return
  message.value = ''
  if (error.value === 'invalid') error.value = ''
}, { deep: true, flush: 'sync' })
watch([message, error], () => {
  if (message.value || error.value) notice.value?.parentElement?.scrollTo({ top: 0 })
}, { flush: 'post' })
watch(() => props.roomId, load, { immediate: true })
onBeforeUnmount(() => {
  generation++
  request?.abort()
  cancelTimer?.()
})
</script>

<template>
  <Dialog :open="true" @update:open="open => { if (!open && !saving) emit('close') }">
    <DialogContent class="grid-cols-1 sm:max-w-xl [overflow-wrap:anywhere]" :show-close-button="!saving">
      <DialogHeader class="pr-5">
        <DialogTitle class="flex items-center gap-2">
          <Share2 class="size-5 shrink-0" aria-hidden="true" />{{ t('roomShare.title') }}
        </DialogTitle>
        <DialogDescription>
          <strong v-if="roomName" class="mb-1 block text-foreground">{{ roomName }}</strong>
          {{ t(record?.readOnly ? 'roomShare.member' : 'roomShare.description') }}
        </DialogDescription>
      </DialogHeader>
      <div v-if="busy === 'load'" class="flex items-center gap-2 text-muted-foreground" role="status">
        <Spinner />{{ t('roomShare.loading') }}
      </div>
      <div v-if="message || error" ref="notice">
        <Alert v-if="error" variant="destructive">
          <TriangleAlert /><AlertDescription>{{ t('roomShare.errors.' + error) }}</AlertDescription>
        </Alert>
        <div v-else class="text-sm text-success-foreground" role="status">{{ t('roomShare.' + message) }}</div>
      </div>
      <template v-if="record">
        <section v-if="url" class="grid min-w-0 gap-2 rounded-lg border bg-muted/40 p-3">
          <div class="flex flex-wrap items-center gap-2">
            <Badge variant="success"><Link2 />{{ t('roomShare.active') }}</Badge>
            <span class="text-xs text-muted-foreground">{{ t('roomShare.expires', { time: shareTime(record.expiresAt, locale) }) }}</span>
          </div>
          <template v-if="!confirm && !saving">
            <Input :aria-label="t('roomShare.link')" :model-value="url" readonly @focus="$event.target.select()" />
            <div class="flex flex-wrap gap-2">
              <ShareCopy :text="url" :label="t('roomShare.copy')" />
              <Button as-child variant="ghost">
                <a :href="url" target="_blank" rel="noreferrer noopener"><ExternalLink />{{ t('roomShare.preview') }}</a>
              </Button>
            </div>
          </template>
        </section>
        <p v-if="(url || !record.readOnly) && (local || insecure)" class="text-xs leading-relaxed text-warning-foreground">
          {{ t(local ? 'roomShare.local' : 'roomShare.insecure') }}
        </p>
        <template v-if="confirm">
          <Alert>
            <TriangleAlert /><AlertDescription>{{ t('roomShare.' + confirm + 'Warning') }}</AlertDescription>
          </Alert>
          <Field v-if="confirm === 'rotate'">
            <FieldLabel for="room-share-new-lifetime">{{ t('roomShare.lifetime') }}</FieldLabel>
            <NativeSelect id="room-share-new-lifetime" v-model="rotationHours" :disabled="saving" class="w-full">
              <NativeSelectOption v-for="n in shareLifetimes" :key="n" :value="n">{{ t('roomShare.validFor.' + n) }}</NativeSelectOption>
            </NativeSelect>
          </Field>
          <DialogFooter>
            <Button variant="outline" :disabled="saving" @click="ask('')">{{ t('roomShare.cancel') }}</Button>
            <Button :variant="confirm === 'revoke' ? 'destructive' : 'default'" :disabled="saving" @click="save">
              <Spinner v-if="saving" />{{ t('roomShare.' + ({ revoke: 'confirmRevoke', direct: 'confirmDirect', rotate: 'confirmRotate' })[confirm]) }}
            </Button>
          </DialogFooter>
        </template>
        <DialogFooter v-else-if="record.readOnly">
          <Button variant="outline" @click="emit('close')">{{ t('roomShare.close') }}</Button>
          <Button v-if="record.active" variant="destructive" :disabled="saving" @click="ask('revoke')">{{ t('roomShare.revoke') }}</Button>
        </DialogFooter>
        <template v-else>
          <Field>
            <FieldLabel for="room-share-lifetime">{{ t('roomShare.lifetime') }}</FieldLabel>
            <NativeSelect id="room-share-lifetime" v-model="hours" class="w-full" :disabled="saving">
              <NativeSelectOption v-if="record.active" :value="0">{{ t('roomShare.keep') }}</NativeSelectOption>
              <NativeSelectOption v-for="n in shareLifetimes" :key="n" :value="n">{{ t('roomShare.validFor.' + n) }}</NativeSelectOption>
            </NativeSelect>
            <FieldDescription v-if="record.active && Number(hours)">{{ t('roomShare.changeLifetime') }}</FieldDescription>
          </Field>
          <div class="grid gap-3">
            <Field v-for="(limit, key) in shareLimits" :key="key">
              <div class="flex items-center justify-between gap-2">
                <FieldLabel :for="'room-share-' + key">{{ t('roomShare.' + key) }}</FieldLabel>
                <span class="text-xs tabular-nums text-muted-foreground">{{ Array.from(draft[key]).length }} / {{ limit }}</span>
              </div>
              <Textarea :id="'room-share-' + key" v-model="draft[key]" class="min-h-14 max-h-36" :disabled="saving"
                :aria-invalid="Array.from(draft[key]).length > limit" :placeholder="t('roomShare.' + key + 'Hint')" />
            </Field>
          </div>
          <Field>
            <div class="flex items-center justify-between gap-3">
              <FieldLabel for="room-share-direct">{{ t('roomShare.direct') }}</FieldLabel>
              <Switch id="room-share-direct" v-model="draft.direct" :disabled="saving" />
            </div>
            <FieldDescription>{{ t('roomShare.directHint') }}</FieldDescription>
          </Field>
          <div v-if="draft.direct" class="grid gap-2">
            <div class="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
              <Field>
                <FieldLabel for="room-share-host">{{ t('roomShare.host') }}</FieldLabel>
                <Input id="room-share-host" v-model="draft.host" :placeholder="t('roomShare.hostHint')" :disabled="saving" maxlength="253" autocomplete="off" />
              </Field>
              <Field>
                <FieldLabel for="room-share-port">{{ t('roomShare.port') }}</FieldLabel>
                <Input id="room-share-port" v-model="draft.port" inputmode="numeric" maxlength="5" :disabled="saving" autocomplete="off" />
              </Field>
            </div>
            <FieldDescription>{{ t('roomShare.serverHint') }}</FieldDescription>
            <p v-if="!endpoint" class="text-xs text-destructive">{{ t('roomShare.endpointError') }}</p>
            <p v-else-if="isLocalPanel(endpoint.host)" class="text-xs text-warning-foreground">{{ t('roomShare.privateGameHost') }}</p>
          </div>
          <div class="flex flex-wrap justify-end gap-2 border-t pt-3">
            <template v-if="record.active">
              <Button variant="destructive" :disabled="saving" @click="ask('revoke')">{{ t('roomShare.revoke') }}</Button>
              <Button variant="outline" :disabled="saving || !input" @click="ask('rotate')">{{ t('roomShare.rotate') }}</Button>
            </template>
            <Button :disabled="saving || !changed" @click="save">
              <Spinner v-if="saving" />{{ t(record.active ? 'roomShare.save' : 'roomShare.create') }}
            </Button>
          </div>
        </template>
      </template>
      <DialogFooter v-else-if="!busy">
        <Button variant="outline" @click="emit('close')">{{ t('roomShare.close') }}</Button>
        <Button @click="load">{{ t('roomShare.retry') }}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
