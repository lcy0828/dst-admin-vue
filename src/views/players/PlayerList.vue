<template>
  <div class="player-list-page">
    <div class="page-header">
      <div class="title-container"><h1>{{ $t('players.list.title') }}</h1></div>
      <div class="action-buttons">
        <UiButton size="sm" variant="outline" @click="activityOpen = true">{{ $t('activity.title') }}</UiButton>
        <UiButton size="sm" variant="outline" @click="inventoryLookupOpen = true">{{ $t('inventory.byId') }}</UiButton>
        <UiButton size="sm" @click="refreshPlayerData" :disabled="loading || refreshing"><Spinner v-if="refreshing" data-icon="inline-start" /><RefreshCw v-else data-icon="inline-start" />{{ $t('players.actions.refresh') }}</UiButton>
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <UiButton size="sm" variant="outline">
              {{ $t('players.actions.more') }}
              <ChevronDown data-icon="inline-end" />
            </UiButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem v-if="canManagePlayerSelf" @select="$router.push({ name: 'PlayerSelfService', query: filterForm.archive_name ? { roomId: filterForm.archive_name } : {} })">
              <UserRoundCheck />{{ $t('playerSelf.title') }}
            </DropdownMenuItem>
            <DropdownMenuItem @select="showPlayerRefreshSettings"><Settings2 />{{ $t('players.actions.refreshSettings') }}</DropdownMenuItem>
            <DropdownMenuItem @select="showUpdateDialog"><Upload />{{ $t('players.actions.manualUpdate') }}</DropdownMenuItem>
            <DropdownMenuItem @select="showSessionSelect"><Globe2 />{{ $t('players.actions.defaultTaskWorld') }}</DropdownMenuItem>
            <DropdownMenuItem @select="showScheduleDialog"><Clock3 />{{ $t('players.actions.addSchedule') }}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Badge v-if="activeSessionName">{{ $t('players.list.taskWorld', { world: activeSessionLabel }) }}</Badge>
      </div>
    </div>

    <Card class="filter-card">
      <CardHeader><CardTitle>{{ $t('players.list.filterTitle') }}</CardTitle></CardHeader>
      <CardContent>
        <FieldGroup class="filter-form">
          <RoomScopeSelect v-model="filterForm.archive_name" :rooms="archiveOptions.map(room => ({ id: room.value, name: room.label }))" allow-all @update:model-value="selectRoomFilter" />
          <Field>
            <FieldLabel for="player-session-scope">{{ $t('players.list.sessionScope') }}</FieldLabel>
            <UiSelect v-model="filterForm.scope" @update:model-value="handleFilter">
              <SelectTrigger id="player-session-scope" class="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="current">{{ $t('players.list.currentSession') }}</SelectItem>
                  <SelectItem value="history">{{ $t('players.list.previousSessions') }}</SelectItem>
                </SelectGroup>
              </SelectContent>
            </UiSelect>
          </Field>
          <Field>
            <FieldLabel for="player-status-filter">{{ $t('players.fields.status') }}</FieldLabel>
            <UiSelect v-model="statusFilter" @update:model-value="handleFilter">
              <SelectTrigger id="player-status-filter" class="w-full"><SelectValue :placeholder="$t('players.list.allStatuses')" /></SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem :value="ALL_FILTER">{{ $t('players.list.allStatuses') }}</SelectItem>
                  <SelectItem value="online">{{ $t('players.statuses.online') }}</SelectItem>
                  <SelectItem value="stale">{{ $t('players.statuses.stale') }}</SelectItem>
                  <SelectItem value="offline">{{ $t('players.statuses.offline') }}</SelectItem>
                </SelectGroup>
              </SelectContent>
            </UiSelect>
          </Field>
          <Field>
            <FieldLabel for="player-character-filter">{{ $t('players.fields.character') }}</FieldLabel>
            <UiSelect v-model="characterFilter" @update:model-value="handleFilter">
              <SelectTrigger id="player-character-filter" class="w-full"><SelectValue :placeholder="$t('players.list.allCharacters')" /></SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem :value="ALL_FILTER">{{ $t('players.list.allCharacters') }}</SelectItem>
                  <SelectItem v-for="character in characterOptions" :key="character.value" :value="character.value">{{ character.label }}</SelectItem>
                </SelectGroup>
              </SelectContent>
            </UiSelect>
          </Field>
          <Field>
            <FieldLabel for="player-keyword-filter">{{ $t('players.fields.keyword') }}</FieldLabel>
            <InputGroup><InputGroupAddon><SearchIcon /></InputGroupAddon><InputGroupInput id="player-keyword-filter" v-model="filterForm.keyword" :placeholder="$t('players.list.searchPlaceholder')" @keyup.enter="handleFilter" /></InputGroup>
          </Field>
          <div class="filter-actions"><UiButton @click="handleFilter"><SearchIcon data-icon="inline-start" />{{ $t('players.actions.search') }}</UiButton><UiButton variant="outline" @click="resetFilter">{{ $t('players.actions.reset') }}</UiButton></div>
        </FieldGroup>
      </CardContent>
    </Card>

    <Card class="table-card">
      <CardHeader class="table-operations">
        <div><CardTitle>{{ $t('players.list.title') }}</CardTitle><CardDescription>{{ $t('players.list.total', { count: pagination.total }) }}</CardDescription></div>
        <CardAction class="flex flex-wrap items-center gap-2">
          <Popover>
            <PopoverTrigger as-child>
              <UiButton size="sm" variant="outline">
                <SlidersHorizontal data-icon="inline-start" />
                {{ $t('players.actions.columnSettings') }}
              </UiButton>
            </PopoverTrigger>
            <PopoverContent align="end" class="w-64 p-3">
              <div class="mb-2 flex items-center justify-between gap-2">
                <span class="text-sm font-medium">{{ $t('players.actions.columnSettings') }}</span>
                <UiButton v-if="hasCustomColumns" size="xs" variant="ghost" @click="resetVisibleColumns">{{ $t('players.actions.resetColumns') }}</UiButton>
              </div>
              <p class="mb-3 text-xs text-muted-foreground">{{ $t('players.list.columnsHint') }}</p>
              <div class="flex flex-col gap-2">
                <label v-for="column in columnOptions" :key="column.id" class="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox :model-value="isColumnVisible(column.id)" @update:model-value="checked => setColumnVisible(column.id, checked)" />
                  <span>{{ columnLabel(column) }}</span>
                </label>
              </div>
            </PopoverContent>
          </Popover>
          <UiButton size="sm" @click="exportPlayerData" :disabled="loading || Boolean(loadError)"><Download data-icon="inline-start" />{{ $t('players.actions.export') }}</UiButton>
        </CardAction>
      </CardHeader>
      <CardContent>
        <Alert v-if="loadError" variant="destructive" class="mb-4">
          <TriangleAlert />
          <AlertTitle>{{ $t('players.list.loadFailedTitle') }}</AlertTitle>
          <AlertDescription>{{ loadErrorText }}</AlertDescription>
          <AlertAction><UiButton size="sm" variant="outline" :disabled="loading" @click="fetchPlayerList">{{ $t('players.actions.retry') }}</UiButton></AlertAction>
        </Alert>
        <Alert v-else-if="collectionError" variant="destructive" class="mb-4">
          <TriangleAlert />
          <AlertTitle>{{ $t('players.list.currentRefreshFailedTitle') }}</AlertTitle>
          <AlertDescription class="break-words">{{ $t('players.list.currentRefreshFailedDescription', { error: collectionErrorText }) }}</AlertDescription>
          <AlertAction class="flex flex-wrap gap-2 max-sm:col-span-full max-sm:col-start-1 max-sm:row-auto max-sm:justify-start max-sm:pt-1">
            <UiButton size="sm" variant="outline" @click="openRoomDiagnostics"><Stethoscope data-icon="inline-start" />{{ $t('players.actions.openDiagnostics') }}</UiButton>
            <UiButton size="sm" variant="outline" :disabled="loading || refreshing" @click="refreshPlayerData">{{ $t('players.actions.retry') }}</UiButton>
          </AlertAction>
        </Alert>
        <Alert v-else-if="partialFailures.length > 0" class="mb-4">
          <TriangleAlert />
          <AlertTitle>{{ $t('players.list.partialTitle') }}</AlertTitle>
          <AlertDescription class="break-words">{{ partialFailureText }}</AlertDescription>
          <AlertAction class="flex flex-wrap gap-2 max-sm:col-span-full max-sm:col-start-1 max-sm:row-auto max-sm:justify-start max-sm:pt-1">
            <UiButton size="sm" variant="outline" @click="openRoomDiagnostics"><Stethoscope data-icon="inline-start" />{{ $t('players.actions.openDiagnostics') }}</UiButton>
            <UiButton size="sm" variant="outline" :disabled="loading" @click="fetchPlayerList">{{ $t('players.actions.retry') }}</UiButton>
          </AlertAction>
        </Alert>
        <p v-if="filterForm.scope === 'history'" class="mb-3 text-sm text-muted-foreground">{{ $t('players.list.previousSessionsHint') }}</p>
        <Alert v-if="collectionWarnings.length && !loadError && !collectionError" class="mb-4">
          <TriangleAlert />
          <AlertTitle>{{ $t('players.list.currentRefreshFailedTitle') }}</AlertTitle>
          <AlertDescription>{{ $t('players.list.currentRefreshFailedDescription', { error: collectionWarnings.join('；') }) }}</AlertDescription>
          <AlertAction class="max-sm:col-span-full max-sm:col-start-1 max-sm:row-auto max-sm:justify-start max-sm:pt-1">
            <UiButton size="sm" variant="outline" :disabled="loading || refreshing" @click="refreshPlayerData">{{ $t('players.actions.retry') }}</UiButton>
          </AlertAction>
        </Alert>
        <Alert v-if="pausedWorlds.length && !loadError" class="mb-4">
          <AlertTitle>{{ $t('players.list.samplingPausedTitle') }}</AlertTitle>
          <AlertDescription>{{ $t('players.list.samplingPausedDescription') }}</AlertDescription>
          <AlertAction class="max-sm:col-span-full max-sm:col-start-1 max-sm:row-auto max-sm:justify-start max-sm:pt-1">
            <UiButton size="sm" variant="outline" @click="$router.push('/servers/workspace')">{{ $t('players.actions.openWorkspace') }}</UiButton>
          </AlertAction>
        </Alert>
        <div v-if="loading" class="loading-state"><Spinner /><span>{{ $t('players.list.loading') }}</span></div>
        <div v-else-if="!loadError && playerList.length > 0" class="table-wrap">
          <UiTable>
            <TableHeader>
              <TableRow>
                <TableHead v-if="isColumnVisible('roomAndWorld')">{{ $t(filterForm.archive_name ? 'players.fields.world' : 'players.fields.roomAndWorld') }}</TableHead>
                <TableHead>{{ $t('players.fields.playerName') }}</TableHead>
                <TableHead v-if="isColumnVisible('kuId')">KU ID</TableHead>
                <TableHead v-if="isColumnVisible('character')">{{ $t('players.fields.character') }}</TableHead>
                <TableHead v-if="isColumnVisible('days')" :title="$t('players.sorting.daysHint')">{{ $t('players.fields.days') }}</TableHead>
                <TableHead v-if="isColumnVisible('status')">{{ $t('players.fields.status') }}</TableHead>
                <TableHead v-if="isColumnVisible('network')">{{ $t('players.fields.network') }}</TableHead>
                <TableHead v-if="isColumnVisible('steamId')">Steam ID</TableHead>
                <TableHead v-if="isColumnVisible('firstSeen')">{{ $t('players.fields.firstSeen') }}</TableHead>
                <TableHead v-if="isColumnVisible('lastSeen')">{{ $t('players.fields.lastSeen') }}</TableHead>
                <TableHead class="action-column">{{ $t('players.fields.action') }}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow v-for="player in playerList" :key="`${player.room_id}:${player.id}:${player.history_id}`">
                <TableCell v-if="isColumnVisible('roomAndWorld')">
                  <div class="flex min-w-20 max-w-44 flex-col gap-1 whitespace-normal break-words">
                    <span v-if="!filterForm.archive_name">{{ player.archive_name }}</span>
                    <div class="flex flex-wrap items-center gap-1">
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger as-child>
                            <span tabindex="0" :class="{ 'text-xs text-muted-foreground': !filterForm.archive_name }">{{ playerWorldLabel(player) }}</span>
                          </TooltipTrigger>
                          <TooltipContent>{{ playerWorldHint(player) }}</TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                      <TooltipProvider v-if="player.presence_conflict">
                        <Tooltip>
                          <TooltipTrigger as-child>
                            <Badge variant="destructive"><TriangleAlert />{{ $t('players.list.presenceConflict') }}</Badge>
                          </TooltipTrigger>
                          <TooltipContent>{{ $t('players.list.presenceConflictDescription', { worlds: player.observed_world_ids.join(', ') }) }}</TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <UiButton class="max-w-56 justify-start px-1" variant="ghost" size="sm" :title="$t('players.actions.details')" :disabled="player.historical" @click="viewPlayerDetail(player)">
                    <CharacterAvatar :prefab="player.prefab" :name="player.player_name" :player="player" />
                    <span class="player-name-cell"><span class="truncate">{{ player.player_name }}</span><Crown v-if="player.is_admin" :title="$t('players.list.administrator')" /><UserRoundCheck v-if="player.is_friend" :title="$t('players.list.friend')" /></span>
                  </UiButton>
                </TableCell>
                <TableCell v-if="isColumnVisible('kuId')" class="mono-cell">{{ player.user_id || player.id }}</TableCell>
                <TableCell v-if="isColumnVisible('character')"><Badge variant="outline">{{ getCharacterName(player) }}</Badge></TableCell>
                <TableCell v-if="isColumnVisible('days')">{{ player.player_age ?? '—' }}</TableCell>
                <TableCell v-if="isColumnVisible('status')">
                  <div class="flex min-w-32 flex-col items-start gap-1">
                    <Badge :variant="getPlayerPresenceMeta(player).variant">{{ getPlayerPresenceMeta(player).label }}</Badge>
                    <span class="text-xs text-muted-foreground" :title="getPlayerStatusNote(player, false)">{{ getPlayerStatusNote(player) }}</span>
                  </div>
                </TableCell>
                <TableCell v-if="isColumnVisible('network')"><Badge v-if="isPlayerOnline(player.status)" :variant="getNetworkBadgeVariant(player.net_score)">{{ getNetworkQuality(player.net_score) }}</Badge><span v-else>-</span></TableCell>
                <TableCell v-if="isColumnVisible('steamId')">
                  <div class="steam-actions"><UiButton variant="ghost" size="sm" @click="copySteamID(player.net_id)">{{ formatSteamID(player.net_id) }}</UiButton><UiButton variant="ghost" size="icon-xs" :title="$t('players.actions.viewOnSteam')" :aria-label="$t('players.actions.viewPlayerOnSteam')" @click="openSteamProfile(player.net_id)"><ExternalLink /></UiButton></div>
                </TableCell>
                <TableCell v-if="isColumnVisible('firstSeen')"><PlayerRecordTime :value="player.first_seen" /></TableCell>
                <TableCell v-if="isColumnVisible('lastSeen')"><PlayerRecordTime :value="player.last_seen" /></TableCell>
                <TableCell class="action-column">
                  <div class="row-actions">
                    <PlayerActionMenu v-if="!player.historical" :player="player" @updated="refreshPlayerAfterAction(player, $event)" @player-state-refreshed="fetchPlayerList" />
                  </div>
                </TableCell>
              </TableRow>
            </TableBody>
          </UiTable>
        </div>
        <Empty v-else-if="!loadError">
          <EmptyHeader>
            <EmptyMedia variant="icon"><Users /></EmptyMedia>
            <EmptyTitle>{{ $t(hasActiveFilters ? 'players.list.emptyFilteredTitle' : 'players.list.emptyTitle') }}</EmptyTitle>
            <EmptyDescription>{{ $t(hasActiveFilters ? 'players.list.emptyFilteredDescription' : 'players.list.emptyDescription') }}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <div class="flex flex-wrap justify-center gap-2">
              <UiButton v-if="hasActiveFilters" variant="outline" @click="resetFilter">{{ $t('players.actions.reset') }}</UiButton>
              <UiButton variant="outline" :disabled="loading || refreshing" @click="refreshPlayerData"><RefreshCw data-icon="inline-start" />{{ $t('players.actions.refresh') }}</UiButton>
            </div>
          </EmptyContent>
        </Empty>

      </CardContent>
      <CardFooter v-if="!loading && !loadError && pagination.total > 0" class="pagination-bar">
        <div class="page-size-control">
          <span>{{ $t('players.list.perPage') }}</span>
          <UiSelect :model-value="String(pagination.page_size)" @update:model-value="value => handleSizeChange(Number(value))">
            <SelectTrigger id="player-page-size" class="w-[76px]" :aria-label="$t('players.list.perPageAria')"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="10">10</SelectItem>
                <SelectItem value="20">20</SelectItem>
                <SelectItem value="50">50</SelectItem>
                <SelectItem value="100">100</SelectItem>
              </SelectGroup>
            </SelectContent>
          </UiSelect>
        </div>
        <Pagination :page="pagination.page" :total="pagination.total" :items-per-page="pagination.page_size" show-edges @update:page="handleCurrentChange">
          <PaginationContent v-slot="{ items }">
            <PaginationPrevious />
            <template v-for="(item, index) in items" :key="index">
              <PaginationItem v-if="item.type === 'page'" :value="item.value" :is-active="item.value === pagination.page">{{ item.value }}</PaginationItem>
              <PaginationEllipsis v-else :index="index" />
            </template>
            <PaginationNext />
          </PaginationContent>
        </Pagination>
      </CardFooter>
    </Card>

    <Sheet v-model:open="playerDetailVisible" @update:open="handlePlayerDetailOpenChange">
      <SheetContent side="right" class="player-detail-sheet">
        <SheetHeader><SheetTitle>{{ $t('players.detail.title') }}</SheetTitle><SheetDescription>{{ $t('players.detail.description') }}</SheetDescription></SheetHeader>
        <ScrollArea class="player-detail-scroll">
          <div v-if="currentPlayer" class="player-detail">
            <div class="player-detail-heading">
              <CharacterAvatar :prefab="currentPlayer.prefab" :name="currentPlayer.player_name" :player="currentPlayer" size="lg" />
              <div><div class="detail-player-name"><strong>{{ currentPlayer.player_name || currentPlayer.user_id }}</strong><Badge :variant="getPlayerPresenceMeta(currentPlayer).variant">{{ getPlayerPresenceMeta(currentPlayer).label }}</Badge></div><span>{{ getCharacterName(currentPlayer) }} · {{ currentPlayer.archive_name }} / {{ playerWorldLabel(currentPlayer) }}</span></div>
            </div>
            <Alert v-if="currentPlayer.presence_conflict" variant="destructive">
              <TriangleAlert />
              <AlertTitle>{{ $t('players.detail.presenceConflictTitle') }}</AlertTitle>
              <AlertDescription>{{ $t('players.detail.presenceConflictDescription', { worlds: currentPlayer.observed_world_ids.join(', ') }) }}</AlertDescription>
            </Alert>
            <Alert v-if="currentPlayer.status === 'stale'">
              <Clock3 />
              <AlertTitle>{{ $t('players.detail.staleTitle') }}</AlertTitle>
              <AlertDescription>{{ $t('players.detail.staleDescription', { time: formatDate(currentPlayer.presence_observed_at) }) }}</AlertDescription>
            </Alert>
            <dl class="player-description-grid">
              <div><dt>{{ $t('players.fields.playerId') }}</dt><dd>{{ currentPlayer.id }}</dd></div><div><dt>KU ID</dt><dd>{{ currentPlayer.user_id }}</dd></div>
              <div><dt>{{ $t('players.fields.playerName') }}</dt><dd>{{ currentPlayer.player_name }}</dd></div><div><dt>{{ $t('players.fields.archive') }}</dt><dd>{{ currentPlayer.archive_name }}</dd></div>
              <div><dt>{{ $t('players.fields.character') }}</dt><dd>{{ getCharacterName(currentPlayer) }}</dd></div><div :title="$t('players.sorting.daysHint')"><dt>{{ $t('players.fields.days') }}</dt><dd>{{ currentPlayer.player_age ?? '—' }}</dd></div>
              <div><dt>{{ $t('players.fields.statusChanged') }}</dt><dd>{{ formatDate(currentPlayer.status_change) }}</dd></div><div><dt>Steam ID</dt><dd><UiButton variant="link" size="sm" class="h-auto max-w-full shrink px-0 whitespace-normal break-all text-left" @click="copySteamID(currentPlayer.net_id)">{{ currentPlayer.net_id }}</UiButton></dd></div>
              <div><dt>{{ $t('players.fields.network') }}</dt><dd>{{ isPlayerOnline(currentPlayer.status) ? getNetworkQuality(currentPlayer.net_score) : '-' }}</dd></div>
              <div><dt>{{ $t('players.fields.firstSeen') }}</dt><dd>{{ formatDate(currentPlayer.first_seen) }}</dd></div><div><dt>{{ $t('players.fields.lastSeen') }}</dt><dd>{{ formatDate(currentPlayer.last_seen) }}</dd></div>
              <div><dt>{{ $t('players.fields.lastConnected') }}</dt><dd>{{ formatDate(currentPlayer.last_connected_at) }}</dd></div><div><dt>{{ $t('players.fields.lastDisconnected') }}</dt><dd>{{ formatDate(currentPlayer.last_disconnected_at) }}</dd></div>
              <div><dt>{{ $t('players.fields.createdAt') }}</dt><dd>{{ formatDate(currentPlayer.created_at) }}</dd></div><div><dt>{{ $t('players.fields.lastRefreshed') }}</dt><dd>{{ formatDate(currentPlayer.last_refreshed_at) }}</dd></div>
              <div><dt>{{ $t('players.fields.presenceObservedAt') }}</dt><dd>{{ formatDate(currentPlayer.presence_observed_at) }}</dd></div>
            </dl>
            <Separator />
            <section class="flex items-center justify-between gap-3"><h3>{{ $t('players.actions.playerActions') }}</h3>
              <UiButton variant="outline" size="sm" @click="openDetailPlayerActions">{{ $t('players.quick.trigger') }}<ChevronRight data-icon="inline-end" /></UiButton>
            </section>
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>

    <PlayerActionMenu v-if="actionPanelPlayer" :player="actionPanelPlayer" hide-trigger :open-request="actionPanelRequest" @updated="refreshPlayerAfterAction(actionPanelPlayer, $event)" @player-state-refreshed="fetchPlayerList" />

    <UiDialog v-model:open="banDialogVisible">
      <DialogContent><DialogHeader><DialogTitle>{{ $t('players.dialogs.ban.title') }}</DialogTitle><DialogDescription>{{ currentPlayer?.player_name || '' }}</DialogDescription></DialogHeader>
        <FieldGroup><Field :data-invalid="Boolean(banFormError)"><FieldLabel for="ban-reason">{{ $t('players.fields.banReason') }}</FieldLabel><UiTextarea id="ban-reason" v-model="banForm.reason" rows="3" :placeholder="$t('players.dialogs.ban.reasonPlaceholder')" :aria-invalid="Boolean(banFormError)" /><FieldError v-if="banFormError">{{ banFormErrorText }}</FieldError></Field>
          <Field><FieldLabel for="ban-duration">{{ $t('players.fields.banDuration') }}</FieldLabel><UiSelect v-model="banForm.duration"><SelectTrigger id="ban-duration"><SelectValue /></SelectTrigger><SelectContent><SelectGroup><SelectItem v-for="duration in banDurations" :key="duration.value" :value="duration.value">{{ duration.label }}</SelectItem></SelectGroup></SelectContent></UiSelect></Field>
        </FieldGroup>
        <DialogFooter><UiButton variant="outline" @click="banDialogVisible = false">{{ $t('players.actions.cancel') }}</UiButton><UiButton variant="destructive" @click="confirmBanPlayer" :disabled="banning"><Spinner v-if="banning" data-icon="inline-start" />{{ $t('players.actions.confirmBan') }}</UiButton></DialogFooter>
      </DialogContent>
    </UiDialog>

    <UiDialog v-model:open="godModeDialogVisible">
      <DialogContent><DialogHeader><DialogTitle>{{ $t('players.dialogs.godMode.title') }}</DialogTitle><DialogDescription>{{ $t('players.dialogs.godMode.player', { player: currentPlayer?.player_name || '' }) }}</DialogDescription></DialogHeader>
        <Field orientation="horizontal"><FieldContent><FieldLabel for="god-mode-enabled">{{ $t('players.operations.godMode') }}</FieldLabel><FieldDescription>{{ $t(godModeForm.enabled ? 'players.values.enabled' : 'players.values.disabled') }}</FieldDescription></FieldContent><UiSwitch id="god-mode-enabled" v-model="godModeForm.enabled" /></Field>
        <DialogFooter><UiButton variant="outline" @click="godModeDialogVisible = false">{{ $t('players.actions.cancel') }}</UiButton><UiButton @click="confirmGodMode" :disabled="settingGodMode"><Spinner v-if="settingGodMode" data-icon="inline-start" />{{ $t('players.actions.confirm') }}</UiButton></DialogFooter>
      </DialogContent>
    </UiDialog>

    <UiDialog v-model:open="creativeModeDialogVisible">
      <DialogContent><DialogHeader><DialogTitle>{{ $t('players.dialogs.creativeMode.title') }}</DialogTitle><DialogDescription>{{ $t('players.dialogs.creativeMode.player', { player: currentPlayer?.player_name || '' }) }}</DialogDescription></DialogHeader>
        <Field orientation="horizontal"><FieldContent><FieldLabel for="creative-mode-enabled">{{ $t('players.operations.creativeMode') }}</FieldLabel><FieldDescription>{{ $t(creativeModeForm.enabled ? 'players.values.enabled' : 'players.values.disabled') }}</FieldDescription></FieldContent><UiSwitch id="creative-mode-enabled" v-model="creativeModeForm.enabled" /></Field>
        <DialogFooter><UiButton variant="outline" @click="creativeModeDialogVisible = false">{{ $t('players.actions.cancel') }}</UiButton><UiButton @click="confirmCreativeMode" :disabled="settingCreativeMode"><Spinner v-if="settingCreativeMode" data-icon="inline-start" />{{ $t('players.actions.confirm') }}</UiButton></DialogFooter>
      </DialogContent>
    </UiDialog>

    <UiDialog v-model:open="sessionSelectDialogVisible">
      <DialogContent><DialogHeader><DialogTitle>{{ $t('players.dialogs.session.title') }}</DialogTitle><DialogDescription>{{ $t('players.dialogs.session.description') }}</DialogDescription></DialogHeader>
        <FieldGroup><Field><FieldLabel for="player-session">{{ $t('players.fields.gameWorld') }}</FieldLabel><UiSelect v-model="selectedSessionName"><SelectTrigger id="player-session"><SelectValue :placeholder="$t('players.dialogs.session.placeholder')" /></SelectTrigger><SelectContent><SelectGroup><SelectItem v-for="session in sessionList" :key="session.key" :value="session.key">{{ session.name }} · {{ getWorldState(session.state) }}</SelectItem></SelectGroup></SelectContent></UiSelect></Field></FieldGroup>
        <Alert v-if="sessionList.length === 0" variant="destructive"><TriangleAlert /><AlertTitle>{{ $t('players.dialogs.session.empty') }}</AlertTitle></Alert>
        <DialogFooter><UiButton variant="outline" @click="sessionSelectDialogVisible = false">{{ $t('players.actions.cancel') }}</UiButton><UiButton @click="confirmSessionSelect">{{ $t('players.actions.confirm') }}</UiButton></DialogFooter>
      </DialogContent>
    </UiDialog>

    <UiDialog v-model:open="refreshSettingsDialogVisible">
      <DialogContent><DialogHeader><DialogTitle>{{ $t('players.dialogs.refreshSettings.title') }}</DialogTitle><DialogDescription>{{ $t('players.dialogs.refreshSettings.description') }}</DialogDescription></DialogHeader>
        <div v-if="refreshSettingsLoading" class="loading-state refresh-settings-loading"><Spinner />{{ $t('players.dialogs.refreshSettings.loading') }}</div>
        <Alert v-else-if="refreshSettingsLoadError" variant="destructive"><TriangleAlert /><AlertTitle>{{ $t('players.dialogs.refreshSettings.loadFailed') }}</AlertTitle><AlertDescription>{{ errorDetail(refreshSettingsLoadError) }}</AlertDescription></Alert>
        <FieldGroup v-else>
          <Field><FieldLabel for="player-refresh-room">{{ $t('players.fields.refreshRoom') }}</FieldLabel><UiSelect v-model="refreshSettingsForm.room_id" @update:model-value="loadPlayerRefreshSettings"><SelectTrigger id="player-refresh-room"><SelectValue :placeholder="$t('players.dialogs.refreshSettings.roomPlaceholder')" /></SelectTrigger><SelectContent><SelectGroup><SelectItem v-for="archive in archiveOptions" :key="archive.value" :value="archive.value">{{ archive.label }}</SelectItem></SelectGroup></SelectContent></UiSelect></Field>
          <Field orientation="horizontal"><FieldContent><FieldLabel for="player-refresh-enabled">{{ $t('players.fields.autoRefresh') }}</FieldLabel><FieldDescription>{{ $t('players.dialogs.refreshSettings.enabledDescription') }}</FieldDescription></FieldContent><UiSwitch id="player-refresh-enabled" v-model="refreshSettingsForm.enabled" /></Field>
          <Field><FieldLabel for="player-refresh-interval">{{ $t('players.fields.refreshInterval') }}</FieldLabel><UiSelect v-model="refreshSettingsForm.interval_seconds"><SelectTrigger id="player-refresh-interval"><SelectValue /></SelectTrigger><SelectContent><SelectGroup><SelectItem v-for="option in refreshIntervalOptions" :key="option.value" :value="option.value">{{ option.label }}</SelectItem></SelectGroup></SelectContent></UiSelect></Field>
        </FieldGroup>
        <DialogFooter><UiButton variant="outline" @click="refreshSettingsDialogVisible = false">{{ $t('players.actions.cancel') }}</UiButton><UiButton :disabled="refreshSettingsLoading || refreshSettingsSaving || Boolean(refreshSettingsLoadError) || !refreshSettingsTask" @click="savePlayerRefreshSettings"><Spinner v-if="refreshSettingsSaving" data-icon="inline-start" />{{ $t('players.actions.saveRefreshSettings') }}</UiButton></DialogFooter>
      </DialogContent>
    </UiDialog>

    <UiDialog v-model:open="updateDialogVisible">
      <DialogContent><DialogHeader><DialogTitle>{{ $t('players.dialogs.update.title') }}</DialogTitle><DialogDescription>{{ $t('players.dialogs.update.description') }}</DialogDescription></DialogHeader>
        <FieldGroup><Field><FieldLabel for="update-archive">{{ $t('players.fields.archive') }}</FieldLabel><UiSelect v-model="updateForm.archive_name" @update:model-value="onArchiveChange"><SelectTrigger id="update-archive"><SelectValue :placeholder="$t('players.dialogs.update.archivePlaceholder')" /></SelectTrigger><SelectContent><SelectGroup><SelectItem v-for="archive in archiveOptions" :key="archive.value" :value="archive.value">{{ archive.label }}</SelectItem></SelectGroup></SelectContent></UiSelect></Field>
          <Field><FieldLabel for="update-world">{{ $t('players.fields.world') }}</FieldLabel><UiSelect v-model="updateWorldFilter"><SelectTrigger id="update-world" class="w-full"><SelectValue :placeholder="$t('players.dialogs.update.allWorlds')" /></SelectTrigger><SelectContent><SelectGroup><SelectItem :value="ALL_FILTER">{{ $t('players.dialogs.update.allWorlds') }}</SelectItem><SelectItem v-for="world in worldOptions" :key="world.value" :value="world.value">{{ world.label }}</SelectItem></SelectGroup></SelectContent></UiSelect><FieldDescription>{{ $t('players.dialogs.update.allWorldsDescription') }}</FieldDescription></Field></FieldGroup>
        <DialogFooter><UiButton variant="outline" @click="updateDialogVisible = false">{{ $t('players.actions.cancel') }}</UiButton><UiButton @click="confirmUpdate" :disabled="updating || !updateForm.archive_name"><Spinner v-if="updating" data-icon="inline-start" />{{ $t('players.actions.startUpdate') }}</UiButton></DialogFooter>
      </DialogContent>
    </UiDialog>

    <UiDialog v-model:open="characterDialogVisible">
      <DialogContent><DialogHeader><DialogTitle>{{ $t('players.dialogs.character.title') }}</DialogTitle><DialogDescription>{{ $t('players.dialogs.character.description', { player: currentPlayer?.player_name || '', character: currentPlayer ? getCharacterName(currentPlayer) : '' }) }}</DialogDescription></DialogHeader>
        <Alert variant="destructive"><TriangleAlert /><AlertTitle>{{ $t('players.dialogs.character.warningTitle') }}</AlertTitle><AlertDescription>{{ $t('players.dialogs.character.warningDescription') }}</AlertDescription></Alert>
        <DialogFooter><UiButton variant="outline" @click="characterDialogVisible = false">{{ $t('players.actions.cancel') }}</UiButton><UiButton @click="confirmChangeCharacter" :disabled="changingCharacter"><Spinner v-if="changingCharacter" data-icon="inline-start" />{{ $t('players.actions.confirmReselect') }}</UiButton></DialogFooter>
      </DialogContent>
    </UiDialog>

    <UiDialog v-model:open="scheduleDialogVisible">
      <DialogContent class="max-w-2xl"><DialogHeader><DialogTitle>{{ $t('players.dialogs.schedule.title') }}</DialogTitle><DialogDescription>{{ $t('players.dialogs.schedule.description') }}</DialogDescription></DialogHeader>
        <FieldGroup>
          <Field :data-invalid="Boolean(scheduleErrors.name)"><FieldLabel for="schedule-name">{{ $t('players.fields.taskName') }}</FieldLabel><UiInput id="schedule-name" v-model="scheduleForm.name" :aria-invalid="Boolean(scheduleErrors.name)" /><FieldError v-if="scheduleErrors.name">{{ scheduleErrorText(scheduleErrors.name) }}</FieldError></Field>
          <Field :data-invalid="Boolean(scheduleErrors.session_name)"><FieldLabel for="schedule-session">{{ $t('players.fields.gameWorld') }}</FieldLabel><UiSelect v-model="scheduleForm.session_name"><SelectTrigger id="schedule-session" :aria-invalid="Boolean(scheduleErrors.session_name)"><SelectValue :placeholder="$t('players.dialogs.schedule.worldPlaceholder')" /></SelectTrigger><SelectContent><SelectGroup><SelectItem v-for="session in sessionList" :key="session.key" :value="session.key">{{ session.name }} · {{ getWorldState(session.state) }}</SelectItem></SelectGroup></SelectContent></UiSelect><FieldError v-if="scheduleErrors.session_name">{{ scheduleErrorText(scheduleErrors.session_name) }}</FieldError></Field>
          <Field :data-invalid="Boolean(scheduleErrors.spec)"><FieldLabel for="schedule-spec">{{ $t('players.fields.schedule') }}</FieldLabel><UiInput id="schedule-spec" v-model="scheduleForm.spec" :placeholder="$t('players.dialogs.schedule.specPlaceholder')" :aria-invalid="Boolean(scheduleErrors.spec)" /><FieldDescription>{{ $t('players.dialogs.schedule.specDescription') }}</FieldDescription><FieldError v-if="scheduleErrors.spec">{{ scheduleErrorText(scheduleErrors.spec) }}</FieldError></Field>
          <Field><FieldLabel for="schedule-description">{{ $t('players.fields.taskDescription') }}</FieldLabel><UiTextarea id="schedule-description" v-model="scheduleForm.description" rows="2" /></Field>
        </FieldGroup>
        <DialogFooter><UiButton variant="outline" @click="scheduleDialogVisible = false">{{ $t('players.actions.cancel') }}</UiButton><UiButton @click="confirmAddSchedule" :disabled="addingSchedule"><Spinner v-if="addingSchedule" data-icon="inline-start" />{{ $t('players.actions.confirmAdd') }}</UiButton></DialogFooter>
      </DialogContent>
    </UiDialog>
    <PlayerActivityDialog v-model:open="activityOpen" :rooms="archiveOptions.map(room => ({ id: room.value, name: room.label }))" :initial-room-id="filterForm.archive_name" />
    <PlayerInventoryDialog v-model:open="inventoryLookupOpen" :rooms="archiveOptions.map(room => ({ id: room.value, name: room.label }))" :initial-room-id="filterForm.archive_name" />
  </div>
