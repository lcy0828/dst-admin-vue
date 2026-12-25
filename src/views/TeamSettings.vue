<script setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, RefreshCw, ShieldCheck, UserPlus } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { teamAPI } from '@/api/team'
import { roomsV2API } from '@/api/v2'
import { confirmAction } from '@/lib/feedback'
import { memberPayload } from '@/lib/team.mjs'
import { roomChoices } from '@/lib/roomChoices.mjs'
import { Badge } from '@/components/ui/badge'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Spinner } from '@/components/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import MemberEditor from '@/components/team/MemberEditor.vue'
import OperationRecords from '@/components/team/OperationRecords.vue'

const { t, locale } = useI18n()
const catalog = ref(null)
const rooms = ref([])
const busy = ref(false)
const error = ref('')
const editing = ref(null)
const selected = ref('members')
const roomNames = computed(() => new Map(rooms.value.map(room => [room.id, room.name || room.id])))
const grants = computed(() => new Map(catalog.value?.permissions.map(item => [item.id, locale.value === 'en-US' ? item.labelEn : item.label])))

async function load() {
  busy.value = true
  error.value = ''
  try {
    const [members, directory] = await Promise.all([teamAPI.members(), roomsV2API.controlPlaneList({ all: true })])
    catalog.value = members
    rooms.value = roomChoices(directory.items || [])
  } catch (failure) {
    error.value = failure.message
  } finally { busy.value = false }
}

async function changeStatus(member, remove = false) {
  if (busy.value || member.role === 'owner') return
  const action = remove ? 'delete' : member.disabled ? 'enable' : 'disable'
  try {
    await confirmAction(t('team.confirm.' + action, { name: member.username }), t('team.title'), {
      confirmButtonText: t('common.actions.' + action), type: 'warning'
    })
  } catch { return }
  busy.value = true
  try {
    if (remove) await teamAPI.remove(member.id, member.revision)
    else await teamAPI.save(member.id, memberPayload({ ...member, disabled: !member.disabled }))
    toast.success(t('team.saved'))
    await load()
  } catch (failure) {
    toast.error(failure.message)
  } finally { busy.value = false }
}

onMounted(load)
</script>

<template>
  <div class="grid min-w-0 gap-5">
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="text-2xl font-semibold">{{ t('team.title') }}</h1>
          <Badge variant="outline">{{ t('systemSettings.controllerScope') }}</Badge>
        </div>
        <p class="mt-1 text-sm text-muted-foreground">{{ t('team.description') }}</p>
      </div>
      <div v-if="selected === 'members'" class="flex gap-2">
        <Button variant="outline" size="sm" :disabled="busy" @click="load">
          <Spinner v-if="busy" /><RefreshCw v-else />{{ t('common.actions.refresh') }}
        </Button>
        <Button size="sm" :disabled="busy || !rooms.length || !!error" @click="editing = {}"><UserPlus />{{ t('team.add') }}</Button>
      </div>
    </header>
    <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
    <Tabs v-model="selected" class="min-w-0 gap-4">
      <TabsList variant="line">
        <TabsTrigger value="members">{{ t('team.members') }}</TabsTrigger>
        <TabsTrigger value="records">{{ t('team.records') }}</TabsTrigger>
      </TabsList>
      <TabsContent value="members" class="min-w-0 space-y-3">
        <template v-if="catalog">
          <p v-if="!rooms.length" class="text-sm text-muted-foreground">{{ t('team.noRooms') }}</p>
          <Card class="divide-y">
            <article v-for="member in catalog.items" :key="member.id" class="flex min-w-0 flex-wrap items-center justify-between gap-3 p-4">
              <div class="min-w-0 flex-1 basis-64 space-y-1 [overflow-wrap:anywhere]">
                <div class="flex flex-wrap items-center gap-2">
                  <strong class="text-base">{{ member.username }}</strong>
                  <Badge variant="secondary">{{ t('team.roles.' + member.role) }}</Badge>
                  <Badge v-if="member.disabled" variant="warning">{{ t('common.states.disabled') }}</Badge>
                </div>
                <p v-if="member.role === 'owner'" class="flex items-center gap-1 text-muted-foreground"><ShieldCheck class="size-4" />{{ t('team.ownerHint') }}</p>
                <template v-else>
                  <p>{{ member.roomIds?.map(id => roomNames.get(id) || id).join(' · ') || t('team.assignFirst') }}</p>
                  <Collapsible class="text-xs text-muted-foreground">
                    <CollapsibleTrigger class="group flex items-center gap-1 py-1">
                      {{ t('team.grantCount', { count: member.permissions.length }) }}<ChevronDown class="size-3 transition-transform group-data-[state=open]:rotate-180" />
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <p>{{ member.permissions.map(id => grants.get(id) || id).join(' · ') }}</p>
                    </CollapsibleContent>
                  </Collapsible>
                </template>
              </div>
              <div v-if="member.role !== 'owner'" class="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" :disabled="busy" @click="editing = member">{{ t('common.actions.edit') }}</Button>
                <Button size="sm" variant="outline" :disabled="busy || (member.disabled && !member.roomIds?.length)" @click="changeStatus(member)">
                  {{ t(member.disabled ? 'common.actions.enable' : 'common.actions.disable') }}
                </Button>
                <Button size="sm" variant="destructive" :disabled="busy" @click="changeStatus(member, true)">{{ t('common.actions.delete') }}</Button>
              </div>
            </article>
          </Card>
        </template>
      </TabsContent>
      <TabsContent value="records" class="min-w-0">
        <OperationRecords v-if="selected === 'records'" :rooms="rooms" />
      </TabsContent>
    </Tabs>
    <MemberEditor v-if="editing" :member="editing" :rooms="rooms" :catalog="catalog"
      @close="editing = null" @saved="editing = null; load()" />
  </div>
</template>
