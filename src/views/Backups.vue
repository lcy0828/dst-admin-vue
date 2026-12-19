<template>
  <div class="flex min-w-0 flex-col gap-6">
    <header class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 class="text-2xl font-semibold">{{ $t('backups.title') }}</h1>
      </div>
      <UiButton v-if="workspace === 'backups'" variant="outline" :disabled="busy" @click="openImports()">
        <UploadIcon data-icon="inline-start" />
        {{ $t('backups.actions.import') }}
      </UiButton>
      <UiButton v-else variant="outline" :disabled="importEditor?.applying" @click="workspace = 'backups'">
        <ArrowLeftIcon data-icon="inline-start" />
        {{ $t('backups.actions.backToBackups') }}
      </UiButton>
    </header>

    <Tabs v-if="workspace === 'backups'" v-model="backupCategory" class="flex min-w-0 flex-col gap-4">
      <TabsList class="h-auto w-full flex-wrap sm:w-fit">
        <TabsTrigger value="saves" :disabled="busy" class="flex-1 sm:flex-none">
          <DatabaseBackupIcon data-icon="inline-start" />
          {{ $t('backups.tabs.saveBackups') }}
        </TabsTrigger>
        <TabsTrigger value="system" :disabled="busy" class="flex-1 sm:flex-none">
          <ShieldCheckIcon data-icon="inline-start" />
          {{ $t('backups.tabs.systemSnapshots') }}
        </TabsTrigger>
        <TabsTrigger value="vault" :disabled="busy" class="flex-1 sm:flex-none">
          <CloudIcon data-icon="inline-start" />
          {{ $t('backupVault.title') }}
        </TabsTrigger>
      </TabsList>
      <DistributedBackupPanel :category="backupCategory" v-if="backupCategory !== 'vault'" :current-room-id="currentRoomId" @room-change="currentRoomId = $event" @vault="!busy && (backupCategory = 'vault')" @prepared="openImports" @busy="busy = $event" />
      <BackupVaultPanel v-else @prepared="openImports" @upload="openImports()" @saves="backupCategory = 'saves'" @busy="busy = $event" />
    </Tabs>
    <SaveImportsPanel v-else ref="importEditor" :prepared-import="preparedImport" :create-only="Boolean(preparedImport && !preparedImport.allowReplace)" @rooms-changed="workspace = 'backups'" />
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import { ArrowLeftIcon, CloudIcon, DatabaseBackupIcon, ShieldCheckIcon, UploadIcon } from '@lucide/vue'
import { Button as UiButton } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import DistributedBackupPanel from '@/views/backups/DistributedBackupPanel.vue'
import BackupVaultPanel from '@/views/backups/BackupVaultPanel.vue'
import SaveImportsPanel from '@/views/backups/SaveImportsPanel.vue'

defineOptions({ name: 'BackupManagement' })

const workspace = ref('backups')
const busy = ref(false)
const currentRoomId = ref('')
const importEditor = ref(null)
const backupCategory = ref(useRoute().query.tab === 'vault' ? 'vault' : 'saves')
const preparedImport = ref(null)

function openImports(result = null) {
  preparedImport.value = result
  workspace.value = 'imports'
}
</script>
