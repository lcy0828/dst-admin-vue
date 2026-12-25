<script setup>
import { computed, onBeforeUnmount, onMounted, provide, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { GitFork } from '@lucide/vue'
import PasswordDialog from '@/components/layout/PasswordDialog.vue'
import { authAPI, AUTH_ONBOARDING_UPDATED_EVENT, systemV2API } from '@/api/v2'
import AppSidebarV2 from '@/components/v2/AppSidebarV2.vue'
import HelpCenterDialog from '@/components/layout/HelpCenterDialog.vue'
import GameVersionStatus from '@/components/layout/GameVersionStatus.vue'
import GameUpdateDialog from '@/components/runtime/GameUpdateDialog.vue'
import { provideGameUpdate } from '@/composables/useGameUpdate'
import SoftwareVersionStatus from '@/components/layout/SoftwareVersionStatus.vue'
import { provideSoftwareUpdate } from '@/composables/useSoftwareUpdate'
import GlobalJobStatus from '@/components/layout/GlobalJobStatus.vue'
import AIFloatingAssistant from '@/components/ai/AIFloatingAssistant.vue'
import RoomUpdateProgress from '@/components/layout/RoomUpdateProgress.vue'
import { provideGlobalJobStatus } from '@/composables/useGlobalJobStatus'
import LanguageSwitch from '@/components/layout/LanguageSwitch.vue'
import ManagementScopeSwitch from '@/components/layout/ManagementScopeSwitch.vue'
import RoomManagementScopeNotice from '@/components/layout/RoomManagementScopeNotice.vue'
import RefreshSettingsPopover from '@/components/layout/RefreshSettingsPopover.vue'
import SystemResourceStatus from '@/components/layout/SystemResourceStatus.vue'
import ThemeSwitch from '@/components/ThemeSwitch.vue'
import WeatherPreviewControl from '@/components/layout/WeatherPreviewControl.vue'
import RoomWeatherLayer from '@/components/layout/RoomWeatherLayer.vue'
import { provideRoomWeather } from '@/composables/useRoomWeather'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator
} from '@/components/ui/breadcrumb'
import { Button } from '@/components/ui/button'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { getSystemPreferences } from '@/utils/systemPreferences'
import { MANAGEMENT_SCOPE_CHANGED_EVENT, managementScopeTargetId } from '@/lib/managementScope.mjs'
import { playerSelfAvailable } from '@/lib/playerSelf.mjs'
import { pageHasMachineScope, queryAfterMachineChange } from '@/lib/pageScope.mjs'
import { useFleetDisclosure } from '@/composables/useFleetDisclosure'

const router = useRouter()
provideGlobalJobStatus()
provideSoftwareUpdate()
provideGameUpdate()
const roomWeather = provideRoomWeather()
const route = useRoute()
const roomScopeTarget = ref(null)
provide('room-scope-target', roomScopeTarget)
provide('machine-scope-guard', { check: async () => true })
const hasMachineScope = computed(() => pageHasMachineScope(route))
const {
  showFleetControls,
  ensureFleetTargetsLoaded,
  updateCapabilities
} = useFleetDisclosure(route)
const { t } = useI18n()
const systemName = ref(getSystemPreferences().systemName)
const currentUser = ref({})
const setupPending = ref(false)
const runtimeFeatures = ref({})
provide('can-manage-player-self', computed(() => currentUser.value.role === 'owner' && runtimeFeatures.value.playerSelfService === true))
const profileOpen = ref(false)
const passwordOpen = ref(false)
const managementScopeRevision = ref(0)
let selectedScopeTargetId = managementScopeTargetId()

const userInitial = computed(() => (currentUser.value.username || t('app.administrator')).trim().slice(0, 1).toUpperCase())
const breadcrumbs = computed(() => {
  if (route.path === '/dashboard') return [{ label: t('navigation.dashboard') }]

  const items = [{ label: t('navigation.dashboard'), to: '/dashboard' }]
  const matchedTitles = route.matched
    .map(record => record.meta?.titleKey ? t(record.meta.titleKey) : record.meta?.title)
    .filter(Boolean)
  for (const label of matchedTitles) {
    if (label !== items.at(-1)?.label) items.push({ label })
  }
  if (items.length === 1) items.push({ label: route.meta.titleKey ? t(route.meta.titleKey) : (route.meta.title || t('app.currentPage')) })
  return items
})

