<script setup>
import { useI18n } from 'vue-i18n'
import { ChevronRight } from '@lucide/vue'
import { formatSystemDateTime } from '@/lib/dateTime.mjs'
import { roomMaintenanceMessages } from '@/i18n/roomMaintenanceMessages'

defineProps({
  roomId: { type: String, required: true },
  entries: { type: Array, default: () => [] },
  unavailable: Boolean
})
const { t, locale } = useI18n({ messages: roomMaintenanceMessages })
const time = value => formatSystemDateTime(value, {
  locale: locale.value, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
})
const tone = result => {
  if (['loaded', 'succeeded', 'up_to_date'].includes(result)) return 'bg-emerald-500'
  if (['blocked', 'failed'].includes(result)) return 'bg-destructive'
  if (['presence_unknown', 'busy', 'players_online', 'waiting_for_players', 'already_running'].includes(result)) return 'bg-amber-500'
  return 'bg-muted-foreground/60'
}
</script>

<template>
  <div class="min-w-0 border-t pt-3">
    <h3 class="mb-1 text-xs font-medium text-muted-foreground">{{ t('recent') }}</h3>
    <p v-if="unavailable || !entries.length" class="text-sm text-muted-foreground">
      {{ t(unavailable ? 'historyUnavailable' : 'emptyHistory') }}
    </p>
    <ol v-else>
      <li v-for="(entry, index) in entries" :key="entry.id || index">
        <component
          :is="entry.id ? 'RouterLink' : 'div'"
          v-bind="entry.id ? { to: { name: 'TaskLogDetail', params: { id: entry.id }, query: { roomId } } } : {}"
          class="flex min-w-0 items-center gap-2 py-1.5 text-sm"
          :class="{ 'hover:text-primary hover:underline': entry.id }"
        >
          <time :datetime="entry.at" class="shrink-0 text-xs text-muted-foreground tabular-nums">{{ time(entry.at) }}</time>
          <span class="size-1.5 shrink-0 rounded-full" :class="tone(entry.result)" aria-hidden="true" />
          <span class="min-w-0 flex-1 wrap-anywhere">{{ entry.action ? t(entry.action) + ' · ' : '' }}{{ t('results.' + entry.result) }}</span>
          <ChevronRight v-if="entry.id" class="size-3.5 shrink-0" aria-hidden="true" />
        </component>
      </li>
    </ol>
  </div>
</template>