</template>

<script>
import RoomScopeSelect from '@/components/layout/RoomScopeSelect.vue'
import { readWorkspaceSelection } from '@/lib/workspacePreferences.mjs';
import { managementScopeTargetId } from '@/lib/managementScope.mjs';
import { ChevronDown, ChevronRight, Clock3, Crown, Download, ExternalLink, Globe2, RefreshCw, Search as SearchIcon, Settings2, SlidersHorizontal, Stethoscope, TriangleAlert, Upload, UserRoundCheck, Users } from '@lucide/vue';
import { toast } from 'vue-sonner';
import { playerApi } from '@/api/playerApi';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button as UiButton } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog as UiDialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input as UiInput } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Pagination, PaginationContent, PaginationEllipsis, PaginationItem, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select as UiSelect, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { Switch as UiSwitch } from '@/components/ui/switch';
import { Table as UiTable, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea as UiTextarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  formatPlayerDate,
  isPlayerOnline,
  PLAYER_BAN_DURATION_IDS,
  PLAYER_CHARACTER_IDS,
  playerBanDurationLabel,
  playerCharacterLabel,
  playerCharacterDisplayLabel,
  playerErrorDetail,
  playerNetworkLabel,
  playerPresenceMeta,
  playerStatusMeta,
  playerWorldStateLabel
} from '@/i18n/playerMessages.js';
import { confirmAction } from '@/lib/feedback';
import CharacterAvatar from '@/components/players/CharacterAvatar.vue';
import PlayerActionMenu from '@/components/players/PlayerActionMenu.vue';
import PlayerInventoryDialog from '@/components/players/PlayerInventoryDialog.vue';
import PlayerActivityDialog from '@/components/players/PlayerActivityDialog.vue';
import PlayerRecordTime from '@/components/players/PlayerRecordTime.vue';
import {
  DEFAULT_VISIBLE_PLAYER_COLUMNS,
  PLAYER_COLUMN_DEFINITIONS,
  readVisiblePlayerColumns,
  saveVisiblePlayerColumns,
  togglePlayerColumn
} from '@/lib/playerColumns.mjs';
import { playerHistoryTime, playerListPresenceTime, playerLocationPending, playerLastWorld } from '@/lib/playerHistoryPresentation.mjs';
import { formatSystemDateTime } from '@/lib/dateTime.mjs';

