<script setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Gamepad2, KeyRound, LogOut, RefreshCw } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { authAPI, roomsV2API } from '@/api/v2'
import { allowedRooms, memberSession } from '@/lib/team.mjs'
import { labeledRooms } from '@/lib/roomChoices.mjs'
import LanguageSwitch from '@/components/layout/LanguageSwitch.vue'
import PasswordDialog from '@/components/layout/PasswordDialog.vue'
import ThemeSwitch from '@/components/ThemeSwitch.vue'
import MemberWorkspace from '@/components/team/MemberWorkspace.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Spinner } from '@/components/ui/spinner'

const router = useRouter()
const { t } = useI18n()
const user = ref(null)
const rooms = ref([])
const roomId = ref('')
const active = computed(() => rooms.value.find(room => room.id === roomId.value))
const error = ref('')
const loading = ref(false)
const passwordOpen = ref(false)
const leaving = ref(false)
async function load() {
  loading.value = true
  error.value = ''
  try {
    const session = await authAPI.session()
    if (!memberSession(session)) {
      await router.replace('/login')
      return
    }
    user.value = session.user
    const directory = await roomsV2API.controlPlaneList({ all: true })
    rooms.value = labeledRooms(allowedRooms(directory.items, user.value))
    roomId.value = rooms.value[0]?.id || ''
  } catch (failure) {
    error.value = failure.message
  } finally { loading.value = false }
}
async function logout() {
  leaving.value = true
  try {
    await authAPI.logout()
    await router.replace('/login')
  } catch (failure) {
    toast.error(failure.message)
  } finally { leaving.value = false }
}
onMounted(load)
</script>

<template>
  <TooltipProvider>
    <div class="h-dvh overflow-y-auto bg-muted/30">
      <header class="border-b bg-background">
        <div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div class="flex min-w-0 items-center gap-2">
            <Gamepad2 class="size-6 shrink-0" />
            <strong class="truncate">{{ user?.username }}</strong>
            <Badge v-if="user" variant="secondary">{{ t('team.roles.' + user.role) }}</Badge>
          </div>
          <div class="flex flex-wrap gap-1">
            <LanguageSwitch /><ThemeSwitch />
            <Button variant="ghost" size="sm" @click="passwordOpen = true"><KeyRound />{{ t('app.changePassword') }}</Button>
            <Button variant="outline" size="sm" :disabled="leaving" @click="logout"><LogOut />{{ t('app.logout') }}</Button>
          </div>
        </div>
      </header>
      <main class="mx-auto grid max-w-5xl min-w-0 gap-5 p-4 pb-20 sm:pt-8">
        <div class="flex min-w-0 flex-wrap items-center gap-3">
          <h1 class="text-xl font-semibold">{{ t('team.myRooms') }}</h1>
          <Select v-if="rooms.length > 1" v-model="roomId">
            <SelectTrigger class="max-w-full min-w-0 sm:max-w-sm" :aria-label="t('team.filterRoom')" :title="active?.displayName || active?.name"><SelectValue /></SelectTrigger>
            <SelectContent><SelectGroup>
              <SelectItem v-for="room in rooms" :key="room.id" :value="room.id" class="whitespace-normal [overflow-wrap:anywhere]">{{ room.displayName || room.name }}</SelectItem>
            </SelectGroup></SelectContent>
          </Select>
          <strong v-else-if="active" class="break-all text-muted-foreground">{{ active.displayName || active.name }}</strong>
        </div>
        <Spinner v-if="loading" :aria-label="t('common.states.loading')" />
        <MemberWorkspace v-else-if="active" :key="active.id" :room="active" :permissions="user.permissions" />
        <div v-else class="space-y-3 text-sm">
          <p role="alert">{{ error || t('team.noAccess') }}</p>
          <Button variant="outline" @click="load"><RefreshCw />{{ t('common.actions.retry') }}</Button>
        </div>
      </main>
      <PasswordDialog v-model:open="passwordOpen" />
    </div>
  </TooltipProvider>
</template>
