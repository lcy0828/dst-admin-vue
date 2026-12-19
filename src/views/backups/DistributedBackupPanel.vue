<template>
  <section class="flex min-w-0 flex-col gap-4" aria-labelledby="backup-catalog-title">
    <div class="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
      <div>
        <h2 id="backup-catalog-title" class="text-base font-semibold">{{ t(categoryMessage('title')) }}</h2>
        <p class="mt-0.5 text-sm text-muted-foreground">{{ t(categoryMessage('description')) }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <UiButton v-if="!isSystemCategory" :disabled="!selectedRoomId || loading || operationRunning" @click="openCreateDialog">
          <DatabaseBackup data-icon="inline-start" />
          {{ t('backups.actions.create') }}
        </UiButton>
        <UiButton variant="outline" :disabled="!selectedRoomId || loading" @click="loadSets">
          <Spinner v-if="loading" data-icon="inline-start" />
          <RefreshCw v-else data-icon="inline-start" />
          {{ t('common.actions.refresh') }}
        </UiButton>
      </div>
    </div>

    <RoomScopeSelect v-model="selectedRoomId" :rooms="rooms" :loading="loadingRooms" :disabled="operationRunning" />
    <RoomBackupCoverage v-if="selectedRoomId" ref="coveragePanel" :room-id="selectedRoomId" @status="coverage = $event" @vault="emit('vault')" />
    <p v-if="preparingImport" role="status" class="flex items-center gap-2 text-sm"><Spinner />{{ t('backupVault.preparing') }}</p>

    <BackupSchedulePanel v-if="selectedRoomId && !isSystemCategory" :key="selectedRoomId" :room-id="selectedRoomId" />

    <Alert v-if="error" variant="destructive">
      <CircleAlert />
      <AlertTitle>{{ t('distributed.backups.loadFailed') }}</AlertTitle>
      <AlertDescription>{{ error }}</AlertDescription>
      <AlertAction class="max-sm:col-span-full max-sm:col-start-1 max-sm:row-auto max-sm:justify-start max-sm:pt-1">
        <UiButton variant="outline" size="sm" :disabled="loading || loadingRooms" @click="!rooms.length ? loadRooms() : loadSets()">
          {{ t('common.actions.retry') }}
        </UiButton>
      </AlertAction>
    </Alert>

    <Alert v-if="partialLoadError">
      <CircleAlert />
      <AlertTitle>{{ t('backups.catalog.partialLoadTitle') }}</AlertTitle>
      <AlertDescription>{{ partialLoadError }}</AlertDescription>
      <AlertAction class="max-sm:col-span-full max-sm:col-start-1 max-sm:row-auto max-sm:justify-start max-sm:pt-1">
        <UiButton variant="outline" size="sm" :disabled="loading" @click="loadSets">{{ t('common.actions.retry') }}</UiButton>
      </AlertAction>
    </Alert>

    <Alert v-if="operationsError">
      <CircleAlert />
      <AlertTitle>{{ t('distributed.backups.operationsLoadFailed') }}</AlertTitle>
      <AlertDescription>{{ operationsError }}</AlertDescription>
      <AlertAction class="max-sm:col-span-full max-sm:col-start-1 max-sm:row-auto max-sm:justify-start max-sm:pt-1">
        <UiButton variant="outline" size="sm" :disabled="loading" @click="loadSets">{{ t('common.actions.retry') }}</UiButton>
      </AlertAction>
    </Alert>

    <Alert v-if="recoveryOperations.length" variant="destructive">
      <TriangleAlert />
      <AlertTitle>{{ t('distributed.backups.recoveryRequiredTitle', { count: recoveryOperations.length }) }}</AlertTitle>
      <AlertDescription>{{ t('distributed.backups.recoveryRequiredDescription') }}</AlertDescription>
      <AlertAction class="max-sm:col-span-full max-sm:col-start-1 max-sm:row-auto max-sm:justify-start max-sm:pt-1">
        <UiButton variant="outline" size="sm" :disabled="operationRunning" @click="recoverOperation(recoveryOperations[0])">
          <Spinner v-if="recoveringOperationId === recoveryOperations[0].id" data-icon="inline-start" />
          <History v-else data-icon="inline-start" />
          {{ t('distributed.backups.retryRecovery') }}
        </UiButton>
      </AlertAction>
    </Alert>

    <div v-if="loading && visibleBackupItems.length === 0" class="flex flex-col gap-2" :aria-label="t('distributed.backups.loading')">
      <Skeleton v-for="index in 4" :key="index" class="h-12 w-full" />
    </div>

    <Empty v-else-if="!loading && !error && visibleBackupItems.length === 0">
      <EmptyHeader>
        <EmptyMedia variant="icon"><ShieldCheck v-if="isSystemCategory" /><DatabaseBackup v-else /></EmptyMedia>
        <EmptyTitle>{{ t(categoryMessage('emptyTitle')) }}</EmptyTitle>
        <EmptyDescription>{{ t(categoryMessage('emptyDescription')) }}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <UiButton v-if="!selectedRoomId" @click="router.push('/rooms/settings')">{{ t('rooms.list.create') }}</UiButton>
        <UiButton v-else-if="!isSystemCategory" :disabled="operationRunning" @click="openCreateDialog">
          <DatabaseBackup data-icon="inline-start" />
          {{ t('backups.actions.create') }}
        </UiButton>
        <UiButton v-else variant="outline" @click="loadSets">
          <RefreshCw data-icon="inline-start" />
          {{ t('common.actions.refresh') }}
        </UiButton>
        <UiButton v-if="!selectedRoomId" variant="outline" @click="emit('vault')">{{ t('backupVault.findRoom') }}</UiButton>
      </EmptyContent>
    </Empty>

    <div v-else class="overflow-x-auto rounded-lg border">
      <UiTable class="min-w-[1040px]">
        <TableHeader>
          <TableRow>
            <TableHead>{{ t('distributed.backups.columns.name') }}</TableHead>
            <TableHead>{{ t('backups.catalog.columns.source') }}</TableHead>
            <TableHead>{{ t('distributed.backups.columns.status') }}</TableHead>
            <TableHead>{{ t('backups.catalog.columns.worlds') }}</TableHead>
            <TableHead>{{ t('distributed.backups.columns.size') }}</TableHead>
            <TableHead>{{ t('distributed.backups.columns.createdAt') }}</TableHead>
            <TableHead class="text-right">{{ t('common.fields.actions') }}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="backupSet in visibleBackupItems" :key="`${backupSet.source}-${backupSet.id}`">
            <TableCell>
              <div class="flex min-w-56 flex-col gap-1">
                <span class="font-medium">{{ backupSet.name }}</span>
                <span class="text-xs text-muted-foreground">{{ backupSet.source === 'legacy' ? t('backups.catalog.historyRecord') : t('backups.catalog.completeRoom') }}</span>
              </div>
            </TableCell>
            <TableCell>
              <Badge variant="outline">{{ backupSourceLabel(backupSet.kind) }}</Badge>
            </TableCell>
            <TableCell>
              <div class="flex min-w-32 flex-col items-start gap-1">
                <Badge :variant="setStatusVariant(backupSet.status, backupSet.artifactState)">{{ setStatusLabel(backupSet.status, backupSet.artifactState) }}</Badge>
                <Badge v-if="backupSet.source !== 'legacy'" variant="outline">{{ contentKindLabel(backupSet) }}</Badge>
                <span v-if="backupSet.status === 'creating' && latestOperation(backupSet.id)" class="text-xs text-muted-foreground">{{ operationPhaseLabel(latestOperation(backupSet.id).phase) }}</span>
                <span v-if="failureMessage(backupSet)" class="max-w-64 text-xs text-destructive">{{ failureMessage(backupSet) }}</span>
                <span v-if="backupSet.barrierReleaseState === 'unconfirmed'" class="max-w-64 text-xs text-destructive">{{ t('distributed.backups.releaseStates.unconfirmed') }}</span>
                <UiButton v-if="latestOperation(backupSet.id)?.status === 'recovery_required'" size="xs" variant="outline" :disabled="operationRunning" @click="recoverOperation(latestOperation(backupSet.id))">
                  <Spinner v-if="recoveringOperationId === latestOperation(backupSet.id).id" data-icon="inline-start" />
                  <History v-else data-icon="inline-start" />
                  {{ t('distributed.backups.retryRecovery') }}
                </UiButton>
              </div>
            </TableCell>
            <TableCell>{{ backupSet.source === 'legacy' ? t('backups.catalog.completeRoom') : t('backups.catalog.worldCount', { verified: verifiedParts(backupSet), total: backupSet.parts?.length || 0 }) }}</TableCell>
            <TableCell>{{ formatBytes(backupSet.size) }}</TableCell>
            <TableCell class="min-w-44 text-xs text-muted-foreground">{{ formatTime(backupSet.createdAt) }}</TableCell>
            <TableCell>
              <div class="flex flex-wrap justify-end gap-1">
                <UiButton v-if="backupSet.source !== 'legacy'" size="sm" variant="outline" @click="openDetails(backupSet)">
                  <Eye data-icon="inline-start" />
                  {{ t('distributed.backups.details') }}
                </UiButton>
                <UiButton size="sm" :disabled="!restorable(backupSet) || operationRunning || loading" :title="!backupSet.restorable ? t('distributed.backups.notRestorable') : undefined" @click="openRestoreDialog(backupSet)">
                  <History data-icon="inline-start" />
                  {{ t('distributed.backups.restore') }}
                </UiButton>
                <template v-if="!coverage?.unsupported && usableBackupSet(backupSet)">
                  <UiButton size="sm" variant="outline" :disabled="operationRunning || loading" @click="prepareBackup(backupSet, true)">
                    {{ t('backupVault.newRoom') }}
                  </UiButton>
                  <UiButton size="icon-sm" variant="outline" :title="t('backupVault.copy')" :disabled="operationRunning || loading" @click="prepareBackup(backupSet, false)">
                    <CloudUpload />
                    <span class="sr-only">{{ t('backupVault.copy') }}</span>
                  </UiButton>
                </template>
                <UiButton size="icon-sm" variant="outline" :title="t('backups.actions.download')" :disabled="Boolean(downloadingBackupId) || backupSet.status !== 'verified'" @click="downloadBackup(backupSet)">
                  <Spinner v-if="downloadingBackupId === backupSet.id" data-icon="inline-start" />
                  <Download v-else data-icon="inline-start" />
                  <span class="sr-only">{{ t('backups.actions.download') }}</span>
                </UiButton>
                <UiButton size="icon-sm" variant="destructive" :title="t('backups.actions.delete')" :disabled="operationRunning" @click="deleteBackup(backupSet)">
                  <Trash2 data-icon="inline-start" />
                  <span class="sr-only">{{ t('backups.actions.delete') }}</span>
                </UiButton>
              </div>
            </TableCell>
          </TableRow>
        </TableBody>
      </UiTable>
    </div>

    <Dialog v-model:open="createDialogOpen">
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{{ t('distributed.backups.createDialog.title') }}</DialogTitle>
          <DialogDescription>{{ t('distributed.backups.createDialog.description') }}</DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <Field>
            <FieldLabel>{{ t('distributed.backups.createDialog.mode') }}</FieldLabel>
            <ToggleGroup type="single" :model-value="backupMode" variant="outline" class="grid w-full grid-cols-1 sm:grid-cols-2" @update:model-value="setBackupMode">
              <ToggleGroupItem value="hot-consistent" class="w-full">
                <Flame data-icon="inline-start" />
                {{ t('distributed.backups.createDialog.modeOptions.hot') }}
              </ToggleGroupItem>
              <ToggleGroupItem value="cold-consistent" class="w-full">
                <Snowflake data-icon="inline-start" />
                {{ t('distributed.backups.createDialog.modeOptions.cold') }}
              </ToggleGroupItem>
            </ToggleGroup>
            <FieldDescription>{{ t(`distributed.backups.createDialog.modeDescriptions.${backupModeKey}`) }}</FieldDescription>
          </Field>
          <Field>
            <FieldLabel for="distributed-backup-name">{{ t('distributed.backups.createDialog.name') }}</FieldLabel>
            <UiInput id="distributed-backup-name" v-model="backupName" maxlength="128" :placeholder="t('distributed.backups.createDialog.namePlaceholder')" />
            <FieldDescription>{{ t('distributed.backups.createDialog.nameDescription') }}</FieldDescription>
          </Field>
        </FieldGroup>
        <Alert>
          <TriangleAlert v-if="backupMode === 'cold-consistent'" />
          <Flame v-else />
          <AlertTitle>{{ t(`distributed.backups.createDialog.requirementTitles.${backupModeKey}`) }}</AlertTitle>
          <AlertDescription>{{ t(`distributed.backups.createDialog.requirementDescriptions.${backupModeKey}`) }}</AlertDescription>
        </Alert>
        <DialogFooter>
          <UiButton variant="outline" :disabled="operationRunning" @click="createDialogOpen = false">{{ t('common.actions.cancel') }}</UiButton>
          <UiButton :disabled="operationRunning" @click="createSet">
            <Spinner v-if="operationRunning" data-icon="inline-start" />
            {{ t(`distributed.backups.createDialog.confirm.${backupModeKey}`) }}
          </UiButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog v-model:open="detailsDialogOpen">
      <DialogScrollContent class="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{{ detailsSet?.name || t('distributed.backups.detailsDialog.title') }}</DialogTitle>
          <DialogDescription>{{ t('distributed.backups.detailsDialog.description') }}</DialogDescription>
        </DialogHeader>
        <div v-if="detailsLoading" class="flex flex-col gap-2">
          <Skeleton v-for="index in 4" :key="index" class="h-12 w-full" />
        </div>
        <template v-else-if="detailsSet">
          <Alert v-if="failureMessage(detailsSet)" variant="destructive">
            <TriangleAlert />
            <AlertTitle>{{ t('distributed.backups.failureTitle') }}</AlertTitle>
            <AlertDescription>{{ failureMessage(detailsSet) }}</AlertDescription>
          </Alert>
          <Alert v-else-if="!detailsSet.restorable && backupArtifactState(detailsSet) === 'available'" variant="destructive">
            <TriangleAlert />
            <AlertTitle>{{ t('distributed.backups.notRestorableTitle') }}</AlertTitle>
            <AlertDescription>{{ t('distributed.backups.notRestorable') }}</AlertDescription>
          </Alert>
          <Alert v-if="selectedOperation" :variant="selectedOperation.status === 'recovery_required' || selectedOperation.status === 'failed' ? 'destructive' : 'default'">
            <History />
            <AlertTitle>{{ t('distributed.backups.operationSummary', { kind: operationKindLabel(selectedOperation.kind), status: operationStatusLabel(selectedOperation.status) }) }}</AlertTitle>
            <AlertDescription>{{ t('distributed.backups.operationUpdatedAt', { time: formatTime(selectedOperation.updatedAt) }) }}</AlertDescription>
          </Alert>
          <div class="flex flex-col gap-2 rounded-md border p-3 text-sm"><span class="font-medium">{{ contentKindLabel(detailsSet) }}</span><span>{{ formatTime(detailsSet.createdAt) }} · {{ formatBytes(detailsSet.size) }}</span><div v-for="part in detailsSet.parts || []" :key="part.id" class="flex flex-wrap items-center gap-2"><span>{{ part.worldName || t('distributed.backups.partColumns.world') }}</span><Badge :variant="partStatusVariant(part.status)">{{ partStatusLabel(part.status) }}</Badge><span>{{ formatBytes(part.size) }}</span></div></div>
          <Collapsible class="min-w-0 rounded-md border p-3">
            <CollapsibleTrigger as-child>
              <UiButton type="button" variant="ghost" size="sm" class="group h-auto w-full justify-between gap-2 px-0 py-0 text-sm font-normal hover:bg-transparent">
                <span>{{ t('distributed.backups.technicalDetails') }}</span>
                <ChevronDown data-icon="inline-end" class="shrink-0 transition-transform group-data-[state=open]:rotate-180" />
              </UiButton>
            </CollapsibleTrigger>
            <CollapsibleContent class="flex min-w-0 flex-col gap-4 pt-3">
          <dl class="grid gap-3 text-sm sm:grid-cols-3">
            <div><dt class="text-muted-foreground">{{ t('distributed.backups.columns.mode') }}</dt><dd class="mt-1 font-medium">{{ backupModeLabel(detailsSet.mode) }}</dd></div>
            <div><dt class="text-muted-foreground">{{ t('distributed.backups.detailsDialog.manifest') }}</dt><dd class="mt-1 font-medium">v{{ detailsSet.manifestVersion }}</dd></div>
            <div><dt class="text-muted-foreground">{{ t('distributed.backups.columns.size') }}</dt><dd class="mt-1 font-medium">{{ formatBytes(detailsSet.size) }}</dd></div>
            <div><dt class="text-muted-foreground">{{ t('distributed.backups.detailsDialog.files') }}</dt><dd class="mt-1 font-medium">{{ detailsSet.fileCount }}</dd></div>
            <div><dt class="text-muted-foreground">{{ t('distributed.backups.detailsDialog.contentKind') }}</dt><dd class="mt-1"><Badge :variant="detailsSet.restorable ? 'secondary' : 'destructive'">{{ contentKindLabel(detailsSet) }}</Badge></dd></div>
            <div class="sm:col-span-3"><dt class="text-muted-foreground">{{ t('distributed.backups.detailsDialog.topologyRevision') }}</dt><dd class="mt-1 break-all font-mono text-xs">{{ detailsSet.topologyRevision }}</dd></div>
            <div v-if="detailsSet.mode === 'hot-consistent'" class="sm:col-span-2"><dt class="text-muted-foreground">{{ t('distributed.backups.detailsDialog.barrierId') }}</dt><dd class="mt-1 break-all font-mono text-xs">{{ detailsSet.barrierId || '--' }}</dd></div>
            <div v-if="detailsSet.mode === 'hot-consistent'"><dt class="text-muted-foreground">{{ t('distributed.backups.detailsDialog.snapshot') }}</dt><dd class="mt-1 font-medium tabular-nums">{{ detailsSet.snapshot ?? '--' }}</dd></div>
            <div v-if="detailsSet.barrierAttempts"><dt class="text-muted-foreground">{{ t('distributed.backups.attempts') }}</dt><dd class="mt-1">{{ detailsSet.barrierAttempts }}</dd></div>
            <div v-if="detailsSet.barrierReleaseState"><dt class="text-muted-foreground">{{ t('distributed.backups.releaseLabel') }}</dt><dd class="mt-1">{{ t(`distributed.backups.releaseStates.${detailsSet.barrierReleaseState}`) }}</dd></div>
            <div v-if="detailsSet.failurePhase"><dt class="text-muted-foreground">{{ t('distributed.backups.failurePhase') }}</dt><dd class="mt-1">{{ operationPhaseLabel(detailsSet.failurePhase) }}</dd></div>
            <div v-if="selectedOperation"><dt class="text-muted-foreground">{{ t('distributed.backups.operationPhase') }}</dt><dd class="mt-1 font-medium">{{ operationPhaseLabel(selectedOperation.phase) }}</dd></div>
            <div v-if="selectedOperation?.protectionSetId" class="sm:col-span-2"><dt class="text-muted-foreground">{{ t('distributed.backups.protectionSet') }}</dt><dd class="mt-1 break-all font-mono text-xs">{{ selectedOperation.protectionSetId }}</dd></div>
          </dl>
          <Collapsible v-if="detailsSet.failure || detailsSet.validationError || selectedOperation?.failure">
            <CollapsibleTrigger as-child><UiButton variant="outline" size="sm">{{ t('distributed.backups.technicalDetails') }}</UiButton></CollapsibleTrigger>
            <CollapsibleContent><pre class="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words text-xs">{{ technicalDetails }}</pre></CollapsibleContent>
          </Collapsible>
          <div class="overflow-x-auto rounded-lg border">
            <UiTable class="min-w-[680px]">
              <TableHeader><TableRow><TableHead>{{ t('distributed.backups.partColumns.world') }}</TableHead><TableHead>{{ t('distributed.backups.partColumns.target') }}</TableHead><TableHead>{{ t('distributed.backups.partColumns.status') }}</TableHead><TableHead>{{ t('distributed.backups.partColumns.barrier') }}</TableHead><TableHead>{{ t('distributed.backups.columns.size') }}</TableHead><TableHead>SHA-256</TableHead></TableRow></TableHeader>
              <TableBody>
                <TableRow v-for="part in detailsSet.parts || []" :key="part.id">
                  <TableCell>
                    <div class="flex min-w-56 flex-col items-start gap-1">
                      <span class="font-medium">{{ part.worldName }}</span>
                      <span class="text-xs text-muted-foreground">{{ part.shard }}</span>
                      <template v-if="part.restorable">
                        <span class="font-mono text-xs text-muted-foreground">{{ t('distributed.backups.saveEvidence.session', { value: part.sessionId }) }}</span>
                        <span class="font-mono text-xs text-muted-foreground">{{ t('distributed.backups.saveEvidence.latestSnapshot', { value: part.latestSnapshot }) }}</span>
                        <Badge variant="outline">{{ part.hasShardIndex ? t('distributed.backups.saveEvidence.shardIndexPresent') : t('distributed.backups.saveEvidence.shardIndexMissing') }}</Badge>
                      </template>
                      <span v-else class="text-xs text-muted-foreground">{{ contentKindLabel(part) }}</span>
                      <span v-if="part.failure || part.validationError" class="max-w-72 break-words text-xs text-destructive">{{ part.failure || part.validationError }}</span>
                    </div>
                  </TableCell>
                  <TableCell>{{ part.targetId === 'local' ? t('distributed.infrastructure.providerKinds.local') : part.targetId }}</TableCell>
                  <TableCell><Badge :variant="partStatusVariant(part.status)">{{ partStatusLabel(part.status) }}</Badge></TableCell>
                  <TableCell>
                    <div v-if="detailsSet.mode === 'hot-consistent'" class="flex min-w-64 flex-col gap-1 text-xs">
                      <span>{{ t('distributed.backups.detailsDialog.snapshotTransition', { before: part.snapshotBefore ?? '--', after: part.snapshotAfter ?? '--' }) }}</span>
                      <span class="font-mono text-muted-foreground">{{ part.barrierSessionId || '--' }} · {{ part.barrierInstanceId || '--' }}</span>
                      <span class="text-muted-foreground">{{ formatTime(part.barrierCompletedAt) }}</span>
                    </div>
                    <span v-else class="text-muted-foreground">--</span>
                  </TableCell>
                  <TableCell>{{ formatBytes(part.size) }}</TableCell>
                  <TableCell class="max-w-56 truncate font-mono text-xs" :title="part.sha256">{{ part.sha256 || '--' }}</TableCell>
                </TableRow>
              </TableBody>
            </UiTable>
          </div>
            </CollapsibleContent>
          </Collapsible>
        </template>
        <DialogFooter><UiButton variant="outline" @click="detailsDialogOpen = false">{{ t('common.actions.close') }}</UiButton></DialogFooter>
      </DialogScrollContent>
    </Dialog>

    <Dialog v-model:open="restoreDialogOpen">
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{{ t('distributed.backups.restoreDialog.title') }}</DialogTitle>
          <DialogDescription>{{ t('distributed.backups.restoreDialog.description') }}</DialogDescription>
        </DialogHeader>
        <div v-if="selectedSet" class="break-words text-sm">
          <p class="font-medium">{{ [selectedRoom?.name, selectedRoom?.directoryName].filter(Boolean).join(' · ') }}</p>
          <p class="text-muted-foreground">{{ selectedSet.name }} · {{ formatTime(selectedSet.createdAt) }}</p>
        </div>
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>{{ t('distributed.backups.restoreDialog.overwriteTitle') }}</AlertTitle>
          <AlertDescription>{{ t('distributed.backups.restoreDialog.overwriteDescription') }}</AlertDescription>
        </Alert>
        <DialogFooter>
          <UiButton variant="outline" :disabled="operationRunning" @click="restoreDialogOpen = false">{{ t('common.actions.cancel') }}</UiButton>
          <UiButton variant="destructive" :disabled="operationRunning || !canRestore" @click="restoreSet">
            <Spinner v-if="operationRunning" data-icon="inline-start" />
            {{ t('distributed.backups.restoreDialog.confirm') }}
          </UiButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>
</template>

<script setup>
import RoomScopeSelect from '@/components/layout/RoomScopeSelect.vue'
import { preferredRoomId } from '@/lib/pageScope.mjs'
import { useRoute, useRouter } from 'vue-router'
const roomRoute = useRoute()
const router = useRouter()
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, CircleAlert, CloudUpload, DatabaseBackup, Download, Eye, Flame, History, RefreshCw, ShieldCheck, Snowflake, Trash2, TriangleAlert } from '@lucide/vue'
import { toast } from 'vue-sonner'
import BackupSchedulePanel from './BackupSchedulePanel.vue'
import RoomBackupCoverage from '@/components/rooms/RoomBackupCoverage.vue'
import { backupsV2API, backupSetsV2API, backupVaultV2API, roomsV2API } from '@/api/v2'
import { usableBackupSet, validBackupJob, vaultActionError } from '@/lib/backupVault.mjs'
import { backupArtifactState, backupFailureMessage, verifiedBackupParts } from '@/lib/backupResults.mjs'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { formatSystemDateTime } from '@/lib/dateTime.mjs'
import { confirmAction } from '@/lib/feedback'
import { waitForV2Job } from '@/api/v2ConfigurationAdapters'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button as UiButton } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogScrollContent, DialogTitle } from '@/components/ui/dialog'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input as UiInput } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { Table as UiTable, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

const { locale, t } = useI18n()
const emit = defineEmits(['prepared', 'vault', 'busy', 'room-change'])
const coverage = ref(null)
const coveragePanel = ref(null)
const preparingImport = ref(false)
let disposed = false
onBeforeUnmount(() => {
  disposed = true
  requestSequence++
  roomRequestSequence++
  detailsRequestSequence++
})
const props = defineProps({
  currentRoomId: String,
  category: {
    type: String,
    default: 'saves',
    validator: value => ['saves', 'system'].includes(value)
  }
})
const rooms = ref([])
const selectedRoomId = ref('')
const sets = ref([])
const legacyBackups = ref([])
const operations = ref([])
const selectedSet = ref(null)
const detailsSet = ref(null)
const loadingRooms = ref(false)
const loading = ref(false)
const detailsLoading = ref(false)
const operationRunning = ref(false)
const error = ref('')
const partialLoadError = ref('')
const operationsError = ref('')
const downloadingBackupId = ref('')
const createDialogOpen = ref(false)
const detailsDialogOpen = ref(false)
const restoreDialogOpen = ref(false)
const backupName = ref('')
const backupMode = ref('hot-consistent')
const recoveringOperationId = ref('')
let requestSequence = 0
let roomRequestSequence = 0
let detailsRequestSequence = 0
let loadedSetsRoomId = ''

const recoveryOperations = computed(() => operations.value.filter(operation => operation.status === 'recovery_required'))
const backupModeKey = computed(() => backupMode.value === 'hot-consistent' ? 'hot' : 'cold')
const selectedOperation = computed(() => detailsSet.value ? latestOperation(detailsSet.value.id) : null)
const technicalDetails = computed(() => [...new Set([detailsSet.value?.failure, detailsSet.value?.validationError, selectedOperation.value?.failure].filter(Boolean))].join('\n'))
const selectedRoom = computed(() => rooms.value.find(room => String(room.id) === selectedRoomId.value) || null)
const isSystemCategory = computed(() => props.category === 'system')
const backupItems = computed(() => [
  ...sets.value.map(item => ({ ...item, source: 'set' })),
  ...legacyBackups.value.map(item => ({
    ...item,
    source: 'legacy',
    roomName: selectedRoom.value?.name || '',
    restorable: item.status === 'verified'
  }))
].sort((left, right) => new Date(right.createdAt || 0).getTime() - new Date(left.createdAt || 0).getTime()))
const visibleBackupItems = computed(() => backupItems.value.filter(item => (
  isSystemCategory.value ? backupCategory(item.kind) === 'system' : backupCategory(item.kind) === 'saves'
)))
const canRestore = computed(() => restoreDialogOpen.value && !loading.value && currentItem(selectedSet.value) && restorable(selectedSet.value))

function currentItem(item) {
  return Boolean(item?.id && item.roomId === selectedRoomId.value && selectedRoom.value &&
    visibleBackupItems.value.some(row => row.id === item.id && row.source === item.source && row.roomId === item.roomId &&
      row.roomName === item.roomName && row.name === item.name && row.createdAt === item.createdAt && restorable(row)))
}

function restorable(item) {
  return item?.status === 'verified' && item.restorable === true && backupArtifactState(item) === 'available'
}

function backupCategory(kind) {
  return String(kind || '').trim().toLowerCase() === 'protection' ? 'system' : 'saves'
}

function backupSourceLabel(kind) {
  const normalized = String(kind || '').trim().toLowerCase()
  const known = ['manual', 'snapshot', 'protection', 'upload', 'imported', 'import']
  return t(`backups.catalog.sources.${known.includes(normalized) ? normalized : 'other'}`)
}

function categoryMessage(name) {
  return `backups.catalog.categories.${isSystemCategory.value ? 'system' : 'saves'}.${name}`
}

async function loadRooms() {
  const sequence = ++roomRequestSequence
  loadingRooms.value = true
  error.value = ''
  try {
    const response = await roomsV2API.controlPlaneList()
    if (sequence !== roomRequestSequence) return false
    rooms.value = response.items || []
    if (!rooms.value.some(room => String(room.id) === selectedRoomId.value)) {
      selectedRoomId.value = preferredRoomId(rooms.value, props.currentRoomId || roomRoute.query.roomId)
    }
    return true
  } catch (cause) {
    if (sequence !== roomRequestSequence) return false
    error.value = cause.message || t('common.errors.unknown')
    return false
  } finally {
    if (sequence === roomRequestSequence) loadingRooms.value = false
  }
}

async function loadSets() {
  if (!selectedRoomId.value) {
    requestSequence += 1
    sets.value = []
    legacyBackups.value = []
    operations.value = []
    partialLoadError.value = ''
    operationsError.value = ''
    loading.value = false
    loadedSetsRoomId = ''
    return { setsLoaded: true, operationsLoaded: true }
  }
  const roomId = selectedRoomId.value
  if (loadedSetsRoomId === roomId) void coveragePanel.value?.refresh()
  if (loadedSetsRoomId !== roomId) {
    sets.value = []
    legacyBackups.value = []
    operations.value = []
    selectedSet.value = null
  }
  const sequence = ++requestSequence
  loading.value = true
  error.value = ''
  partialLoadError.value = ''
  operationsError.value = ''
  try {
    const [setsResult, legacyResult, operationsResult] = await Promise.allSettled([
      backupSetsV2API.list(roomId),
      backupsV2API.list(roomId),
      backupSetsV2API.operations(roomId)
    ])
    if (sequence !== requestSequence) return

    const setsLoaded = setsResult.status === 'fulfilled'
    const legacyLoaded = legacyResult.status === 'fulfilled'
    sets.value = setsLoaded ? (setsResult.value.items || []) : []
    legacyBackups.value = legacyLoaded ? (legacyResult.value.items || []) : []
    loadedSetsRoomId = roomId

    const catalogFailures = [setsResult, legacyResult]
      .filter(result => result.status === 'rejected')
      .map(result => result.reason?.message || t('common.errors.unknown'))
    if (!setsLoaded && !legacyLoaded) error.value = catalogFailures.join('; ')
    else partialLoadError.value = catalogFailures.join('; ')

    if (operationsResult.status === 'fulfilled') {
      operations.value = operationsResult.value.items || []
    } else {
      operationsError.value = operationsResult.reason?.message || t('common.errors.unknown')
    }
    return { setsLoaded, catalogLoaded: setsLoaded || legacyLoaded, operationsLoaded: operationsResult.status === 'fulfilled' }
  } finally {
    if (sequence === requestSequence) loading.value = false
  }
}

async function prepareBackup(item, createRoom) {
  if (operationRunning.value || loading.value || coverage.value?.unsupported || !currentItem(item) || !usableBackupSet(item)) return
  if (!createRoom && !coverage.value?.configured) {
    emit('vault')
    return
  }
  operationRunning.value = true
  preparingImport.value = createRoom
  emit('busy', true)
  try {
    if (createRoom) {
      const result = await backupVaultV2API.importSet(item.id)
      if (disposed) return
      if (!result?.import?.id || !validBackupJob(result.job, 'save-import.analyze', result.import.id)) throw new Error(t('backupVault.unknownResult'))
      emit('prepared', result)
    } else {
      const job = await backupVaultV2API.replicate(item.id)
      if (!validBackupJob(job, 'backup-vault.replicate') || (job.roomId && job.roomId !== item.roomId)) throw new Error(t('backupVault.unknownResult'))
      if (['failed', 'canceled'].includes(job.status)) throw new Error(t('backupVault.failed'))
      if (!disposed) toast.success(t('backupVault.submitted'))
    }
  } catch (cause) {
    if (!disposed) toast.error(vaultActionError(cause, t, locale.value))
  } finally {
    preparingImport.value = false
    operationRunning.value = false
    emit('busy', false)
  }
}

function openCreateDialog() {
  backupName.value = ''
  backupMode.value = 'hot-consistent'
  createDialogOpen.value = true
}

function setBackupMode(value) {
  if (value === 'cold-consistent' || value === 'hot-consistent') backupMode.value = value
}

async function createSet() {
  if (!selectedRoomId.value || operationRunning.value) return
  operationRunning.value = true
  try {
    const job = await backupSetsV2API.create(selectedRoomId.value, backupName.value.trim(), backupMode.value)
    await waitForV2Job(job, 10 * 60 * 1000)
    createDialogOpen.value = false
    const refreshed = await loadSets()
    if (refreshed?.setsLoaded) toast.success(t('distributed.backups.feedback.created'))
    else toast.warning(t('distributed.backups.feedback.createdRefreshFailed'))
  } catch (cause) {
    toast.error(t('distributed.backups.feedback.createFailed', { error: createBackupError(cause) }))
  } finally {
    operationRunning.value = false
  }
}

function createBackupError(cause) {
  const code = cause?.context?.targetErrorCode
  if (code === 'BACKUP_HOT_UNAVAILABLE' || code === 'BACKUP_SNAPSHOT_BARRIER_FAILED') {
    return t('distributed.backups.errors.hotUnavailable')
  }
  return cause?.message || t('common.errors.unknown')
}

async function openDetails(backupSet) {
  const sequence = ++detailsRequestSequence
  detailsSet.value = backupSet
  detailsDialogOpen.value = true
  detailsLoading.value = true
  try {
    const value = await backupSetsV2API.get(backupSet.id)
    if (sequence !== detailsRequestSequence || !detailsDialogOpen.value) return
    if (value?.id !== backupSet.id || value.roomId !== selectedRoomId.value) throw new Error(t('common.errors.unknown'))
    detailsSet.value = value
  } catch (cause) {
    if (sequence !== detailsRequestSequence) return
    toast.error(t('distributed.backups.feedback.detailsFailed', { error: cause.message || t('common.errors.unknown') }))
  } finally {
    if (sequence === detailsRequestSequence) detailsLoading.value = false
  }
}

function openRestoreDialog(backupSet) {
  if (operationRunning.value || loading.value || !currentItem(backupSet) || !restorable(backupSet)) {
    toast.error(backupSet?.validationError || t('distributed.backups.notRestorable'))
    return
  }
  selectedSet.value = backupSet
  restoreDialogOpen.value = true
}

async function restoreSet() {
  if (!canRestore.value || operationRunning.value) return
  const target = selectedSet.value
  const confirmation = selectedSet.value.roomName
  operationRunning.value = true
  try {
    const job = target.source === 'legacy'
      ? await backupsV2API.restore(target.id, confirmation)
      : await backupSetsV2API.restore(target.id, confirmation)
    await waitForV2Job(job, 15 * 60 * 1000)
    if (disposed || selectedRoomId.value !== target.roomId) return
    restoreDialogOpen.value = false
    const refreshedState = await loadSets()
    if (disposed || selectedRoomId.value !== target.roomId) return
    const operation = target.source === 'legacy' ? null : latestOperation(target.id)
    if (target.source === 'legacy') toast.success(t('distributed.backups.feedback.restored'))
    else if (!refreshedState?.setsLoaded || !refreshedState.operationsLoaded || !operation) toast.warning(t('distributed.backups.feedback.operationStateUnknown'))
    else if (operation.status === 'recovery_required') toast.warning(t('distributed.backups.feedback.recoveryPending'))
    else if (operation.kind !== 'restore' || operation.status !== 'succeeded') toast.warning(t('distributed.backups.feedback.operationStateUnknown'))
    else toast.success(t('distributed.backups.feedback.restored'))
  } catch (cause) {
    if (disposed || selectedRoomId.value !== target.roomId) return
    toast.error(t('distributed.backups.feedback.restoreFailed', { error: cause.message || t('common.errors.unknown') }))
  } finally {
    operationRunning.value = false
  }
}

async function downloadBackup(backup) {
  if (!backup?.id || downloadingBackupId.value) return
  downloadingBackupId.value = backup.id
  let objectURL = ''
  try {
    const api = backup.source === 'legacy' ? backupsV2API : backupSetsV2API
    const blob = await api.downloadBlob(backup.id)
    objectURL = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = objectURL
    link.download = `${backup.name}.zip`
    document.body.appendChild(link)
    link.click()
    link.remove()
    toast.success(t('backups.feedback.downloading', { name: backup.name }))
  } catch (cause) {
    toast.error(t('backups.feedback.downloadFailed', { error: cause.message || t('common.errors.unknown') }))
  } finally {
    if (objectURL) URL.revokeObjectURL(objectURL)
    downloadingBackupId.value = ''
  }
}

async function deleteBackup(backup) {
  if (operationRunning.value) return
  try {
    await confirmAction(
      t('backups.feedback.deleteConfirm', { name: backup.name }),
      t('backups.feedback.deleteTitle'),
      {
        confirmButtonText: t('backups.feedback.deleteButton'),
        cancelButtonText: t('common.actions.cancel'),
        type: 'warning'
      }
    )
  } catch {
    return
  }
  operationRunning.value = true
  try {
    const api = backup.source === 'legacy' ? backupsV2API : backupSetsV2API
    await api.delete(backup.id, backup.name)
    await loadSets()
    toast.success(t('backups.feedback.deleted'))
  } catch (cause) {
    toast.error(t('backups.feedback.deleteFailed', { error: cause.message || t('common.errors.unknown') }))
  } finally {
    operationRunning.value = false
  }
}

async function recoverOperation(operation) {
  if (!operation?.id || operationRunning.value) return
  operationRunning.value = true
  recoveringOperationId.value = operation.id
  try {
    const job = await backupSetsV2API.recoverOperation(operation.id)
    await waitForV2Job(job, 15 * 60 * 1000)
    const refreshedState = await loadSets()
    const refreshed = operations.value.find(item => item.id === operation.id)
    if (!refreshedState?.setsLoaded || !refreshedState.operationsLoaded || !refreshed) toast.warning(t('distributed.backups.feedback.operationStateUnknown'))
    else if (refreshed.status === 'recovery_required') toast.warning(t('distributed.backups.feedback.recoveryPending'))
    else toast.success(t('distributed.backups.feedback.recovered'))
  } catch (cause) {
    await loadSets()
    toast.error(t('distributed.backups.feedback.recoverFailed', { error: cause.message || t('common.errors.unknown') }))
  } finally {
    operationRunning.value = false
    recoveringOperationId.value = ''
  }
}

function latestOperation(setID) {
  return operations.value.find(operation => operation.setId === setID) || null
}

function operationStatusLabel(value) {
  const known = ['running', 'succeeded', 'rolled_back', 'recovery_required', 'failed']
  return t(`distributed.backups.operationStatuses.${known.includes(value) ? value : 'unknown'}`)
}

function operationKindLabel(value) {
  const known = ['create', 'restore']
  return t(`distributed.backups.operationKinds.${known.includes(value) ? value : 'unknown'}`)
}

function operationPhaseLabel(value) {
  const known = ['planned', 'barrier_preparing', 'barrier_arming', 'barrier_retrying', 'transferring', 'barrier_committing', 'barrier_waiting', 'stopping', 'staging', 'protecting', 'preparing', 'prepared', 'publishing', 'published', 'completing', 'completed', 'failed', 'rolling_back', 'rollback_completed', 'resuming', 'rolled_back', 'recovered']
  return t(`distributed.backups.operationPhases.${known.includes(value) ? value : 'unknown'}`)
}

function backupModeLabel(value) {
  return t(`distributed.backups.modes.${value === 'hot-consistent' ? 'hot' : 'cold'}`)
}

function contentKindLabel(value) {
  const artifact = backupArtifactState(value)
  if (artifact !== 'available') return t(`distributed.backups.artifacts.${artifact}`)
  const kind = value?.restorable ? 'gameSave' : value?.contentKind === 'configuration-only' ? 'configurationOnly' : 'unknown'
  return t(`distributed.backups.contentKinds.${kind}`)
}

function setStatusLabel(value, artifact) {
  if (artifact === 'missing' || artifact === 'corrupt') return t('distributed.backups.unavailable')
  const known = ['creating', 'verified', 'partial', 'failed', 'corrupt']
  return t(`distributed.backups.statuses.${known.includes(value) ? value : 'unknown'}`)
}

function setStatusVariant(value, artifact) {
  if (artifact === 'missing' || artifact === 'corrupt') return 'destructive'
  if (value === 'verified') return 'secondary'
  if (value === 'failed' || value === 'corrupt') return 'destructive'
  return 'outline'
}

function partStatusLabel(value) {
  const known = ['pending', 'staging', 'verified', 'failed']
  return t(`distributed.backups.partStatuses.${known.includes(value) ? value : 'unknown'}`)
}

function partStatusVariant(value) {
  if (value === 'verified') return 'secondary'
  if (value === 'failed') return 'destructive'
  return 'outline'
}

function verifiedParts(backupSet) {
  return verifiedBackupParts(backupSet)
}

function failureMessage(value) {
  return backupFailureMessage(value, latestOperation(value.id), t)
}

function formatBytes(value) {
  const bytes = Number(value) || 0
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let amount = bytes
  let index = -1
  do {
    amount /= 1024
    index++
  } while (amount >= 1024 && index < units.length - 1)
  return `${amount.toFixed(amount >= 10 ? 1 : 2)} ${units[index]}`
}

function formatTime(value) {
  return formatSystemDateTime(value, {
    locale: locale.value,
    dateStyle: 'short',
    timeStyle: 'medium'
  })
}

watch(detailsDialogOpen, open => {
  if (!open) {
    detailsRequestSequence++
    detailsLoading.value = false
    detailsSet.value = null
  }
}, { flush: 'sync' })
watch([selectedRoomId, isSystemCategory], () => {
  createDialogOpen.value = false
  restoreDialogOpen.value = false
  detailsDialogOpen.value = false
  selectedSet.value = null
}, { flush: 'sync' })
watch(selectedRoomId, roomId => {
  coverage.value = null
  emit('room-change', roomId)
  void loadSets()
})

onMounted(async () => {
  await loadRooms()
})
</script>