const ALL_FILTER = '__all__';

export default {
  name: 'PlayerList',
  inject: { canManagePlayerSelf: { from: 'can-manage-player-self', default: false } },
  components: {
    RoomScopeSelect,
    Alert,
    AlertAction,
    AlertDescription,
    AlertTitle,
    Badge,
    Card,
    CardAction,
    CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
    CardTitle,
    CharacterAvatar,
    Checkbox,
    ChevronDown,
    ChevronRight,
    PlayerActionMenu,
    PlayerInventoryDialog,
    PlayerActivityDialog,
    PlayerRecordTime,
    Clock3,
    Crown,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    Download,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
    ExternalLink,
    Field,
    FieldContent,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    Globe2,
    InputGroup,
    InputGroupAddon,
    InputGroupInput,
    Pagination,
    PaginationContent,
    PaginationEllipsis,
    PaginationItem,
    PaginationNext,
    PaginationPrevious,
    Popover,
    PopoverContent,
    PopoverTrigger,
    RefreshCw,
    ScrollArea,
    SearchIcon,
    Settings2,
    SlidersHorizontal,
    Stethoscope,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectTrigger,
    SelectValue,
    Separator,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
    Spinner,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    TriangleAlert,
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
    UiButton,
    UiDialog,
    UiInput,
    UiSelect,
    UiSwitch,
    UiTable,
    UiTextarea,
    Upload,
    UserRoundCheck,
    Users
  },
  data() {
    return {
      inventoryLookupOpen: false,
      activityOpen: false,
      visibleColumns: readVisiblePlayerColumns(),
      // 玩家列表数据
      playerList: [],
      loading: false,
      loadError: null,
      collectionError: null,
      collectionWarnings: [],
      pausedWorlds: [],
      partialFailures: [],

      // 分页参数
      pagination: {
        page: 1,
        page_size: 10,
        total: 0
      },

      // 筛选表单
      filterForm: {
        scope: 'current',
        archive_name: this.$route.query.roomId ?? this.$route.query.archive ?? readWorkspaceSelection(managementScopeTargetId()).roomId,
        status: '',
        prefab: '',
        keyword: this.$route.query.playerId || ''
      },

      // 存档选项
      archiveOptions: [],

      // 玩家详情
      playerDetailVisible: false,
      currentPlayer: null,
      actionPanelPlayer: null,
      actionPanelRequest: 0,



      // 封禁
      banDialogVisible: false,
      banForm: {
        reason: '',
        duration: '1d'
      },
      banFormError: '',
      banning: false,

      // 会话列表
      sessionList: [],
      updateDialogVisible: false,
      updateForm: {
        archive_name: '',
        world_name: ''
      },
      worldOptions: [],
      updating: false,
      refreshing: false,
      refreshSettingsDialogVisible: false,
      refreshSettingsLoading: false,
      refreshSettingsSaving: false,
      refreshSettingsLoadError: null,
      refreshSettingsTask: null,
      refreshSettingsForm: {
        room_id: '',
        enabled: true,
        interval_seconds: '60'
      },

      // 无敌模式
      godModeDialogVisible: false,
      godModeForm: {
        enabled: true
      },
      settingGodMode: false,

      // 制作模式
      creativeModeDialogVisible: false,
      creativeModeForm: {
        enabled: true
      },
      settingCreativeMode: false,

      // 重选人物
      characterDialogVisible: false,
      changingCharacter: false,

      // 定时更新任务
      scheduleDialogVisible: false,
      addingSchedule: false,
      scheduleForm: {
        name: '',
        description: '',
        session_name: '',
        spec: '0 */3 * * * *' // 默认每3分钟执行一次
      },
      scheduleErrors: {},

      // 会话选择
      selectedSessionName: '',
      sessionSelectDialogVisible: false,
      playerRequestSequence: 0,
      archiveRequestSequence: 0,
      sessionRequestSequence: 0,
      refreshSettingsRequestSequence: 0
    };
  },
  async created() {
    this.fetchArchives();
    this.fetchSessions();
    await this.loadInitialPlayerData();
  },

  computed: {
    characterOptions() {
      return PLAYER_CHARACTER_IDS.map(value => ({
        value,
        label: playerCharacterLabel(value, this.$t)
      }));
    },

    banDurations() {
      return PLAYER_BAN_DURATION_IDS.map(value => ({
        value,
        label: playerBanDurationLabel(value, this.$t)
      }));
    },

    refreshIntervalOptions() {
      return [30, 60, 120, 300, 600].map(value => ({
        value: String(value),
        label: this.$t(`players.refreshIntervals.seconds${value}`)
      }));
    },

    loadErrorText() {
      return this.loadError ? playerErrorDetail(this.loadError, this.$t) : '';
    },

    collectionErrorText() {
      return this.collectionError ? playerErrorDetail(this.collectionError, this.$t) : '';
    },

    banFormErrorText() {
      return this.banFormError ? this.$t(`players.validation.${this.banFormError}`) : '';
    },

    // 获取默认的会话名称（Forest1）
    defaultSessionName() {
      if (this.sessionList && this.sessionList.length > 0) {
        // 优先使用包含Forest并且序号为1的会话
        const forestSession = this.sessionList.find(session =>
          session.name.includes('Forest') && session.name.endsWith('1'));

        if (forestSession) {
          return forestSession.key;
        }

        // 如果没有找到Forest1，则使用第一个包含Forest的会话
        const anyForestSession = this.sessionList.find(session => session.name.includes('Forest'));
        if (anyForestSession) {
          return anyForestSession.key;
        }

        // 如果没有包含Forest的会话，使用第一个会话
        return this.sessionList[0].key;
      }
      return '';
    },

    // 当前选中的会话名称
    activeSessionName() {
      return this.selectedSessionName || this.defaultSessionName;
    },

    activeSessionLabel() {
      const session = this.sessionList.find(item => item.key === this.activeSessionName);
      return session ? session.name : '';
    },

    partialFailureText() {
      return this.$t('players.list.partialDescription', {
        count: this.partialFailures.length,
        rooms: this.partialFailures.map(failure => failure.room_name).join(', ')
      });
    },

    ALL_FILTER() {
      return ALL_FILTER;
    },

    statusFilter: {
      get() {
        return this.filterForm.status || ALL_FILTER;
      },
      set(value) {
        this.filterForm.status = value === ALL_FILTER ? '' : value;
      }
    },

    characterFilter: {
      get() {
        return this.filterForm.prefab || ALL_FILTER;
      },
      set(value) {
        this.filterForm.prefab = value === ALL_FILTER ? '' : value;
      }
    },

    updateWorldFilter: {
      get() {
        return this.updateForm.world_name || ALL_FILTER;
      },
      set(value) {
        this.updateForm.world_name = value === ALL_FILTER ? '' : value;
      }
    },

    visibleColumnSet() {
      return new Set(this.visibleColumns);
    },

    columnOptions() {
      return PLAYER_COLUMN_DEFINITIONS.filter(column => !column.locked);
    },

    hasCustomColumns() {
      return this.visibleColumns.join(',') !== DEFAULT_VISIBLE_PLAYER_COLUMNS.join(',');
    },

    hasActiveFilters() {
      return this.filterForm.scope !== 'current' || Boolean(
        this.filterForm.archive_name ||
        this.filterForm.status ||
        this.filterForm.prefab ||
        (this.filterForm.keyword && this.filterForm.keyword.trim())
      );
    }
  },
  methods: {
    selectRoomFilter() {
      const query = { ...this.$route.query };
      if ('roomId' in query || 'archive' in query) {
        delete query.roomId;
        delete query.playerId;
        delete query.worldId;
        return this.$router.replace({ query: { ...query, archive: this.filterForm.archive_name } });
      }
      this.handleFilter();
    },
    isPlayerOnline,

    columnLabel(column) {
      return column.labelKey ? this.$t(column.labelKey) : column.labelText;
    },

    isColumnVisible(columnId) {
      return this.visibleColumnSet.has(columnId);
    },

    setColumnVisible(columnId, visible) {
      this.visibleColumns = saveVisiblePlayerColumns(
        togglePlayerColumn(this.visibleColumns, columnId, Boolean(visible))
      );
    },

    resetVisibleColumns() {
      this.visibleColumns = saveVisiblePlayerColumns(DEFAULT_VISIBLE_PLAYER_COLUMNS);
    },

    getPlayerStatusMeta(status) {
      return playerStatusMeta(status, this.$t);
    },

    getPlayerPresenceMeta(player) {
      return playerPresenceMeta(player, this.$t);
    },

    playerWorldLabel(player) {
      return playerLocationPending(player) ? this.$t('players.values.locationPending') : (player.world_name || this.$t('players.values.unknownWorld'));
    },

    playerWorldHint(player) {
      const last = playerLastWorld(player);
      return playerLocationPending(player) && last
        ? this.$t('players.values.lastKnownWorld', { world: last })
        : this.playerWorldLabel(player);
    },

    getWorldState(status) {
      return playerWorldStateLabel(status, this.$t);
    },

    errorDetail(error) {
      return playerErrorDetail(error, this.$t);
    },

    openRoomDiagnostics() {
      const roomId = this.filterForm.archive_name || this.partialFailures[0]?.room_id || '';
      const query = roomId ? { roomId } : {};
      this.$router.push({ path: '/rooms/diagnostics', query });
    },

    scheduleErrorText(key) {
      return key ? this.$t(`players.validation.${key}`) : '';
    },

    handlePlayerCommand(command) {
      if (!command?.player) return;
      const actions = {
        god: this.toggleGodMode,
        creative: this.toggleCreativeMode,
        resurrect: this.resurrectPlayer,
        character: this.changeCharacter,
        kick: this.kickPlayer,
        ban: this.banPlayer,
        kill: this.killPlayer
      };
      actions[command.action]?.call(this, command.player);
    },
    // 获取玩家列表
    async loadInitialPlayerData() {
      this.refreshing = true;
      let refreshFailures = [];
      try {
        const response = await playerApi.updatePlayerInfo({ archive_name: this.filterForm.archive_name || '' });
        refreshFailures = response?.data?.failures || [];
      } catch (error) {
        this.collectionError = error;
      } finally {
        this.refreshing = false;
      }
      await this.fetchPlayerList();
      if (refreshFailures.length > 0) {
        this.partialFailures = [...this.partialFailures, ...refreshFailures];
      }
    },

    async fetchPlayerList() {
      const requestSequence = ++this.playerRequestSequence;
      this.loading = true;
      this.loadError = null;

      const params = {
        page: this.pagination.page,
        page_size: this.pagination.page_size,
        ...this.filterForm
      };

      try {
        const response = await playerApi.getAllPlayers(params);
        if (requestSequence !== this.playerRequestSequence) return false;
        this.playerList = response.data || [];
        this.collectionWarnings = response.warnings || [];
        this.pausedWorlds = response.pausedWorlds || [];
        this.pagination.total = response.total || 0;
        this.partialFailures = response.failures || [];
        this.openRequestedPlayer();
        return true;
      } catch (error) {
        if (requestSequence !== this.playerRequestSequence) return false;
        console.error('获取玩家列表失败:', error);
        this.loadError = error;
        toast.error(this.$t('players.feedback.listLoadFailed', { error: this.loadErrorText }));
        return false;
      } finally {
        if (requestSequence === this.playerRequestSequence) this.loading = false;
      }
    },

    async refreshPlayerAfterAction(player, event) {
      if (event?.roomId !== player?.room_id || event?.playerId !== player?.user_id) return;
      try {
        if (isPlayerOnline(player.status) && !['kick', 'ban', 'unban'].includes(event.action)) {
          await playerApi.updatePlayerInfo({ archive_name: player.archive_name, world_ids: [player.world_id] });
        }
        await this.fetchPlayerList();
        if (this.currentPlayer?.user_id === player.user_id && this.currentPlayer?.room_id === player.room_id) {
          this.currentPlayer = this.playerList.find(item => item.user_id === player.user_id && item.room_id === player.room_id) || this.currentPlayer;
        }
        if (this.actionPanelPlayer?.user_id === player.user_id && this.actionPanelPlayer?.room_id === player.room_id) {
          this.actionPanelPlayer = this.playerList.find(item => item.user_id === player.user_id && item.room_id === player.room_id) || this.actionPanelPlayer;
        }
      } catch (error) {
        toast.warning(this.$t('players.quick.refreshFailed', { error: playerErrorDetail(error, this.$t) }));
      }
    },

    // 刷新数据
    refreshData() {
      return this.fetchPlayerList();
    },

    async refreshPlayerData() {
      if (this.refreshing) return;
      this.refreshing = true;
      this.collectionError = null;
      try {
        const response = await playerApi.updatePlayerInfo({ archive_name: this.filterForm.archive_name || '' });
        const reloaded = await this.fetchPlayerList();
        const failures = response?.data?.failures || [];
        if (failures.length > 0) this.partialFailures = [...this.partialFailures, ...failures];
        if (!reloaded) {
          toast.warning(this.$t('players.feedback.updateSucceededReloadFailed'));
        } else if (failures.length > 0) {
          toast.warning(this.$t('players.feedback.updatePartial', { count: failures.length }));
        } else {
          toast.success(this.$t('players.feedback.updateSucceeded'));
        }
      } catch (error) {
        console.error('刷新玩家列表失败:', error);
        this.collectionError = error;
        toast.error(this.$t('players.feedback.updateFailed', { error: this.errorDetail(error) }));
      } finally {
        this.refreshing = false;
      }
    },

    async showPlayerRefreshSettings() {
      if (this.archiveOptions.length === 0) await this.fetchArchives();
      const roomId = this.filterForm.archive_name || this.archiveOptions[0]?.value || '';
      if (!roomId) {
        toast.warning(this.$t('players.feedback.refreshSettingsNoRooms'));
        return;
      }
      this.refreshSettingsDialogVisible = true;
      this.refreshSettingsForm.room_id = roomId;
      await this.loadPlayerRefreshSettings(roomId);
    },

    async loadPlayerRefreshSettings(roomId) {
      if (!roomId) return;
      const requestSequence = ++this.refreshSettingsRequestSequence;
      this.refreshSettingsLoading = true;
      this.refreshSettingsLoadError = null;
      this.refreshSettingsTask = null;
      try {
        const response = await playerApi.getPlayerRefreshSettings(roomId);
        if (requestSequence !== this.refreshSettingsRequestSequence) return;
        this.refreshSettingsTask = response.data.task;
        this.refreshSettingsForm = {
          room_id: response.data.room_id,
          enabled: response.data.enabled,
          interval_seconds: String(response.data.interval_seconds || 60)
        };
      } catch (error) {
        if (requestSequence !== this.refreshSettingsRequestSequence) return;
        this.refreshSettingsLoadError = error;
        toast.error(this.$t('players.feedback.refreshSettingsLoadFailed', { error: this.errorDetail(error) }));
      } finally {
        if (requestSequence === this.refreshSettingsRequestSequence) this.refreshSettingsLoading = false;
      }
    },

    async savePlayerRefreshSettings() {
      if (!this.refreshSettingsTask || this.refreshSettingsSaving) return;
      this.refreshSettingsSaving = true;
      try {
        const response = await playerApi.updatePlayerRefreshSettings({
          ...this.refreshSettingsForm,
          task: this.refreshSettingsTask
        });
        this.refreshSettingsTask = response.data.task;
        toast.success(this.$t('players.feedback.refreshSettingsSaved'));
        this.refreshSettingsDialogVisible = false;
      } catch (error) {
        toast.error(this.$t('players.feedback.refreshSettingsSaveFailed', { error: this.errorDetail(error) }));
      } finally {
        this.refreshSettingsSaving = false;
      }
    },

    // 处理筛选
    handleFilter() {
      this.pagination.page = 1;
      this.fetchPlayerList();
    },

    // 重置筛选
    resetFilter() {
      this.filterForm = {
        scope: 'current',
        archive_name: '',
        status: '',
        prefab: '',
        keyword: ''
      };
      this.handleFilter();
    },

    // 处理页码变化
    handleCurrentChange(page) {
      this.pagination.page = page;
      this.fetchPlayerList();
    },

    // 处理每页数量变化
    handleSizeChange(size) {
      this.pagination.page_size = size;
      this.pagination.page = 1;
      this.fetchPlayerList();
    },

    // 查看玩家详情
    viewPlayerDetail(player, { syncRoute = true } = {}) {
      this.currentPlayer = { ...player };
      this.playerDetailVisible = true;
      if (!syncRoute || this.$route.query.playerId === player.user_id) return;
      this.$router.replace({
        query: {
          ...this.$route.query,
          archive: player.archive_name || this.$route.query.archive,
          roomId: player.room_id || undefined,
          playerId: player.user_id
        }
      });
    },

    openDetailPlayerActions() {
      if (!this.currentPlayer) return;
      this.actionPanelPlayer = { ...this.currentPlayer };
      this.playerDetailVisible = false;
      this.$nextTick(() => { this.actionPanelRequest += 1; });
    },

    openRequestedPlayer() {
      const playerId = String(this.$route.query.playerId || '').trim();
      if (!playerId || this.playerDetailVisible) return;
      const roomId = String(this.$route.query.roomId || '').trim();
      const player = this.playerList.find(item => (
        item.user_id === playerId && (!roomId || item.room_id === roomId)
      ));
      if (player) this.viewPlayerDetail(player, { syncRoute: false });
    },

    handlePlayerDetailOpenChange(open) {
      if (open || !this.$route.query.playerId) return;
      const query = { ...this.$route.query };
      delete query.playerId;
      delete query.roomId;
      this.$router.replace({ query });
    },

    async confirmPlayerAction(player, title, description) {
      await confirmAction(
        this.$t('players.confirmations.appendKuId', { description, id: player.user_id }),
        title,
        {
          confirmButtonText: this.$t('players.actions.confirmAction'),
          cancelButtonText: this.$t('players.actions.cancel'),
          type: 'warning'
        }
      );
      return player.user_id;
    },

    // 踢出玩家
    async kickPlayer(player) {
      let confirmation;
      try {
        confirmation = await this.confirmPlayerAction(
          player,
          this.$t('players.confirmations.kickTitle'),
          this.$t('players.confirmations.kickDescription', { player: player.player_name })
        );
      } catch {
        return;
      }

      const loadingId = toast.loading(this.$t('players.feedback.kickLoading'));
      try {
        await playerApi.kickPlayer(player, null, confirmation);
        toast.success(this.$t('players.feedback.kickSucceeded', { player: player.player_name }));
        this.playerDetailVisible = false;
        await this.refreshData();
      } catch (error) {
        console.error('踢出玩家失败:', error);
        toast.error(this.$t('players.feedback.kickFailed', { error: this.errorDetail(error) }));
      } finally {
        toast.dismiss(loadingId);
      }
    },

    // 封禁玩家
    banPlayer(player) {
      this.currentPlayer = player;
      this.banForm = {
        reason: '',
        duration: '1d'
      };
      this.banFormError = '';
      this.banDialogVisible = true;
    },

    // 确认封禁玩家
    confirmBanPlayer() {
      const reason = this.banForm.reason.trim();
      this.banFormError = reason ? '' : 'banReasonRequired';
      if (this.banFormError) return;

      this.banning = true;

      const banData = {
        reason,
        duration: this.banForm.duration,
        confirmation: this.currentPlayer.archive_name
      };

      playerApi.banPlayer(this.currentPlayer, banData)
        .then(() => {
          toast.success(this.$t('players.feedback.banSucceeded', { player: this.currentPlayer.player_name }));
          this.banDialogVisible = false;
          this.playerDetailVisible = false;
          this.refreshData();
        })
        .catch(error => {
          console.error('封禁玩家失败:', error);
          toast.error(this.$t('players.feedback.banFailed', { error: this.errorDetail(error) }));
        })
        .finally(() => {
          this.banning = false;
        });
    },



    // 重选人物
    changeCharacter(player) {
      this.currentPlayer = player;
      this.characterDialogVisible = true;
    },

    // 确认重选人物
    async confirmChangeCharacter() {
      let confirmation;
      try {
        confirmation = await this.confirmPlayerAction(
          this.currentPlayer,
          this.$t('players.confirmations.characterTitle'),
          this.$t('players.confirmations.characterDescription', { player: this.currentPlayer.player_name })
        );
      } catch {
        return;
      }

      this.changingCharacter = true;
      try {
        const response = await playerApi.changeCharacter(this.currentPlayer, null, confirmation);
        if (!response || response.status !== 200) throw new Error(response?.msg || this.$t('players.feedback.commandFailed'));
        toast.success(this.$t('players.feedback.characterSucceeded', { player: this.currentPlayer.player_name }));
        this.characterDialogVisible = false;
        this.playerDetailVisible = false;
        this.refreshData();
      } catch (error) {
        console.error('重选人物失败:', error);
        toast.error(this.$t('players.feedback.characterFailed', { error: this.errorDetail(error) }));
      } finally {
        this.changingCharacter = false;
      }
    },

    // 显示定时更新对话框
    showScheduleDialog() {
      const sessionKey = this.activeSessionName;
      if (!sessionKey) {
        toast.warning(this.$t('players.feedback.noScheduleWorld'));
        return;
      }
      const sessionName = this.activeSessionLabel;
      this.scheduleForm = {
        name: `player_refresh_${sessionName}`,
        description: `Scheduled player refresh for ${sessionName}`,
        session_name: sessionKey,
        spec: '0 */3 * * * *' // 默认每3分钟执行一次
      };
      this.scheduleErrors = {};
      this.scheduleDialogVisible = true;
    },

    validateScheduleForm() {
      const errors = {};
      const name = this.scheduleForm.name.trim();
      const spec = this.scheduleForm.spec.trim();
      const cronFields = spec.split(/\s+/).filter(Boolean);

      if (!name) errors.name = 'taskNameRequired';
      else if (name.length < 2 || name.length > 50) errors.name = 'taskNameLength';
      if (!this.scheduleForm.session_name) errors.session_name = 'worldRequired';
      if (!spec) errors.spec = 'cronRequired';
      else if (cronFields.length !== 5 && !(cronFields.length === 6 && cronFields[0] === '0')) {
        errors.spec = 'cronInvalid';
      }

      this.scheduleErrors = errors;
      return Object.keys(errors).length === 0;
    },

    // 确认添加定时任务
    confirmAddSchedule() {
      if (!this.validateScheduleForm()) {
        toast.warning(this.$t('players.validation.formIncomplete'));
        return;
      }

      this.addingSchedule = true;
      const taskData = {
        name: this.scheduleForm.name.trim(),
        description: this.scheduleForm.description.trim(),
        spec: this.scheduleForm.spec.trim(),
        session_name: this.scheduleForm.session_name
      };

      playerApi.addRefreshSchedule(taskData)
        .then(response => {
          if (!response || response.status !== 200) {
            throw new Error(response?.msg || response?.message || this.$t('players.feedback.addFailed'));
          }
          toast.success(this.$t('players.feedback.scheduleSucceeded'));
          this.scheduleDialogVisible = false;
        })
        .catch(error => {
          console.error('添加定时任务失败:', error);
          toast.error(this.$t('players.feedback.scheduleFailed', { error: this.errorDetail(error) }));
        })
        .finally(() => {
          this.addingSchedule = false;
        });
    },

    // 导出玩家数据
    exportPlayerData() {
      const loadingId = toast.loading(this.$t('players.feedback.exportLoading'));
      const params = {
        ...this.filterForm
      };
      playerApi.exportPlayers(params)
        .then(players => {
          const columns = [
            [this.$t('players.export.columns.archive'), 'archive_name'],
            [this.$t('players.export.columns.world'), 'world_name'],
            ['KU ID', 'user_id'],
            [this.$t('players.export.columns.playerName'), 'player_name'],
            [this.$t('players.export.columns.character'), 'prefab'],
            [this.$t('players.export.columns.days'), 'player_age'],
            [this.$t('players.export.columns.status'), 'status'],
            ['Steam ID', 'net_id'],
            [this.$t('players.export.columns.firstSeen'), 'first_seen'],
            [this.$t('players.export.columns.lastSeen'), 'last_seen']
          ];
          const escapeCell = value => {
            let text = value === null || value === undefined ? '' : String(value);
            if (/^[=+\-@]/.test(text)) text = `'${text}`;
            return `"${text.replace(/"/g, '""')}"`;
          };
          const rows = [
            columns.map(column => escapeCell(column[0])).join(','),
            ...players.map(player => columns.map(column => escapeCell(player[column[1]])).join(','))
          ];
          const blob = new Blob([`\ufeff${rows.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = this.$t('players.export.fileName', { date: new Date().toISOString().slice(0, 10) });
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(url);
          toast.success(this.$t('players.feedback.exportSucceeded', { count: players.length }));
        })
        .catch(error => {
          console.error('导出玩家数据失败:', error);
          toast.error(this.$t('players.feedback.exportFailed', { error: this.errorDetail(error) }));
        })
        .finally(() => toast.dismiss(loadingId));
    },

    // 格式化日期
    formatDate(dateString) {
      return formatPlayerDate(dateString, this.$i18n.locale);
    },

    getPlayerStatusNote(player, compact = true) {
      const { key, time } = playerListPresenceTime(player);
      if (!time) return '';
      const value = compact ? formatSystemDateTime(time, {
        locale: this.$i18n.locale,
        month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
      }) : this.formatDate(time);
      const note = `${this.$t(`players.fields.${key}`)} · ${value}`;
      if (!compact && key !== 'lastRefreshed' && playerHistoryTime(player.last_refreshed_at)) {
        return `${note}\n${this.$t('players.list.sampledAt', { time: this.formatDate(player.last_refreshed_at) })}`;
      }
      return note;
    },

    // 获取角色名称
    getCharacterName(player) {
      return playerCharacterDisplayLabel(player, this.$t);
    },

    // 获取网络质量文本
    getNetworkQuality(netScore) {
      return playerNetworkLabel(netScore, this.$t);
    },

    getNetworkBadgeVariant(netScore) {
      if (netScore === 0) return 'default';
      if (netScore === 1) return 'secondary';
      if (netScore === 2) return 'destructive';
      return 'outline';
    },

    // 从会话名称中提取世界名称
    extractWorldName(sessionName) {
      if (!sessionName) return '';

      // 移除前缀 'dstserver_'
      let worldName = sessionName.replace(/^dstserver_/, '');

      // 如果有存档名称，移除存档名称和下划线
      if (this.updateForm && this.updateForm.archive_name) {
        const archivePrefix = this.updateForm.archive_name + '_';
        worldName = worldName.replace(new RegExp('^' + archivePrefix), '');
      }

      return worldName;
    },

    // 生成世界名称选项
    generateWorldOptions() {
      if (!this.sessionList || this.sessionList.length === 0 || !this.updateForm.archive_name) {
        return [];
      }
      return this.sessionList
        .filter(session => session.room_id === this.updateForm.archive_name)
        .map(session => ({
          label: session.world_name,
          value: session.world_id
        }));
    },

    // 格式化 Steam ID
    formatSteamID(steamID) {
      if (!steamID) return '-';
      // 只显示前后几位，中间用省略号
      if (steamID.length > 8) {
        return steamID.substring(0, 4) + '...' + steamID.substring(steamID.length - 4);
      }
      return steamID;
    },

    // 复制 Steam ID
    async copySteamID(steamID) {
      if (!steamID) return;

      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(steamID);
        } else {
          const textArea = document.createElement('textarea');
          textArea.value = steamID;
          textArea.style.position = 'fixed';
          textArea.style.opacity = '0';
          document.body.appendChild(textArea);
          textArea.select();
          const successful = document.execCommand('copy');
          document.body.removeChild(textArea);
          if (!successful) throw new Error(this.$t('players.feedback.copyDenied'));
        }
        toast.success(this.$t('players.feedback.steamCopied'));
      } catch (err) {
        toast.error(this.$t('players.feedback.copyFailed', { error: this.errorDetail(err) }));
      }
    },

    // 打开 Steam 个人资料页面
    openSteamProfile(steamID) {
      if (!steamID) return;
      const url = `https://steamcommunity.com/profiles/${steamID}`;
      window.open(url, '_blank');
    },

    // 获取存档列表
    async fetchArchives() {
      const requestSequence = ++this.archiveRequestSequence;
      try {
        const response = await playerApi.getArchives();
        if (requestSequence !== this.archiveRequestSequence) return false;
        if (response.data && Array.isArray(response.data)) {
          this.archiveOptions = response.data.map(archive => ({
            label: archive.name || archive.archive_name || archive,
            value: archive.id || archive.name || archive.archive_name || archive
          }));
        }
        return true;
      } catch (error) {
        if (requestSequence !== this.archiveRequestSequence) return false;
        console.error('获取存档列表失败:', error);
        toast.error(this.$t('players.feedback.archivesLoadFailed', { error: this.errorDetail(error) }));
        return false;
      }
    },

    // 获取会话列表
    async fetchSessions() {
      const requestSequence = ++this.sessionRequestSequence;
      try {
        const response = await playerApi.getSessions();
        if (requestSequence !== this.sessionRequestSequence) return false;
        if (response.data && Array.isArray(response.data)) {
          this.sessionList = response.data;
          // 如果有运行中的会话，默认选择第一个
          if (this.sessionList.length > 0) {
            this.updateForm.session_name = this.sessionList[0].name;
            // 设置默认选中的会话
            this.selectedSessionName = this.defaultSessionName;
          }
        }
        return true;
      } catch (error) {
        if (requestSequence !== this.sessionRequestSequence) return false;
        console.error('获取会话列表失败:', error);
        toast.error(this.$t('players.feedback.worldsLoadFailed', { error: this.errorDetail(error) }));
        return false;
      }
    },

    // 显示会话选择对话框
    showSessionSelect() {
      // 如果还没有选择会话，则默认选择Forest1
      if (!this.selectedSessionName && this.defaultSessionName) {
        this.selectedSessionName = this.defaultSessionName;
      }
      this.sessionSelectDialogVisible = true;
    },

    // 确认选择会话
    confirmSessionSelect() {
      if (!this.selectedSessionName) {
        toast.warning(this.$t('players.feedback.worldRequired'));
        return;
      }

      toast.success(this.$t('players.feedback.taskWorldSet', { world: this.activeSessionLabel }));
      this.sessionSelectDialogVisible = false;
    },

    // 处理下拉菜单命令
    handleCommand(command, player) {
      this.currentPlayer = { ...player };
      switch (command) {
        case 'kick':
          this.kickPlayer(player);
          break;
        case 'ban':
          this.banPlayer(player);
          break;
        case 'kill':
          this.killPlayer(player);
          break;
        case 'godMode':
          this.toggleGodMode(player);
          break;
        case 'creativeMode':
          this.toggleCreativeMode(player);
          break;
        case 'resurrect':
          this.resurrectPlayer(player);
          break;
        case 'message':
          this.sendMessage();
          break;
        default:
          break;
      }
    },

    // 杀死玩家
    async killPlayer(player) {
      let confirmation;
      try {
        confirmation = await this.confirmPlayerAction(
          player,
          this.$t('players.confirmations.killTitle'),
          this.$t('players.confirmations.killDescription', { player: player.player_name })
        );
      } catch {
        return;
      }

      const loadingId = toast.loading(this.$t('players.feedback.actionLoading'));
      try {
        const response = await playerApi.killPlayer(player, null, confirmation);
        if (!response || response.status !== 200) throw new Error(response?.msg || this.$t('players.feedback.commandFailed'));
        toast.success(this.$t('players.feedback.killSucceeded', { player: player.player_name }));
        this.playerDetailVisible = false;
        this.refreshData();
      } catch (error) {
        console.error('杀死玩家失败:', error);
        toast.error(this.$t('players.feedback.killFailed', { error: this.errorDetail(error) }));
      } finally {
        toast.dismiss(loadingId);
      }
    },

    // 切换无敌模式
    toggleGodMode(player) {
      this.currentPlayer = player;
      this.godModeForm.enabled = true; // 默认开启
      this.godModeDialogVisible = true;
    },

    // 确认设置无敌模式
    async confirmGodMode() {
      this.settingGodMode = true;

      try {
        const response = await playerApi.setGodMode(
          this.currentPlayer,
          this.godModeForm.enabled,
          null
        );
        if (!response || response.status !== 200) throw new Error(response?.msg || this.$t('players.feedback.commandFailed'));
        const status = this.$t(this.godModeForm.enabled ? 'players.values.enabled' : 'players.values.disabled');
        await this.refreshData();
        toast.success(this.$t('players.feedback.godModeSucceeded', { status, player: this.currentPlayer.player_name }));
        this.godModeDialogVisible = false;
      } catch (error) {
        console.error('设置无敌模式失败:', error);
        toast.error(this.$t('players.feedback.godModeFailed', { error: this.errorDetail(error) }));
      } finally {
        this.settingGodMode = false;
      }
    },

    // 切换制作模式
    toggleCreativeMode(player) {
      this.currentPlayer = player;
      this.creativeModeForm.enabled = true; // 默认开启
      this.creativeModeDialogVisible = true;
    },

    // 确认设置制作模式
    async confirmCreativeMode() {
      this.settingCreativeMode = true;

      try {
        const response = await playerApi.setCreativeMode(
          this.currentPlayer,
          this.creativeModeForm.enabled,
          null
        );
        if (!response || response.status !== 200) throw new Error(response?.msg || this.$t('players.feedback.commandFailed'));
        const status = this.$t(this.creativeModeForm.enabled ? 'players.values.enabled' : 'players.values.disabled');
        await this.refreshData();
        toast.success(this.$t('players.feedback.creativeModeSucceeded', { status, player: this.currentPlayer.player_name }));
        this.creativeModeDialogVisible = false;
      } catch (error) {
        console.error('设置制作模式失败:', error);
        toast.error(this.$t('players.feedback.creativeModeFailed', { error: this.errorDetail(error) }));
      } finally {
        this.settingCreativeMode = false;
      }
    },

    // 复活玩家
    async resurrectPlayer(player) {
      const loadingId = toast.loading(this.$t('players.feedback.actionLoading'));
      try {
        const response = await playerApi.resurrectPlayer(player, null, player.user_id);
        if (!response || response.status !== 200) throw new Error(response?.msg || this.$t('players.feedback.commandFailed'));
        toast.success(this.$t('players.feedback.resurrectSucceeded', { player: player.player_name }));
        this.refreshData();
      } catch (error) {
        console.error('复活玩家失败:', error);
        toast.error(this.$t('players.feedback.resurrectFailed', { error: this.errorDetail(error) }));
      } finally {
        toast.dismiss(loadingId);
      }
    },

    // 手动更新玩家列表
    showUpdateDialog() {
      // 初始化表单数据
      this.updateForm = {
        archive_name: this.archiveOptions.length > 0 ? this.archiveOptions[0].value : '',
        world_name: ''
      };

      // 生成世界名称选项
      this.$nextTick(() => {
        this.worldOptions = this.generateWorldOptions();
      });

      this.updateDialogVisible = true;
    },

    // 存档变更时更新世界选项
    onArchiveChange() {
      // 重置世界名称
      this.updateForm.world_name = '';

      // 重新生成世界选项
      this.$nextTick(() => {
        this.worldOptions = this.generateWorldOptions();
      });
    },

    // 确认更新玩家列表
    confirmUpdate() {
      if (!this.updateForm.archive_name) {
        toast.warning(this.$t('players.validation.archiveRequired'));
        return;
      }

      this.updating = true;

      // 准备请求参数
      const updateParams = {
        archive_name: this.updateForm.archive_name,
        world_name: this.updateForm.world_name || ''
      };

      playerApi.updatePlayerInfo(updateParams)
        .then(response => {
          const failures = response?.data?.failures || [];
          if (failures.length > 0) {
            toast.warning(this.$t('players.feedback.updatePartial', { count: failures.length }));
          } else {
            toast.success(this.$t('players.feedback.updateSucceeded'));
          }
          this.updateDialogVisible = false;
          this.refreshData();
        })
        .catch(error => {
          console.error('更新玩家列表失败:', error);
          toast.error(this.$t('players.feedback.updateFailed', { error: this.errorDetail(error) }));
        })
        .finally(() => {
          this.updating = false;
        });
    }
  }
};
</script>

<style scoped>
.player-list-page {
  display: flex;
  width: 100%;
  min-width: 0;
  flex-direction: column;
  gap: 24px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
}

.title-container {
  min-width: 0;
  white-space: nowrap;
}

.title-container h1 {
  margin: 0;
  font-size: 24px;
  font-weight: 600;
  line-height: 32px;
}

.title-container p {
  margin: 4px 0 0;
  color: var(--muted-foreground);
  font-size: 14px;
  white-space: normal;
}

.filter-form {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
  align-items: flex-end;
  gap: 12px;
}

.filter-actions,
.action-buttons,
.row-actions,
.steam-actions {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
}

.filter-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.table-operations {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.action-buttons {
  justify-content: flex-end;
  flex-wrap: wrap;
}

.loading-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 240px;
  gap: 8px;
  color: var(--muted-foreground);
}

.refresh-settings-loading {
  min-height: 96px;
}

.table-wrap {
  width: 100%;
}

.action-column {
  position: sticky;
  right: 0;
  z-index: 10;
  width: 1%;
  background: var(--card);
  box-shadow: inset 1px 0 var(--border);
  text-align: right;
}

:deep(tbody tr:hover) .action-column {
  background: color-mix(in srgb, var(--muted) 50%, var(--card));
}

.action-column .row-actions {
  justify-content: flex-end;
}

.player-name-cell {
  display: flex;
  max-width: 180px;
  align-items: center;
  gap: 6px;
}

.player-name-cell > svg {
  flex: none;
  color: var(--muted-foreground);
}

.mono-cell {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  white-space: nowrap;
}

.pagination-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: var(--muted-foreground);
  font-size: 13px;
}

.page-size-control {
  display: flex;
  align-items: center;
  gap: 8px;
}

.page-size-control :deep([data-slot='select-trigger']) {
  width: 76px;
}

.player-detail-sheet {
  width: min(94vw, 560px);
  max-width: 560px;
}

.player-detail-scroll {
  min-height: 0;
  flex: 1;
  padding-right: 12px;
}

.player-detail {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 2px 0 24px;
}

.player-detail-heading,
.detail-player-name {
  display: flex;
  align-items: center;
  gap: 10px;
}

.player-detail-heading > div {
  min-width: 0;
}

.detail-player-name strong {
  overflow-wrap: anywhere;
  font-size: 16px;
}

.player-detail-heading > div > span {
  display: block;
  margin-top: 4px;
  color: var(--muted-foreground);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.player-description-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.player-description-grid > div {
  min-width: 0;
  padding: 10px 12px;
  border-bottom: 1px solid var(--border);
}

.player-description-grid > div:nth-child(odd) {
  border-right: 1px solid var(--border);
}

.player-description-grid > div:nth-last-child(-n + 2) {
  border-bottom: 0;
}

.player-description-grid dt {
  margin-bottom: 3px;
  color: var(--muted-foreground);
  font-size: 12px;
}

.player-description-grid dd {
  min-width: 0;
  overflow-wrap: anywhere;
}

.player-detail section h3 {
  margin-bottom: 8px;
  font-size: 14px;
  font-weight: 600;
}

.detail-action-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

@media (max-width: 720px) {
  .page-header {
    flex-direction: column;
    align-items: stretch;
  }

  .action-buttons {
    justify-content: flex-start;
  }

  .action-buttons > :deep(button) {
    flex: 1 1 calc(50% - 4px);
  }

  .action-buttons > :deep([data-slot='badge']) {
    width: 100%;
    white-space: normal;
  }

  .filter-form {
    grid-template-columns: minmax(0, 1fr);
  }

  .filter-actions {
    grid-column: 1 / -1;
  }

  .table-operations {
    align-items: stretch;
    flex-direction: column;
    flex-wrap: wrap;
  }

  .pagination-bar {
    justify-content: flex-start;
    overflow-x: auto;
  }

  .player-description-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .player-description-grid > div,
  .player-description-grid > div:nth-child(odd),
  .player-description-grid > div:nth-last-child(-n + 2) {
    border-right: 0;
    border-bottom: 1px solid var(--border);
  }

  .player-description-grid > div:last-child {
    border-bottom: 0;
  }

  .detail-action-grid {
    grid-template-columns: 1fr;
  }
}
</style>
