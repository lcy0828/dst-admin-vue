<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { playerSelfCommands } from '@/i18n/playerSelfMessages'
import { formatSystemDateTime } from '@/lib/dateTime.mjs'
import { Badge } from '@/components/ui/badge'
import ShareCopy from '@/views/rooms/ShareCopy.vue'

const props = defineProps({ checks: { type: Object, required: true }, multiple: Boolean })
const { t, locale } = useI18n()
const variants = { on: 'success', available: 'success', missing: 'warning', sent: 'info', not_sent: 'warning' }
const groups = computed(() => {
  const { panel, report } = props.checks
  const off = (rows, key) => rows.some(row => row.key === key && row.state === 'off')
  const items = [{ title: 'panel', rows: panel, note: off(panel, 'activityEnabled') }]
  if (report) {
    items.push({ title: 'group', rows: report.group, note: off(report.group, 'maintenanceEnabled') },
      { title: 'deliveries', rows: report.deliveries, note: true })
  }
  return items
})
</script>

<template>
  <div class="space-y-3 [overflow-wrap:anywhere]">
    <section v-for="group in groups" :key="group.title" class="space-y-1.5 border-t pt-3">
      <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 class="font-medium">{{ t('playerSelf.check.' + group.title) }}</h3>
        <p v-if="group.title === 'group'" class="text-xs text-muted-foreground">
          {{ t('playerSelf.check.origin', { version: checks.report.version, time: formatSystemDateTime(checks.report.receivedAt, { locale }) }) }}
        </p>
      </div>
      <dl class="grid gap-x-6 gap-y-2 sm:grid-cols-2" :class="{ 'lg:grid-cols-3': group.title === 'panel', 'lg:grid-cols-4': group.title === 'group' }">
        <div v-for="row in group.rows" :key="row.key" class="flex min-w-0 items-center gap-3">
          <dt>{{ t('playerSelf.check.fields.' + row.key) }}</dt>
          <dd><Badge :variant="variants[row.state] || 'outline'">{{ t('playerSelf.check.state.' + row.state) }}</Badge></dd>
        </div>
      </dl>
      <p v-if="group.title === 'panel' && !checks.report" class="text-muted-foreground">
        <RouterLink :to="{ name: 'AIAssistant', query: { tab: 'connection' } }" class="block w-fit text-primary underline underline-offset-2">
          {{ t('ai.title') }} → {{ t('ai.connection') }}
        </RouterLink>
        <template v-if="['access', 'key'].includes(checks.step)">{{ t('playerSelf.setup', { toggle: t('ai.enabled'), profile: t('ai.profiles.panel-manage') }) }}</template>
        {{ t('playerSelf.check.connector', playerSelfCommands) }}
      </p>
      <p v-if="group.note" class="text-muted-foreground">{{ t('playerSelf.check.notes.' + group.title, playerSelfCommands) }}</p>
    </section>
    <div class="flex flex-wrap items-center gap-2 rounded-md bg-muted/50 p-3 sm:pr-9">
      <div class="min-w-0 flex-1 basis-72">
        <p>{{ t('playerSelf.check.refresh', playerSelfCommands) }}</p>
        <p v-if="multiple" class="text-muted-foreground">{{ t('playerSelf.check.multiple', playerSelfCommands) }}</p>
      </div>
      <ShareCopy :text="playerSelfCommands.check" :label="t('playerSelf.check.copy')" />
    </div>
  </div>
</template>
