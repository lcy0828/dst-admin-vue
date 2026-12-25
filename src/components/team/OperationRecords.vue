<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, Search } from '@lucide/vue'
import { teamAPI } from '@/api/team'
import { formatSystemDateTime } from '@/lib/dateTime.mjs'
import { recordStatus } from '@/lib/team.mjs'
import { Badge } from '@/components/ui/badge'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'

const props = defineProps({ rooms: { type: Array, required: true } })
const { t, te, locale } = useI18n()
const filter = reactive({ actor: '', source: 'all', roomId: '*' })
const result = ref(null)
const loading = ref(false)
const error = ref('')
const limit = 25
let query
const roomNames = computed(() => new Map(props.rooms.map(room => [room.id, room.name || room.id])))
function operation(entry) {
  if (entry.operationId === 'updatePanelMember') {
    if (entry.action === 'enable') return t('team.actions.enableMember')
    if (entry.action === 'disable') return t('team.actions.disableMember')
    if (entry.action === 'resetPassword') return t('team.resetPassword')
  }
  const actionKey = ['team.selfActions', entry.operationId, entry.action].join('.')
  if (entry.action && te(actionKey)) return t(actionKey)
  const id = entry.operationId === 'runRoomAction' ? entry.action : entry.operationId
  return id && te('team.actions.' + id) ? t('team.actions.' + id) : [entry.operationId, entry.action].filter(Boolean).join(' · ')
}
async function load(offset = 0, apply = false) {
  if (loading.value) return
  if (apply) query = {
    ...(filter.actor.trim() ? { actor: filter.actor.trim() } : {}),
    ...(filter.roomId !== '*' ? { roomId: filter.roomId } : {}),
    ...(filter.source !== 'all' ? { source: filter.source } : {})
  }
  loading.value = true
  error.value = ''
  try {
    const page = await teamAPI.records({ ...query, limit, offset })
    result.value = { ...page, offset, items: (page.items || []).map(item => ({ ...item, state: recordStatus(item) })) }
  } catch (failure) {
    error.value = failure.message
    result.value = null
  } finally { loading.value = false }
}
onMounted(() => load(0, true))
</script>

<template>
  <div class="grid min-w-0 gap-4">
    <form class="grid min-w-0 gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]" @submit.prevent="load(0, true)">
      <Input v-model="filter.actor" :disabled="loading" maxlength="128" :aria-label="t('team.actor')" :placeholder="t('team.actor')" />
      <Select v-model="filter.source" :disabled="loading">
        <SelectTrigger :aria-label="t('team.source')" class="w-full"><SelectValue /></SelectTrigger>
        <SelectContent><SelectGroup>
          <SelectItem v-for="value in ['all', 'panel', 'ai', 'mcp', 'astrbot']" :key="value" :value="value">{{ t('team.sources.' + value) }}</SelectItem>
        </SelectGroup></SelectContent>
      </Select>
      <Select v-model="filter.roomId" :disabled="loading">
        <SelectTrigger :aria-label="t('team.filterRoom')" class="w-full min-w-0"><SelectValue /></SelectTrigger>
        <SelectContent><SelectGroup>
          <SelectItem value="*">{{ t('team.allRooms') }}</SelectItem>
          <SelectItem v-for="room in rooms" :key="room.id" :value="room.id">{{ room.name || room.id }}</SelectItem>
        </SelectGroup></SelectContent>
      </Select>
      <Button type="submit" :disabled="loading"><Spinner v-if="loading" /><Search v-else />{{ t('common.actions.search') }}</Button>
    </form>
    <p v-if="error" role="alert" class="text-destructive">{{ error }}</p>
    <template v-if="result">
      <Card v-if="result.items.length" class="min-w-0 divide-y">
        <article v-for="entry in result.items" :key="entry.id" class="min-w-0 space-y-1 p-4 [overflow-wrap:anywhere]">
          <div class="flex flex-wrap items-center gap-2">
            <strong>{{ entry.actor || entry.actorId }}</strong>
            <Badge variant="outline">{{ te('team.sources.' + entry.source) ? t('team.sources.' + entry.source) : entry.source }}</Badge>
            <span>{{ operation(entry) }}</span>
            <Badge :variant="entry.state.variant">{{ t('team.result.' + entry.state.id) }}</Badge>
            <Badge v-if="entry.replayed" variant="secondary">{{ t('team.replayed') }}</Badge>
            <time class="text-xs text-muted-foreground sm:ml-auto">{{ formatSystemDateTime(entry.createdAt, { locale }) }}</time>
          </div>
          <p v-if="entry.roomId || entry.target" class="text-muted-foreground">{{ [roomNames.get(entry.roomId) || entry.roomId, entry.target].filter(Boolean).join(' · ') }}</p>
          <Collapsible class="text-xs text-muted-foreground">
            <CollapsibleTrigger class="group flex items-center gap-1 py-1">
              {{ t('team.details') }}<ChevronDown class="size-3 transition-transform group-data-[state=open]:rotate-180" />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <p v-if="entry.actorId">{{ t('team.actorId') }} · {{ entry.actorId }} {{ entry.role && te('team.roles.' + entry.role) ? t('team.roles.' + entry.role) : '' }}</p>
              <p>{{ entry.operationId }} · HTTP {{ entry.status }} {{ entry.code || '' }}</p>
              <p v-if="entry.jobId">{{ t('team.jobId') }} · {{ entry.jobId }}</p>
              <p v-if="entry.requestId">{{ t('team.requestId') }} · {{ entry.requestId }}</p>
            </CollapsibleContent>
          </Collapsible>
        </article>
      </Card>
      <p v-else class="py-6 text-center text-muted-foreground">{{ t('team.noRecords') }}</p>
      <div class="flex flex-wrap items-center justify-end gap-2">
        <span class="mr-auto text-muted-foreground">{{ t('team.total', { total: result.total }) }}</span>
        <Button variant="outline" size="sm" :disabled="loading || result.offset === 0" @click="load(result.offset - limit)">{{ t('team.previous') }}</Button>
        <Button variant="outline" size="sm" :disabled="loading || result.offset + limit >= result.total" @click="load(result.offset + limit)">{{ t('team.next') }}</Button>
      </div>
    </template>
  </div>
</template>
