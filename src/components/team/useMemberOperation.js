import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { managementAPI } from '@/api/v2'
import { receiptState } from '@/lib/memberOperations.mjs'

// Follow only the receipt returned to this member. Never list global jobs
// or submit a write again when the original response is incomplete.
export function useMemberOperation(onComplete) {
  const { t } = useI18n()
  const controller = new AbortController()
  const { signal } = controller
  const busy = ref(false)
  const receipt = ref(null)
  const operation = ref('')
  const error = ref('')
  const state = computed(() => receiptState(receipt.value))
  const pending = computed(() => ['queued', 'running'].includes(state.value))
  const canCheck = computed(() => pending.value || state.value === 'unknown' && !!receipt.value?.runId)
  let timer
  let remaining = 0

  function present(value) {
    if (signal.aborted) return
    receipt.value = value
    if (pending.value && remaining-- > 0 && !globalThis.document?.hidden) timer = setTimeout(() => {
      if (!globalThis.document?.hidden) check()
    }, 1800)
    else if (['succeeded', 'partial', 'granted'].includes(state.value)) onComplete()
  }

  async function check() {
    if (busy.value || signal.aborted || !canCheck.value) return
    clearTimeout(timer)
    const { id, runId, roomId, playerId } = receipt.value
    busy.value = true
    error.value = ''
    try {
      present(runId
        ? await managementAPI('getRoomPlayerItemGrant', { path: { roomId, playerId, runId }, query: { refresh: true } }, { signal })
        : await managementAPI('getJob', { path: { jobId: id } }, { signal }))
    } catch (failure) {
      if (!signal.aborted) error.value = failure.message
    } finally { busy.value = false }
  }

  async function submit(action, [operationId, request, options]) {
    if (busy.value || pending.value || signal.aborted) return
    operation.value = action
    receipt.value = null
    error.value = ''
    busy.value = true
    remaining = 8
    try {
      present(await managementAPI(operationId, request, { ...options, signal }))
    } catch (failure) {
      if (!signal.aborted) error.value = failure.code === 'CAPACITY_RISK_CONFIRMATION_REQUIRED' ? t('team.capacity') : failure.message
    } finally { busy.value = false }
  }

  onBeforeUnmount(() => {
    clearTimeout(timer)
    controller.abort()
  })
  return { busy, receipt, state, canCheck, pending, operation, error, check, submit }
}
