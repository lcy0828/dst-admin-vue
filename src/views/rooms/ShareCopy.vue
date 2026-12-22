<script setup>
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, Copy } from '@lucide/vue'
import { Button } from '@/components/ui/button'

const props = defineProps({ text: { type: String, required: true }, label: { type: String, required: true } })
const { t } = useI18n()
const result = ref('')
watch(() => props.text, () => { result.value = '' })

async function copy() {
  const value = props.text
  try {
    await navigator.clipboard.writeText(value)
    if (value === props.text) result.value = 'copied'
  } catch {
    if (value === props.text) result.value = 'manual'
  }
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-2" aria-live="polite">
    <Button type="button" variant="outline" :disabled="!text" @click="copy">
      <Check v-if="result === 'copied'" aria-hidden="true" />
      <Copy v-else aria-hidden="true" />
      {{ result === 'copied' ? t('roomShare.copied') : label }}
    </Button>
    <span v-if="result === 'manual'" class="text-sm text-muted-foreground">{{ t('roomShare.manual') }}</span>
  </div>
</template>