function updateSystemName(event) {
  systemName.value = event.detail?.systemName || getSystemPreferences().systemName
}

async function refreshManagementScope(event) {
  const targetId = managementScopeTargetId(event?.detail)
  if (targetId === selectedScopeTargetId) return
  selectedScopeTargetId = targetId
  // A check link carries an exact installation. Keep it intact even if
  // discovery later removes that host and resets the global machine filter.
  if (route.path === '/dashboard' || route.name === 'PlayerSelfService' || (route.path === '/servers/releases' && route.query.roomCheck === '1')) return
  const previousPath = route.fullPath
  await router.replace({ query: queryAfterMachineChange(route, targetId) })
  if (['/mods', '/worlds/settings'].includes(route.path) || route.fullPath === previousPath) managementScopeRevision.value += 1
}

async function loadCurrentUser() {
  try {
    const session = await authAPI.session()
    currentUser.value = session.user || {}
    setupPending.value = session.onboarding?.required === true
  } catch {
    currentUser.value = {}
  }
}

async function loadRuntimeFeatures() {
  try {
    const capabilities = await systemV2API.capabilities()
    runtimeFeatures.value = {
      ...capabilities?.features,
      playerSelfService: playerSelfAvailable(capabilities)
    }
    updateCapabilities(capabilities)
  } catch {
    runtimeFeatures.value = {}
    updateCapabilities(null)
  }
}

async function logout() {
  try {
    await authAPI.logout()
  } finally {
    await router.push('/login')
  }
}

function handleOnboardingUpdated(event) {
  setupPending.value = event?.detail?.required === true
}

onMounted(() => {
  document.body.dataset.uiVersion = 'v2'
  window.addEventListener('system-preferences-updated', updateSystemName)
  window.addEventListener('system-runtime-updated', loadRuntimeFeatures)
  window.addEventListener(MANAGEMENT_SCOPE_CHANGED_EVENT, refreshManagementScope)
  window.addEventListener(AUTH_ONBOARDING_UPDATED_EVENT, handleOnboardingUpdated)
  loadCurrentUser()
  loadRuntimeFeatures()
  void ensureFleetTargetsLoaded({ silent: true })
})

onBeforeUnmount(() => {
  if (document.body.dataset.uiVersion === 'v2') delete document.body.dataset.uiVersion
  window.removeEventListener('system-preferences-updated', updateSystemName)
  window.removeEventListener('system-runtime-updated', loadRuntimeFeatures)
  window.removeEventListener(MANAGEMENT_SCOPE_CHANGED_EVENT, refreshManagementScope)
  window.removeEventListener(AUTH_ONBOARDING_UPDATED_EVENT, handleOnboardingUpdated)
})
</script>

