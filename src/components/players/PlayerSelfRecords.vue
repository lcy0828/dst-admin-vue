<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Search } from '@lucide/vue'
import { formatSystemDateTime } from '@/lib/dateTime.mjs'
import { matchSelfRecords, reviewActions, selfRecords } from '@/lib/playerSelf.mjs'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

const props = defineProps({ dashboard: { type: Object, required: true }, busy: Boolean })
const emit = defineEmits(['act'])
const { t, locale } = useI18n()
const selected = ref('pending')
const search = ref('')
const page = ref(1)
const size = 10
const lists = computed(() => selfRecords(props.dashboard))
const matches = computed(() => matchSelfRecords(lists.value[selected.value], search.value))
const pages = computed(() => Math.max(1, Math.ceil(matches.value.length / size)))
const visible = computed(() => matches.value.slice((page.value - 1) * size, page.value * size))
const variants = { pending: 'secondary', approved: 'success', rejected: 'outline', uncertain: 'warning', processing: 'info' }
const status = row => Object.hasOwn(variants, row.status) ? row.status : 'unknown'
function date(row) {
  const value = selected.value === 'bindings' ? row.boundAt : selected.value === 'pending' ? row.createdAt : row.updatedAt
  return formatSystemDateTime(value?.startsWith('0001-') ? null : value, { locale: locale.value })
}
watch(selected, () => { search.value = ''; page.value = 1 })
watch(search, () => { page.value = 1 })
watch(pages, count => { page.value = Math.min(page.value, count) })
</script>

<template>
  <Tabs v-model="selected" class="min-w-0 gap-3">
    <div class="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <TabsList variant="line" class="max-w-full">
        <TabsTrigger v-for="(list, key) in lists" :key="key" :value="key" class="gap-1 px-1 text-xs sm:px-2 sm:text-sm">
          {{ t('playerSelf.tabs.' + key) }}<span class="tabular-nums">{{ list.length }}</span>
        </TabsTrigger>
      </TabsList>
      <label v-if="lists[selected].length" class="relative w-full sm:w-72">
        <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input v-model="search" maxlength="100" class="pl-9" :aria-label="t('playerSelf.search')" :placeholder="t('playerSelf.search')" />
      </label>
    </div>
    <TabsContent :key="selected" :value="selected" class="min-w-0 space-y-3">
      <p v-if="lists[selected].length" class="text-sm text-muted-foreground">{{ t('playerSelf.notes.' + selected) }}</p>
      <Card class="divide-y">
        <p v-if="!visible.length" class="p-6 text-center text-muted-foreground">
          {{ t(lists[selected].length ? 'playerSelf.noMatches' : 'playerSelf.empty.' + selected) }}
        </p>
        <article v-for="row in visible" :key="row.id" class="flex min-w-0 flex-wrap items-center justify-between gap-3 p-4 sm:pr-12">
          <div class="min-w-0 flex-1 basis-72 space-y-1 [overflow-wrap:anywhere]">
            <div class="flex flex-wrap items-center gap-2">
              <strong v-if="row.playerName"><bdi>{{ row.playerName }}</bdi></strong>
              <bdi class="font-mono font-medium">{{ row.playerId }}</bdi>
              <template v-if="selected !== 'bindings'">
                <Badge :variant="variants[status(row)] || 'outline'">{{ t('playerSelf.status.' + status(row)) }}</Badge>
                <Badge :variant="row.verified ? 'outline' : 'warning'">{{ t(row.verified ? 'playerSelf.verified' : 'playerSelf.manual') }}</Badge>
              </template>
            </div>
            <p v-if="row.reason" class="whitespace-pre-wrap"><bdi>{{ row.reason }}</bdi></p>
            <div class="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
              <span v-if="row.actorHint">{{ t('playerSelf.actor', { hint: row.actorHint }) }}</span>
              <span>{{ date(row) }}</span>
            </div>
            <p v-if="['uncertain', 'processing'].includes(row.status)" class="text-muted-foreground">{{ t('playerSelf.' + row.status) }}</p>
          </div>
          <Button v-if="selected === 'bindings'" size="sm" variant="outline" :disabled="busy" @click="emit('act', row, 'revoke')">
            {{ t('playerSelf.actions.revoke') }}
          </Button>
          <div v-else-if="selected === 'pending'" class="flex flex-wrap gap-2">
            <Button v-for="action in reviewActions(row.status, dashboard.settings.enabled)" :key="action" size="sm" :disabled="busy"
              :variant="action === 'approve' ? 'default' : 'outline'" @click="emit('act', row, action)">
              {{ t('playerSelf.actions.' + action) }}
            </Button>
          </div>
        </article>
      </Card>
      <div v-if="pages > 1" class="flex items-center justify-center gap-3 text-sm sm:justify-end sm:pr-12">
        <Button size="sm" variant="outline" :disabled="page <= 1" @click="page--">{{ t('team.previous') }}</Button>
        <span>{{ page }} / {{ pages }}</span>
        <Button size="sm" variant="outline" :disabled="page >= pages" @click="page++">{{ t('team.next') }}</Button>
      </div>
    </TabsContent>
  </Tabs>
</template>
