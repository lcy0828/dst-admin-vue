<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ArrowRight, ChevronDown, RefreshCw, UserRoundPlus } from '@lucide/vue'
import { roomReadinessV2API } from '@/api/v2'
import { describeEnglishCheck } from '@/i18n/roomReadinessMessages'
import { formatSystemDateTime } from '@/lib/dateTime.mjs'
import { pendingFriendCheck, readinessError, readinessInvitation, readinessReport } from '@/lib/roomReadiness.mjs'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import ShareCopy from '@/views/rooms/ShareCopy.vue'

const props = defineProps({ readOnly: Boolean, roomId: { type: String, required: true }, roomName: { type: String, default: '' } })
const emit = defineEmits(['close', 'navigate', 'share'])
const { t, locale } = useI18n()
const router = useRouter()
const report = ref(null)
const error = ref('')
const busy = ref('')
const invitation = ref(null)
const inviteError = ref('')
const variants = { pass: 'success', warning: 'warning', fail: 'destructive', unknown: 'outline' }
const friendCheck = computed(() => pendingFriendCheck(report.value))
const instructions = computed(() => invitation.value && t('roomReadiness.instructions', { code: invitation.value.code }))
const groups = computed(() => report.value ? [
  // Keep the friend's reply visible after a recheck, even on success.
  { name: 'attention', items: [...report.value.attention, ...report.value.passed.filter(item => item.code === 'external')] },
  { name: 'passed', items: report.value.passed.filter(item => item.code !== 'external') }
].filter(group => group.items.length).map(group => ({ ...group, items: group.items.map(describe) })) : [])
let request
let expiry

function time(value) {
  return formatSystemDateTime(value, { locale: locale.value })
}

function describe(item) {
  if (locale.value === 'zh-CN') return item
  return describeEnglishCheck(item)
}

function forgetInvitation() {
  clearTimeout(expiry)
  invitation.value = null
  inviteError.value = ''
}

function cancel() {
  request?.abort()
  forgetInvitation()
  busy.value = ''
}

async function check() {
  if (busy.value || !props.roomId) return
  request = new AbortController()
  const { signal } = request
  busy.value = 'check'
  report.value = null
  error.value = ''
  try {
    const value = await roomReadinessV2API.check(props.roomId, { signal })
    if (signal.aborted) return
    report.value = readinessReport(value, props.roomId)
    if (!report.value) error.value = 'unavailable'
    if (!friendCheck.value) forgetInvitation()
    else if (invitation.value && invitation.value.attemptId !== friendCheck.value.attemptId) {
      forgetInvitation()
      inviteError.value = 'replaced'
    }
  } catch (cause) {
    if (!signal.aborted) error.value = readinessError(cause)
  } finally {
    if (!signal.aborted) busy.value = ''
  }
}

async function invite() {
  if (props.readOnly || busy.value || invitation.value || !friendCheck.value) return
  request = new AbortController()
  const { signal } = request
  busy.value = 'invite'
  inviteError.value = ''
  try {
    const value = await roomReadinessV2API.invite(props.roomId, { signal })
    if (signal.aborted) return
    invitation.value = readinessInvitation(value)
    if (!invitation.value) {
      inviteError.value = 'invite'
      return
    }
    expiry = setTimeout(() => {
      forgetInvitation()
      inviteError.value = 'expired'
    }, invitation.value.remaining)
  } catch (cause) {
    if (signal.aborted) return
    const key = readinessError(cause)
    inviteError.value = key === 'failed' ? 'invite' : key
  } finally {
    if (!signal.aborted) busy.value = ''
  }
}

// Older panels cannot confirm a code's identity on recheck. Keep the
// current instructions available, and let the user explicitly replace them.
function replaceLegacyInvitation() {
  if (busy.value || !invitation.value || invitation.value.attemptId) return
  forgetInvitation()
  void invite()
}

function navigate(route) {
  emit('navigate', route)
  emit('close')
  void router.push(route)
}

watch(() => props.roomId, () => {
  cancel()
  void check()
}, { immediate: true })
onBeforeUnmount(cancel)
</script>