<template>
  <RoomWeatherLayer v-if="roomWeather.weather.value" :weather="roomWeather.weather.value" />
  <SidebarProvider class="h-svh overflow-hidden">
    <AppSidebarV2
      :system-name="systemName"
      :user="currentUser"
      :features="runtimeFeatures"
      :fleet-mode="showFleetControls"
      @profile="profileOpen = true"
      @password="passwordOpen = true"
      @logout="logout"
    />
    <SidebarInset class="min-h-0 min-w-0">
      <header class="bg-background/95 sticky top-0 z-30 flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2 backdrop-blur md:px-4 lg:px-6">
        <SidebarTrigger />
        <Breadcrumb :class="['hidden min-w-0 max-w-44 shrink overflow-hidden', showFleetControls ? 'min-[1600px]:block' : 'xl:block']">
          <BreadcrumbList class="flex-nowrap whitespace-nowrap">
            <template v-for="(item, index) in breadcrumbs" :key="`${item.label}-${index}`">
              <BreadcrumbItem class="min-w-0">
                <BreadcrumbLink v-if="item.to" as-child><RouterLink :to="item.to" class="truncate" :title="item.label">{{ item.label }}</RouterLink></BreadcrumbLink>
                <BreadcrumbPage v-else-if="index === breadcrumbs.length - 1" class="truncate" :title="item.label">{{ item.label }}</BreadcrumbPage>
                <span v-else class="text-muted-foreground truncate" :title="item.label">{{ item.label }}</span>
              </BreadcrumbItem>
              <BreadcrumbSeparator v-if="index < breadcrumbs.length - 1" />
            </template>
          </BreadcrumbList>
        </Breadcrumb>
        <div v-if="hasMachineScope" class="flex min-w-0 items-center gap-2">
          <div ref="roomScopeTarget" class="flex min-w-0 items-center empty:hidden" />
          <ManagementScopeSwitch v-if="hasMachineScope && showFleetControls" />
        </div>
        <div class="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-1.5">
          <SystemResourceStatus v-if="hasMachineScope" class="hidden md:flex" />
          <GameVersionStatus v-if="hasMachineScope" class="hidden md:block" />
          <SoftwareVersionStatus />
          <GlobalJobStatus />
          <RefreshSettingsPopover v-if="hasMachineScope" />
          <HelpCenterDialog :features="runtimeFeatures" :owner="currentUser.role === 'owner'" />
          <LanguageSwitch />
          <Button v-if="setupPending" variant="ghost" size="sm" @click="router.push('/setup')">{{ t('setup.title') }}</Button>
          <ThemeSwitch />
          <WeatherPreviewControl />
          <Tooltip>
            <TooltipTrigger as-child>
              <Button variant="ghost" size="icon-sm" as-child>
                <a href="https://github.com/lcy0828/dst-admin-go" target="_blank" rel="noopener noreferrer" :aria-label="t('app.openGithubRepository')">
                  <GitFork />
                </a>
              </Button>
            </TooltipTrigger>
            <TooltipContent>{{ t('app.githubRepository') }}</TooltipContent>
          </Tooltip>
        </div>
      </header>

      <RoomManagementScopeNotice v-if="hasMachineScope && showFleetControls && route.path.startsWith('/rooms')" />

      <div class="bg-muted/30 min-h-0 flex-1 overflow-auto">
        <main id="main-content-v2" class="mx-auto w-full max-w-[1440px] px-4 pt-6 pb-24 md:px-6 lg:px-8 lg:pt-8" tabindex="-1">
          <Alert v-if="setupPending" class="mb-4">
            <AlertTitle>{{ t('setup.title') }}</AlertTitle>
            <AlertDescription>{{ t('setup.resume') }}</AlertDescription>
            <AlertAction><Button variant="outline" @click="router.push('/setup')">{{ t('setup.return') }}</Button></AlertAction>
          </Alert>
          <RouterView :key="`${['/mods', '/dashboard', '/servers/performance', '/worlds/settings'].includes(route.path) ? route.path : route.fullPath}:${route.path === '/dashboard' ? '' : managementScopeRevision}`" />
        </main>
      </div>
      <RoomUpdateProgress />
    </SidebarInset>
    <AIFloatingAssistant />

    <Dialog v-model:open="profileOpen">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ t('app.profile') }}</DialogTitle>
          <DialogDescription>{{ t('app.profileDescription') }}</DialogDescription>
        </DialogHeader>
        <div class="flex items-center gap-3">
          <Avatar size="lg"><AvatarFallback>{{ userInitial }}</AvatarFallback></Avatar>
          <div class="flex flex-col"><strong>{{ currentUser.username || t('app.administrator') }}</strong><span class="text-muted-foreground text-sm">{{ t(currentUser.role === 'owner' ? 'team.roles.owner' : 'app.systemAdministrator') }}</span></div>
        </div>
      </DialogContent>
    </Dialog>

    <PasswordDialog v-model:open="passwordOpen" />
  </SidebarProvider>
  <GameUpdateDialog />
</template>