<template>
  <Dialog open @update:open="open => !open && emit('close')">
    <DialogContent class="grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-xl">
      <DialogHeader class="min-w-0 gap-1 pr-6">
        <DialogTitle>{{ t('roomReadiness.title') }}</DialogTitle>
        <DialogDescription class="truncate" :title="roomName">{{ roomName || roomId }}</DialogDescription>
      </DialogHeader>
      <div class="min-w-0 overflow-y-auto pr-1 [overflow-wrap:anywhere]" :aria-busy="Boolean(busy)">
        <p v-if="busy === 'check'" role="status" class="flex items-center gap-2 py-4 text-muted-foreground">
          <Spinner class="shrink-0" />{{ t('roomReadiness.loading') }}
        </p>
        <p v-else-if="error" role="alert" class="text-destructive">{{ t('roomReadiness.errors.' + error) }}</p>
        <template v-else-if="report">
          <div role="status" class="flex flex-wrap items-center justify-between gap-2 pb-3">
            <Badge :variant="variants[report.status]">{{ t('roomReadiness.summary.' + report.status) }}</Badge>
            <span class="text-xs text-muted-foreground">{{ t('roomReadiness.checkedAt', { time: time(report.checkedAt) }) }}</span>
          </div>
          <Collapsible v-for="group in groups" :key="group.name" :default-open="group.name !== 'passed'" class="border-t">
            <CollapsibleTrigger v-if="group.name === 'passed'" as-child>
              <Button type="button" variant="ghost" class="group w-full justify-between text-success-foreground">
                {{ t('roomReadiness.passed', { count: group.items.length }) }}
                <ChevronDown class="transition-transform group-data-[state=open]:rotate-180" />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent as="ul" class="divide-y">
              <li v-for="(item, index) in group.items" :key="index" class="space-y-1.5 py-3">
                <div class="flex flex-wrap items-center gap-2">
                  <Badge :variant="variants[item.status]">{{ t('roomReadiness.status.' + item.status) }}</Badge>
                  <span class="font-medium">{{ item.title }}</span>
                  <span v-if="item.world" class="text-muted-foreground">{{ item.world }}</span>
                  <span v-if="item.target && report.multipleTargets" class="text-muted-foreground">{{ t('roomReadiness.machine', { target: item.target }) }}</span>
                  <span v-if="item.port" class="text-muted-foreground">{{ t('roomReadiness.port', { port: item.port }) }}</span>
                </div>
                <p>{{ item.message }} {{ item.advice }}</p>
                <p v-if="item.observedAt" class="text-xs text-muted-foreground">
                  {{ t('roomReadiness.observedAt', { time: time(item.observedAt) }) }}
                </p>
                <Button v-if="!readOnly && item.route" type="button" variant="outline" size="sm" :disabled="Boolean(busy)" @click="navigate(item.route)">
                  {{ t('roomReadiness.actions.' + item.action) }}<ArrowRight data-icon="inline-end" />
                </Button>
                <div v-if="!readOnly && item.code === 'external' && friendCheck" class="space-y-2" aria-live="polite">
                  <template v-if="invitation">
                    <p class="select-all rounded-md bg-muted p-3">{{ instructions }}</p>
                    <div class="flex flex-wrap items-center gap-2">
                      <ShareCopy :text="instructions" :label="t('roomReadiness.copy')" />
                      <span class="text-xs text-muted-foreground">{{ t('roomReadiness.expires', { time: time(invitation.expiresAt) }) }}</span>
                    </div>
                    <p class="text-xs text-muted-foreground">{{ t('roomReadiness.verify') }}</p>
                    <Button v-if="!invitation.attemptId" type="button" size="sm" variant="outline" :disabled="Boolean(busy)" @click="replaceLegacyInvitation">
                      {{ t('roomReadiness.newCode') }}
                    </Button>
                  </template>
                  <Button v-else type="button" size="sm" variant="outline" :disabled="Boolean(busy)" @click="invite">
                    <Spinner v-if="busy === 'invite'" />
                    {{ t(busy === 'invite' ? 'roomReadiness.sending' : 'roomReadiness.invite') }}
                  </Button>
                  <p v-if="!invitation" class="text-xs text-muted-foreground">{{ t('roomReadiness.replace') }}</p>
                  <p v-if="inviteError" role="alert" class="text-destructive">{{ t('roomReadiness.errors.' + inviteError) }}</p>
                </div>
              </li>
            </CollapsibleContent>
          </Collapsible>
        </template>
      </div>
      <DialogFooter class="flex-row flex-wrap justify-end">
        <Button v-if="report && !readOnly" type="button" variant="outline" :disabled="Boolean(busy)" @click="emit('share')">
          <UserRoundPlus data-icon="inline-start" />{{ t('roomShare.title') }}
        </Button>
        <Button type="button" :disabled="Boolean(busy)" @click="check">
          <RefreshCw data-icon="inline-start" />{{ t('roomReadiness.retry') }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
