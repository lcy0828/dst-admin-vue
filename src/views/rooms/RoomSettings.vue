<template>
  <div class="room-settings-page">
    <RoomScopeSelect v-if="isEdit && !setupMode" :model-value="roomId" :rooms="roomOptions" :disabled="loading || saving" @update:model-value="switchRoom" />
    <header class="page-header">
      <div class="title-section">
        <div class="title-row">
          <h1>{{ $t(isEdit ? 'rooms.settings.editTitle' : 'rooms.settings.createTitle') }}</h1>
          <span class="change-state" :data-dirty="unsavedChanges">
            <span class="change-state-dot" aria-hidden="true"></span>
            {{ changeStateLabel }}
          </span>
          <Badge v-if="configurationSourceLabel" variant="outline" class="runtime-source-badge">{{ configurationSourceLabel }}</Badge>
        </div>

      </div>
      <div class="header-actions">
        <RoomReadinessActions
          v-if="isEdit && roomId && !setupMode"
          :room-id="roomId"
          :room-name="form.cluster_name"
          :disabled="loading || saving || unsavedChanges"
          @navigate="openReadinessTab"
        />
        <UiButton variant="outline" @click="goBack"><ArrowLeft data-icon="inline-start" />{{ $t('rooms.settings.back') }}</UiButton>
        <UiButton v-if="availableCopyRooms.length > 0" variant="outline" :disabled="configurationReadOnly" @click="openSettingsCopyDialog"><Copy data-icon="inline-start" />{{ $t('rooms.copy.action') }}</UiButton>
        <UiButton @click="saveSettings" :disabled="saveDisabled">
          <Spinner v-if="saving" data-icon="inline-start" />
          <Save v-else data-icon="inline-start" />
          {{ saveButtonLabel }}
        </UiButton>
      </div>
    </header>

    <div v-if="loading && !saving" class="loading-state">
      <Spinner />
      <span>{{ $t('rooms.settings.loading') }}</span>
    </div>

    <Alert v-if="loadError" variant="destructive" class="error-alert">
      <TriangleAlert />
      <AlertTitle>{{ $t('rooms.settings.loadFailed') }}</AlertTitle>
      <AlertDescription>{{ loadError }}</AlertDescription>
      <AlertAction class="max-sm:col-span-full max-sm:col-start-1 max-sm:row-auto max-sm:justify-start max-sm:pt-1">
        <UiButton variant="outline" size="sm" @click="loadRoomSettings(roomId)">
          <RefreshCw data-icon="inline-start" />
          {{ $t('rooms.settings.reload') }}
        </UiButton>
      </AlertAction>
    </Alert>

    <Alert v-if="configurationSync && configurationSync.status !== 'synced'" class="error-alert">
      <RefreshCw />
      <AlertTitle>{{ $t(`rooms.settings.sync.${configurationSync.status}.title`) }}</AlertTitle>
      <AlertDescription>{{ $t(`rooms.settings.sync.${configurationSync.status}.description`) }}</AlertDescription>
      <AlertAction class="max-sm:col-span-full max-sm:col-start-1 max-sm:row-auto max-sm:justify-start max-sm:pt-1">
        <UiButton variant="outline" size="sm" :disabled="loading" @click="loadRoomSettings(roomId)">
          {{ $t('common.actions.refresh') }}
        </UiButton>
      </AlertAction>
    </Alert>

    <Alert v-if="formErrors.length > 0" ref="validationAlert" variant="destructive" class="error-alert" tabindex="-1">
      <TriangleAlert />
      <AlertTitle>{{ $t('rooms.settings.validationFailed') }}</AlertTitle>
      <AlertDescription>
        <ul class="error-list">
          <li v-for="(error, index) in formErrors" :key="index">{{ error }}</li>
        </ul>
      </AlertDescription>
    </Alert>

    <Alert v-if="postCreateWarnings.length"><AlertTitle>{{ $t('novice.createdNeeds') }}</AlertTitle><AlertDescription><ul><li v-for="warning in postCreateWarnings" :key="warning">{{ warning }}</li></ul></AlertDescription></Alert>
    <RoomPlacementCard
      v-if="isEdit && roomId"
      :room-id="roomId"
      :room-name="form.cluster_name"
      :auto-open="$route.query.deployment === 'edit'"
      :focus-world-id="String($route.query.worldId || '')"
    />

    <Tabs v-if="!loadError" v-model="activeTab" orientation="horizontal" class="settings-tabs">
      <div class="flex min-w-0 flex-wrap items-center gap-2">
        <div class="settings-tabs-nav">
          <TabsList variant="line" class="settings-tab-list" :aria-label="$t('rooms.settings.categoriesAria')">
            <TabsTrigger v-for="section in displayedSections" :key="section.key" :value="section.key" class="settings-tab-trigger">
              <component :is="section.icon" />
              {{ section.tabLabel }}
            </TabsTrigger>
            <TabsTrigger value="special-lists" class="settings-tab-trigger"><ListChecks />{{ $t('rooms.settings.specialLists') }}</TabsTrigger>
            <TabsTrigger value="token" class="settings-tab-trigger"><KeyRound />{{ $t('rooms.settings.serverToken') }}</TabsTrigger>
            <TabsTrigger v-if="isEdit && roomId && !setupMode" value="maintenance" class="settings-tab-trigger"><RefreshCw />{{ $t('rooms.settings.automaticMaintenance') }}</TabsTrigger>
          </TabsList>
        </div>
        <UiButton variant="outline" size="sm" class="shrink-0" :aria-expanded="moreSettings" @click="toggleMoreSettings">{{ $t(moreSettings ? 'novice.less' : 'novice.moreSettings') }}</UiButton>
      </div>

      <TabsContent v-for="section in displayedSections" :key="section.key" :value="section.key" class="settings-tab-content">
        <Card size="sm" class="settings-section-card">
          <CardHeader>
            <CardTitle class="section-title">
              <component :is="section.icon" />
              {{ section.title }}
            </CardTitle>
            <CardDescription>{{ section.description }}</CardDescription>
          </CardHeader>
          <CardContent>
            <Alert v-if="section.key === 'shard' && isEdit" class="placement-managed-alert">
              <GitBranch />
              <AlertTitle>{{ $t('rooms.settings.placementManaged.title') }}</AlertTitle>
              <AlertDescription>{{ $t('rooms.settings.placementManaged.description') }}</AlertDescription>
            </Alert>
            <FieldGroup class="settings-grid">
              <Field
                v-for="field in section.fields"
                :key="field.key"
                :orientation="field.type === 'switch' ? 'horizontal' : 'vertical'"
                :data-invalid="isFieldInvalid(field.key)"
                :data-disabled="isFieldDisabled(field) || undefined"
                :class="[
                  'setting-field',
                  {
                    'setting-field--switch': field.type === 'switch',
                    'setting-field--wide': field.type === 'textarea' || field.wide
                  }
                ]"
              >
                <FieldContent>
                  <FieldLabel :for="`room-setting-${field.key}`">
                    {{ field.label }}<span v-if="field.required" class="required-indicator" aria-hidden="true">*</span>
                  </FieldLabel>
                  <FieldDescription>{{ field.description }}</FieldDescription>
                  <div v-if="moreSettings && field.constraint" class="field-constraint">
                    <Badge variant="outline">{{ $t('rooms.settings.constraintLabel') }}</Badge>
                    <span>{{ field.constraint }}</span>
                  </div>
                  <FieldError v-if="isFieldInvalid(field.key)">{{ getFieldError(field.key) }}</FieldError>
                </FieldContent>

                <UiSelect v-if="field.type === 'select'" v-model="form[field.key]" :disabled="isFieldDisabled(field)" @update:model-value="clearFieldError(field.key)">
                  <SelectTrigger :id="`room-setting-${field.key}`" :aria-invalid="isFieldInvalid(field.key)">
                    <SelectValue :placeholder="field.placeholder || $t('rooms.settings.selectPlaceholder')" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem v-for="option in field.options" :key="option.value" :value="option.value">
                        {{ option.label }}
                      </SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </UiSelect>

                <UiTextarea
                  v-else-if="field.type === 'textarea'"
                  :id="`room-setting-${field.key}`"
                  v-model="form[field.key]"
                  :rows="field.rows || 3"
                  :maxlength="field.maxLength"
                  :aria-invalid="isFieldInvalid(field.key)"
                  :disabled="isFieldDisabled(field)"
                  @input="clearFieldError(field.key)"
                  @blur="validateField(field)"
                />

                <UiSwitch
                  v-else-if="field.type === 'switch'"
                  :id="`room-setting-${field.key}`"
                  v-model="form[field.key]"
                  :aria-invalid="isFieldInvalid(field.key)"
                  :disabled="isFieldDisabled(field)"
                  @update:model-value="clearFieldError(field.key)"
                />

                <InputGroup v-else-if="field.sensitive">
                  <InputGroupInput
                    :id="`room-setting-${field.key}`"
                    v-model="form[field.key]"
                    :type="revealedFields[field.key] ? 'text' : 'password'"
                    :placeholder="field.placeholder"
                    :autocomplete="field.autocomplete || 'off'"
                    :maxlength="field.maxLength"
                    :aria-invalid="isFieldInvalid(field.key)"
                    :required="field.required"
                    :disabled="isFieldDisabled(field)"
                    @input="clearFieldError(field.key)"
                    @blur="validateField(field)"
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      :aria-label="$t(revealedFields[field.key] ? 'rooms.settings.hideField' : 'rooms.settings.showField', { field: field.label })"
                      :title="$t(revealedFields[field.key] ? 'rooms.settings.hideField' : 'rooms.settings.showField', { field: field.label })"
                      @click="toggleSensitiveField(field.key)"
                    >
                      <EyeOff v-if="revealedFields[field.key]" />
                      <Eye v-else />
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>

                <UiInput
                  v-else
                  :id="`room-setting-${field.key}`"
                  v-model="form[field.key]"
                  :type="field.type === 'number' ? 'number' : 'text'"
                  :min="field.min"
                  :max="field.max"
                  :step="field.type === 'number' ? 1 : undefined"
                  :maxlength="field.type === 'number' ? undefined : field.maxLength"
                  :placeholder="field.placeholder"
                  :aria-invalid="isFieldInvalid(field.key)"
                  :required="field.required"
                  :autocomplete="field.autocomplete || 'off'"
                  :disabled="isFieldDisabled(field)"
                  @input="clearFieldError(field.key)"
                  @blur="validateField(field)"
                />
              </Field>
            </FieldGroup>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="special-lists" class="settings-tab-content">
        <SpecialLists :savename="roomId" :room-name="form.cluster_name" :pending-mode="!isEdit" @add-user="handleAddUser" />
      </TabsContent>

      <TabsContent value="token" class="settings-tab-content">
        <ServerToken :savename="roomId" :pending-mode="!isEdit" @input-token="handleInputToken" />
      </TabsContent>
      <TabsContent v-if="isEdit && roomId && !setupMode" value="maintenance" class="settings-tab-content">
        <RoomMaintenancePanel :key="roomId" :room-id="roomId" />
      </TabsContent>
    </Tabs>

    <Collapsible v-if="!isEdit" v-model:open="saveIdentityOpen" class="rounded-md border p-3">
      <CollapsibleTrigger as-child>
        <button
          type="button"
          class="flex w-full cursor-pointer items-center justify-between gap-2 rounded-sm text-left text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>{{ $t('novice.saveLocation') }}</span>
          <ChevronDown class="size-4 shrink-0 text-muted-foreground transition-transform duration-200" :class="{ 'rotate-180': saveIdentityOpen }" />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent class="pt-3">
        <Card size="sm" class="save-name-card">
          <CardHeader>
            <CardTitle class="section-title"><FolderKey />{{ $t('rooms.settings.identity') }}</CardTitle>
            <CardDescription>{{ $t('rooms.settings.identityDescription') }}</CardDescription>
            <CardAction><Badge variant="outline">{{ $t('rooms.settings.lockedAfterCreate') }}</Badge></CardAction>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field :data-invalid="Boolean(saveNameError)">
                <FieldLabel for="room-savename">{{ $t('rooms.settings.archiveName') }}</FieldLabel>
                <UiInput
                  id="room-savename"
                  v-model.trim="saveNameForm.savename"
                  :placeholder="$t('rooms.settings.archiveNamePlaceholder')"
                  :aria-invalid="Boolean(saveNameError)"
                  autocomplete="off"
                  :maxlength="archiveNameMaxLength"
                  @input="clearSaveNameError"
                />
                <FieldDescription>{{ $t('rooms.settings.archiveNameDescription') }}</FieldDescription>
                <FieldError v-if="saveNameError">{{ saveNameError }}</FieldError>
              </Field>
            </FieldGroup>
          </CardContent>
        </Card>
      </CollapsibleContent>
    </Collapsible>
    <Card v-if="!isEdit" size="sm">
      <CardHeader>
        <CardTitle class="section-title"><RefreshCw />{{ $t('novice.automationTitle') }}</CardTitle>
        <CardDescription>{{ $t('novice.automationDescription') }}</CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <Field orientation="horizontal"><FieldContent><FieldLabel for="new-room-backup">{{ $t('novice.backupDefaultTitle') }}</FieldLabel><FieldDescription>{{ $t('novice.backupDefault') }}</FieldDescription></FieldContent><UiSwitch id="new-room-backup" v-model="automaticBackup" /></Field>
          <Field orientation="horizontal"><FieldContent><FieldLabel for="new-room-mod-auto-update">{{ $t('novice.modAutoUpdateDefaultTitle') }}</FieldLabel><FieldDescription>{{ $t('novice.modAutoUpdateDefault') }}</FieldDescription></FieldContent><UiSwitch id="new-room-mod-auto-update" v-model="automaticModUpdate" /></Field>
          <Field orientation="horizontal"><FieldContent><FieldLabel for="new-room-game-auto-update">{{ $t('novice.gameAutoUpdateDefaultTitle') }}</FieldLabel><FieldDescription>{{ $t('novice.gameAutoUpdateDefault') }}</FieldDescription></FieldContent><UiSwitch id="new-room-game-auto-update" v-model="automaticGameUpdate" /></Field>
        </FieldGroup>
      </CardContent>
    </Card>

    <UiDialog v-model:open="settingsCopyDialogVisible">
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{{ $t('rooms.settings.copy.title') }}</DialogTitle>
          <DialogDescription>{{ $t('rooms.settings.copy.description') }}</DialogDescription>
        </DialogHeader>

        <FieldGroup>
          <Field>
            <FieldLabel for="room-settings-copy-source">{{ $t('rooms.copy.sourceRoom') }}</FieldLabel>
            <UiSelect v-model="settingsCopySourceRoomId" :disabled="copyingSettings">
              <SelectTrigger id="room-settings-copy-source"><SelectValue :placeholder="$t('rooms.copy.sourcePlaceholder')" /></SelectTrigger>
              <SelectContent><SelectGroup><SelectItem v-for="room in availableCopyRooms" :key="room.id" :value="room.id">{{ room.name }}</SelectItem></SelectGroup></SelectContent>
            </UiSelect>
          </Field>

          <FieldSet>
            <FieldLegend>{{ $t('rooms.settings.copy.sections') }}</FieldLegend>
            <FieldDescription>{{ $t('rooms.settings.copy.sectionsDescription') }}</FieldDescription>
            <FieldGroup>
              <Field v-for="section in copySectionOptions" :key="section.key" orientation="horizontal">
                <UiCheckbox :id="`room-copy-section-${section.key}`" :model-value="settingsCopySections.includes(section.key)" @update:model-value="value => toggleSettingsCopySection(section.key, value)" />
                <FieldContent><FieldLabel :for="`room-copy-section-${section.key}`">{{ section.label }}</FieldLabel><FieldDescription>{{ section.description }}</FieldDescription></FieldContent>
              </Field>
            </FieldGroup>
          </FieldSet>

          <Alert>
            <TriangleAlert />
            <AlertTitle>{{ $t('rooms.settings.copy.excludedTitle') }}</AlertTitle>
            <AlertDescription>{{ $t('rooms.settings.copy.excludedDescription') }}</AlertDescription>
          </Alert>
        </FieldGroup>

        <DialogFooter>
          <UiButton variant="outline" @click="settingsCopyDialogVisible = false">{{ $t('common.actions.cancel') }}</UiButton>
          <UiButton :disabled="copyingSettings || !settingsCopySourceRoomId || settingsCopySections.length === 0" @click="copySettingsFromRoom">
            <Spinner v-if="copyingSettings" data-icon="inline-start" />
            <Copy v-else data-icon="inline-start" />
            {{ $t('rooms.settings.copy.fillForm') }}
          </UiButton>
        </DialogFooter>
      </DialogContent>
    </UiDialog>
  </div>
</template>

<script>
import RoomScopeSelect from '@/components/layout/RoomScopeSelect.vue';
import { preferredRoomId } from '@/lib/pageScope.mjs';
import { ArrowLeft, ChevronDown, Copy, Eye, EyeOff, FolderKey, Gamepad2, GitBranch, KeyRound, ListChecks, Network, RefreshCw, Save, Settings2, TriangleAlert } from '@lucide/vue';
import { toast } from 'vue-sonner';
import RoomMaintenancePanel from '@/components/RoomMaintenancePanel.vue';
import { roomApi, roomConfigApi, serverApi } from '../../api/index';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button as UiButton } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox as UiCheckbox } from '@/components/ui/checkbox';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Dialog as UiDialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field';
import { Input as UiInput } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Select as UiSelect, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { Switch as UiSwitch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea as UiTextarea } from '@/components/ui/textarea';
import { confirmAction } from '@/lib/feedback';
import { globalJobFailureToastId } from '@/lib/globalJobs.mjs';
import { backupsV2API } from '@/api/v2';
import { applyNewRoomAutomationDefaults } from '@/lib/roomAutoUpdateSupport.mjs';
import { newRoomDirectoryName } from '@/lib/newRoomDefaults.mjs';
import { clusterTokenError } from '@/lib/clusterToken.mjs';
import { pickCopiedRoomFields, roomCopyValuesFromConfig } from '@/lib/roomCopy.mjs';
import {
  ROOM_ARCHIVE_RULE,
  frontendRoomFieldKey,
  roomFieldRule,
  validateRoomField,
  validateRoomSettings
} from '@/lib/roomSettingsValidation.mjs';
import SpecialLists from './SpecialLists.vue';
import ServerToken from './ServerToken.vue';
import RoomReadinessActions from '@/components/rooms/RoomReadinessActions.vue';
import RoomPlacementCard from '@/components/rooms/RoomPlacementCard.vue';

const SETTINGS_SECTIONS = [
  {
    key: 'gameplay',
    icon: Gamepad2,
    fields: [
      { key: 'game_mode', type: 'select', options: ['survival', 'endless', 'wilderness'] },
      { key: 'max_players', type: 'number', min: 1, max: 64 },
      { key: 'pvp', type: 'switch' },
      { key: 'pause_when_empty', type: 'switch' },
      { key: 'vote_enabled', type: 'switch' },
      { key: 'vote_kick_enabled', type: 'switch' }
    ]
  },
  {
    key: 'network',
    icon: Network,
    fields: [
      { key: 'cluster_name', type: 'text', required: true },
      { key: 'cluster_description', type: 'text', wide: true },
      { key: 'cluster_password', type: 'text', sensitive: true, autocomplete: 'new-password' },
      { key: 'cluster_intention', type: 'select', options: ['cooperative', 'competitive', 'social', 'madness'] },
      { key: 'cluster_language', type: 'select', options: ['zh', 'en'] },
      { key: 'whitelist_slots', type: 'number', min: 0 },
      { key: 'tick_rate', type: 'number', min: 15, max: 60 },
      { key: 'idle_timeout', type: 'number', min: 0 },
      { key: 'lan_only_cluster', type: 'switch' },
      { key: 'offline_cluster', type: 'switch' },
      { key: 'autosaver_enabled', type: 'switch' }
    ]
  },
  {
    key: 'system',
    icon: Settings2,
    fields: [
      { key: 'console_enabled', type: 'switch' },
      { key: 'max_snapshots', type: 'number', min: 1 }
    ]
  },
  {
    key: 'shard',
    icon: GitBranch,
    fields: [
      { key: 'shard_enabled', type: 'switch' },
      { key: 'bind_ip', type: 'text', disabledWhen: 'shard_enabled', placementManaged: true },
      { key: 'master_ip', type: 'text', disabledWhen: 'shard_enabled', placementManaged: true },
      { key: 'master_port', type: 'number', min: 1, max: 65535, required: true, disabledWhen: 'shard_enabled', placementManaged: true },
      { key: 'cluster_key', type: 'text', required: true, sensitive: true, autocomplete: 'new-password', disabledWhen: 'shard_enabled' }
    ]
  },
  {
    key: 'steam',
    icon: Settings2,
    fields: [
      { key: 'steam_group_only', type: 'switch' },
      { key: 'steam_group_id', type: 'number', min: 0, disabledWhen: 'steam_group_only' },
      { key: 'steam_group_admins', type: 'switch', disabledWhen: 'steam_group_only' }
    ]
  }
];

export default {
  inject: { machineScopeGuard: { from: 'machine-scope-guard', default: null } },
  name: 'RoomSettings',
  props: { setupMode: { type: Boolean, default: false } },
  emits: ['saved', 'cancel'],
  components: {
    RoomMaintenancePanel,
    RoomReadinessActions,
    RoomScopeSelect,
    Alert,
    AlertAction,
    AlertDescription,
    AlertTitle,
    ArrowLeft,
    Badge,
    Card,
    CardAction,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
    ChevronDown,
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
    Copy,
    UiCheckbox,
    UiDialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    Field,
    FieldContent,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    FieldLegend,
    FieldSet,
    Eye,
    EyeOff,
    FolderKey,
    GitBranch,
    InputGroup,
    InputGroupAddon,
    InputGroupButton,
    InputGroupInput,
    KeyRound,
    ListChecks,
    RefreshCw,
    RoomPlacementCard,
    Save,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectTrigger,
    SelectValue,
    Spinner,
    SpecialLists,
    ServerToken,
    UiSwitch,
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
    TriangleAlert,
    UiButton,
    UiInput,
    UiSelect,
    UiTextarea
  },
  data() {
    return {
      activeTab: 'basic',
      moreSettings: false,
      saveIdentityOpen: false,
      automaticBackup: true,
      automaticModUpdate: true,
      automaticGameUpdate: true,
      postCreateWarnings: [],
      isEdit: false,
      roomId: '',
      savename: '',
      saveNameForm: {
        savename: newRoomDirectoryName()
      },
      saveNameError: '',
      archiveNameMaxLength: ROOM_ARCHIVE_RULE.maxLength,
      form: {
        // 游戏模式配置
        game_mode: 'endless',
        max_players: 12,
        pvp: false,
        pause_when_empty: true,
        vote_enabled: false,
        vote_kick_enabled: false,

        // 网络配置
        lan_only_cluster: false,
        cluster_intention: 'cooperative',
        cluster_password: '',
        cluster_description: '',
        cluster_name: '',
        offline_cluster: false,
        cluster_language: 'zh',
        whitelist_slots: 0,
        tick_rate: 15,
        autosaver_enabled: true,
        idle_timeout: 0,

        // 杂项配置
        console_enabled: true,
        max_snapshots: 10,

        // 分片配置
        shard_enabled: true,
        bind_ip: '0.0.0.0',
        master_ip: '127.0.0.1',
        master_port: 10888,
        cluster_key: 'defaultpasswd',

        // Steam配置
        steam_group_only: false,
        steam_group_id: 0,
        steam_group_admins: false,

        // 特殊名单
        adminList: [],
        blockList: [],
        whiteList: [],

        // 服务器令牌
        serverToken: ''
      },
      validationErrors: {},
      loading: false,
      loadError: '',
      formErrors: [],
      unsavedChanges: false,
      baselineFingerprint: '',
      saving: false,
      revealedFields: {},
      roomSchema: [],
      configurationSync: null,
      configurationRevision: '',
      roomOptions: [],
      settingsCopyDialogVisible: false,
      settingsCopySourceRoomId: '',
      settingsCopySections: ['gameplay', 'network', 'system', 'steam'],
      copyingSettings: false
    }
  },
  computed: {
    displayedSections() {
      if (this.moreSettings) return this.settingsSections;
      const keys = ['cluster_name', 'game_mode', 'max_players', 'cluster_password', ...(!this.isEdit ? ['shard_enabled'] : [])];
      const fields = this.settingsSections.flatMap(section => section.fields);
      return [{ key: 'basic', icon: Gamepad2, tabLabel: this.$t('novice.basic'), title: this.$t('novice.basic'), description: this.$t('novice.basicHint'), fields: keys.flatMap(key => { const field = fields.find(f => f.key === key); return field ? [{ ...field, ...(key === 'shard_enabled' && !this.isEdit ? { label: this.$t('novice.caves'), description: this.$t('novice.cavesHint') } : {}) }] : [] }) }];
    },
    settingsSections() {
      return SETTINGS_SECTIONS.map(section => ({
        ...section,
        tabLabel: this.$t(`rooms.settings.sections.${section.key}.tab`),
        title: this.$t(`rooms.settings.sections.${section.key}.title`),
        description: this.$t(`rooms.settings.sections.${section.key}.description`),
        fields: section.fields.filter(field => !(this.isEdit && field.placementManaged)).map(field => {
          const fieldKey = `rooms.settings.fields.${field.key}`;
          const placeholderKey = `${fieldKey}.placeholder`;
          const rule = roomFieldRule(field.key, this.form, this.roomSchema);
          const constraintKey = `${fieldKey}.constraint`;
          return {
            ...field,
            ...rule,
            label: this.$t(`${fieldKey}.label`),
            description: this.$t(`${fieldKey}.description`),
            constraint: this.$te(constraintKey)
              ? this.$t(constraintKey, {
                  min: rule.min,
                  max: rule.max,
                  maxPlayers: this.form.max_players,
                  maxLength: rule.maxLength,
                  maxBytes: rule.maxBytes
                })
              : '',
            placeholder: this.$te(placeholderKey) ? this.$t(placeholderKey) : '',
            options: (field.options || []).map(value => ({
              value,
              label: this.$t(`rooms.settings.options.${value}`)
            }))
          };
        })
      }));
    },
    changeStateLabel() {
      if (this.saving) return this.$t(this.isEdit ? 'rooms.settings.state.saving' : 'rooms.settings.state.creating');
      if (!this.isEdit) return this.$t(this.unsavedChanges ? 'rooms.settings.state.unsaved' : 'rooms.settings.state.pending');
      if (this.configurationReadOnly) return this.$t('rooms.settings.state.readOnly');
      if (!this.unsavedChanges && this.configurationSync && this.configurationSync.status !== 'synced') {
        return this.$t('rooms.settings.state.pendingSync');
      }
      return this.$t(this.unsavedChanges ? 'rooms.settings.state.dirty' : 'rooms.settings.state.saved');
    },
    saveButtonLabel() {
      if (this.saving) return this.$t(this.isEdit ? 'rooms.settings.state.savingButton' : 'rooms.settings.state.creatingButton');
      return this.$t(this.isEdit ? 'rooms.settings.state.save' : 'rooms.settings.state.create');
    },
    saveDisabled() {
      return this.configurationReadOnly || this.loading || this.saving || Boolean(this.loadError) || (this.isEdit && (!this.roomId || !this.unsavedChanges));
    },
    configurationReadOnly() {
      return Boolean(this.isEdit && this.configurationSync?.readOnly);
    },
    configurationSourceLabel() {
      const sync = this.configurationSync;
      if (!this.isEdit || !sync || sync.source !== 'runtime-disk') return '';
      const target = [sync.targetId, sync.installationId].filter(Boolean).join(' / ');
      return this.$t('rooms.settings.runtimeSource', { target: target || this.$t('rooms.settings.runtimeSourceCurrent') });
    },
    availableCopyRooms() {
      return this.roomOptions.filter(room => room.id !== this.roomId);
    },
    copySectionOptions() {
      return ['gameplay', 'network', 'system', 'steam'].map(key => ({
        key,
        label: this.$t(`rooms.settings.copy.sectionOptions.${key}.label`),
        description: this.$t(`rooms.settings.copy.sectionOptions.${key}.description`)
      }));
    }
  },
  async created() {
    const roomsLoading = this.fetchSettingsCopyRooms();
    // 检查是否是编辑模式
    const roomId = this.setupMode ? '' : this.$route.query.id;
    const requestedTab = String(this.$route?.query?.tab || '');
    if (roomId) {
      this.isEdit = true;
      this.roomId = roomId;
      if (['network', 'shard', 'steam'].includes(requestedTab)) this.openReadinessTab(this.$route);
      else if (requestedTab === 'auto-update' || requestedTab === 'maintenance') this.activeTab = 'maintenance';
      else if (requestedTab === 'token') this.activeTab = 'token';
      else if (requestedTab === 'special-lists') this.activeTab = 'special-lists';
      this.loadRoomSettings(roomId);
    } else if (!this.setupMode && (this.$route.query.edit === 'true' || requestedTab === 'auto-update' || requestedTab === 'maintenance')) {
      this.isEdit = true;
      await roomsLoading;
      this.roomId = preferredRoomId(this.roomOptions);
      if (requestedTab === 'auto-update' || requestedTab === 'maintenance') this.activeTab = 'maintenance';
      else if (requestedTab === 'token') this.activeTab = 'token';
      else if (requestedTab === 'special-lists') this.activeTab = 'special-lists';
      if (this.roomId) await this.loadRoomSettings(this.roomId);
    } else {
      if (requestedTab === 'token') this.activeTab = 'token';
      else if (requestedTab === 'special-lists') this.activeTab = 'special-lists';
      this.$nextTick(() => this.captureBaseline());
    }
  },
  mounted() {
    if (this.machineScopeGuard) this.machineScopeGuard.check = this.confirmMachineScopeChange;
    window.addEventListener('beforeunload', this.handleBeforeUnload);
  },
  beforeUnmount() {
    if (this.machineScopeGuard?.check === this.confirmMachineScopeChange) this.machineScopeGuard.check = async () => true;
    window.removeEventListener('beforeunload', this.handleBeforeUnload);
  },
  methods: {
    openReadinessTab({ path, query }) {
      if (path !== '/rooms/settings' || query.id !== this.roomId) return;
      if (['network', 'shard', 'steam'].includes(query.tab)) this.moreSettings = true;
      this.activeTab = query.tab || (this.moreSettings ? 'gameplay' : 'basic');
    },
    async confirmMachineScopeChange() {
      if (this.saving) return false;
      if (!(await this.confirmLeaveRoomSettings())) return false;
      this.unsavedChanges = false;
      return true;
    },
    async confirmLeaveRoomSettings() {
      if (!this.unsavedChanges) return true;
      try {
        await confirmAction(this.$t('rooms.settings.leave.description'), this.$t('rooms.settings.leave.title'), {
          confirmButtonText: this.$t('rooms.settings.leave.discard'),
          cancelButtonText: this.$t('rooms.settings.leave.continue'),
          destructive: true
        });
        return true;
      } catch {
        return false;
      }
    },
    async switchRoom(roomId) {
      if (!roomId || roomId === this.roomId || this.saving) return;
      const query = { ...this.$route.query, id: roomId };
      if (this.activeTab === 'maintenance') query.tab = 'maintenance';
      else if (query.tab === 'maintenance' || query.tab === 'auto-update') delete query.tab;
      await this.$router.replace({ path: this.$route.path, query });
    },
    async fetchSettingsCopyRooms() {
      try {
        const response = await roomApi.getRoomList();
        this.roomOptions = response.data || [];
      } catch (error) {
        this.roomOptions = [];
        console.error('Failed to load room copy sources:', error);
      }
    },
    openSettingsCopyDialog() {
      if (this.configurationReadOnly) {
        toast.error(this.$t('rooms.settings.feedback.readOnly'));
        return;
      }
      if (this.availableCopyRooms.length === 0) {
        toast.info(this.$t('rooms.copy.noSourceRooms'));
        return;
      }
      this.settingsCopySourceRoomId = this.availableCopyRooms[0].id;
      this.settingsCopySections = ['gameplay', 'network', 'system', 'steam'];
      this.settingsCopyDialogVisible = true;
    },
    toggleSettingsCopySection(section, checked) {
      this.settingsCopySections = checked
        ? [...new Set([...this.settingsCopySections, section])]
        : this.settingsCopySections.filter(item => item !== section);
    },
    async copySettingsFromRoom() {
      if (this.configurationReadOnly || this.copyingSettings || !this.settingsCopySourceRoomId || this.settingsCopySections.length === 0) return;
      this.copyingSettings = true;
      try {
        const response = await roomConfigApi.getRoomConfig(this.settingsCopySourceRoomId);
        const sourceValues = roomCopyValuesFromConfig(response.data || {});
        const copiedValues = pickCopiedRoomFields(sourceValues, this.settingsCopySections);
        Object.entries(copiedValues).forEach(([key, value]) => {
          if (value !== undefined) this.form[key] = value;
        });
        this.validationErrors = {};
        this.formErrors = [];
        this.updateDirtyState();
        this.settingsCopyDialogVisible = false;
        const source = this.availableCopyRooms.find(room => room.id === this.settingsCopySourceRoomId);
        toast.success(this.$t('rooms.settings.copy.filled', { room: source?.name || '' }));
      } catch (error) {
        toast.error(this.$t('rooms.settings.copy.failed', { error: error.message || this.$t('common.errors.unknown') }));
      } finally {
        this.copyingSettings = false;
      }
    },
    getFormFingerprint() {
      return JSON.stringify({ saveNameForm: this.saveNameForm, form: this.form });
    },
    captureBaseline() {
      this.baselineFingerprint = this.getFormFingerprint();
      this.unsavedChanges = false;
    },
    updateDirtyState() {
      if (!this.baselineFingerprint) return;
      this.unsavedChanges = this.getFormFingerprint() !== this.baselineFingerprint;
    },
    handleBeforeUnload(event) {
      if (!this.unsavedChanges || this.saving) return;
      event.preventDefault();
      event.returnValue = '';
    },
    clearFieldError(key) {
      if (!this.validationErrors[key]) return;
      const errors = { ...this.validationErrors };
      delete errors[key];
      this.validationErrors = errors;
      this.formErrors = Object.values(errors);
      if (this.saveNameError) this.formErrors.unshift(this.saveNameError);
    },
    clearSaveNameError() {
      if (!this.saveNameError) return;
      this.saveNameError = '';
      this.formErrors = Object.values(this.validationErrors);
    },
    toggleMoreSettings() {
      this.moreSettings = !this.moreSettings;
      if (this.moreSettings && this.activeTab === 'basic') this.activeTab = 'gameplay';
      else if (!this.moreSettings && !['special-lists', 'token', 'maintenance'].includes(this.activeTab)) this.activeTab = 'basic';
    },
    toggleSensitiveField(key) {
      this.revealedFields = { ...this.revealedFields, [key]: !this.revealedFields[key] };
    },
    isFieldDisabled(field) {
      return this.configurationReadOnly || Boolean(field.disabledWhen && !this.form[field.disabledWhen]);
    },
    focusFirstError() {
      let targetId = '';
      if (this.saveNameError) {
        this.saveIdentityOpen = true;
        targetId = 'room-savename';
      } else {
        const invalidKey = Object.keys(this.validationErrors)[0];
        this.moreSettings = true;
        const invalidSection = this.settingsSections.find(section => section.fields.some(field => field.key === invalidKey));
        if (invalidSection) this.activeTab = invalidSection.key;
        if (invalidKey) targetId = `room-setting-${invalidKey}`;
      }
      this.$nextTick(() => {
        const target = targetId ? document.getElementById(targetId) : this.$refs.validationAlert?.$el;
        target?.focus?.();
        target?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      });
    },
    getFieldError(key) {
      return this.validationErrors[key] || '';
    },
    isFieldInvalid(key) {
      return Boolean(this.validationErrors[key]);
    },
    validationMessage(key, error) {
      if (!error) return '';
      const field = this.settingsSections.flatMap(section => section.fields).find(item => item.key === key);
      const label = field?.label || key;
      return this.$t(`rooms.settings.validation.${error.code}`, { label, ...error });
    },
    validateField(field) {
      if (this.isFieldDisabled(field)) {
        this.clearFieldError(field.key);
        return true;
      }
      const errors = { ...this.validationErrors };
      const keys = field.key === 'max_players' ? [field.key, 'whitelist_slots'] : [field.key];
      keys.forEach(key => {
        const target = this.settingsSections.flatMap(section => section.fields).find(item => item.key === key);
        if (!target || this.isFieldDisabled(target)) {
          delete errors[key];
          return;
        }
        const result = validateRoomField(key, this.form[key], this.form, this.roomSchema);
        if (result) errors[key] = this.validationMessage(key, result);
        else delete errors[key];
      });
      this.validationErrors = errors;
      this.formErrors = Object.values(errors);
      if (this.saveNameError) this.formErrors.unshift(this.saveNameError);
      return !errors[field.key];
    },
    validateSettings() {
      const results = validateRoomSettings(
        this.form,
        this.roomSchema,
        key => {
          const field = this.settingsSections.flatMap(section => section.fields).find(item => item.key === key);
          return field ? this.isFieldDisabled(field) : false;
        }
      );
      const errors = Object.fromEntries(
        Object.entries(results).map(([key, error]) => [key, this.validationMessage(key, error)])
      );
      this.validationErrors = errors;

      this.saveNameError = '';
      if (!this.isEdit) {
        if (!this.saveNameForm.savename) this.saveNameError = this.$t('rooms.settings.validation.archiveName');
        else if (!ROOM_ARCHIVE_RULE.pattern.test(this.saveNameForm.savename)) this.saveNameError = this.$t('rooms.settings.validation.archiveNameInvalid');
      }

      const validationMessages = [...Object.values(errors)];
      if (this.saveNameError) validationMessages.unshift(this.saveNameError);
      this.formErrors = validationMessages;
      return validationMessages.length === 0;
    },
    goBack() {
      if (this.setupMode) { this.$emit('cancel'); return; }
      this.$router.push('/rooms/list');
    },
    handleAddUser(users) {
      this.form.adminList = users.admin;
      this.form.blockList = users.block;
      this.form.whiteList = users.white;
      this.updateDirtyState();
    },
    handleInputToken(token) {
      this.form.serverToken = token;
      this.updateDirtyState();
    },
    async loadRoomSettings(roomId, { notify = true } = {}) {
      try {
        this.loading = true;
        this.loadError = '';
        this.formErrors = [];
        const response = await roomConfigApi.getRoomConfig(roomId);
        
        if (response && response.status === 200 && response.data) {
          // 适配新的嵌套数据结构
          const configData = response.data;
          this.roomSchema = Array.isArray(configData.__schema) ? configData.__schema : [];
          this.configurationSync = configData.__sync || null;
          this.configurationRevision = configData.__revision || '';
          
          // 处理GAMEPLAY部分
          if (configData.GAMEPLAY) {
            this.form.game_mode = configData.GAMEPLAY.game_mode ?? this.form.game_mode;
            this.form.max_players = parseInt(configData.GAMEPLAY.max_players ?? this.form.max_players, 10);
            this.form.pvp = configData.GAMEPLAY.pvp === 'true';
            this.form.pause_when_empty = configData.GAMEPLAY.pause_when_empty === 'yes' || configData.GAMEPLAY.pause_when_empty === 'true';
            this.form.vote_enabled = configData.GAMEPLAY.vote_enabled === 'true';
            this.form.vote_kick_enabled = configData.GAMEPLAY.vote_kick_enabled === 'true';
          }
          
          // 处理NETWORK部分
          if (configData.NETWORK) {
            this.form.lan_only_cluster = configData.NETWORK.lan_only_cluster === 'true';
            this.form.cluster_intention = configData.NETWORK.cluster_intention ?? this.form.cluster_intention;
            this.form.cluster_password = configData.NETWORK.cluster_password ?? '';
            this.form.cluster_description = configData.NETWORK.cluster_description ?? '';
            this.form.cluster_name = configData.NETWORK.cluster_name ?? '';
            this.form.offline_cluster = configData.NETWORK.offline_cluster === 'true';
            this.form.cluster_language = configData.NETWORK.cluster_language ?? this.form.cluster_language;
            this.form.whitelist_slots = parseInt(configData.NETWORK.whitelist_slots ?? this.form.whitelist_slots, 10);
            this.form.tick_rate = parseInt(configData.NETWORK.tick_rate ?? this.form.tick_rate, 10);
            this.form.autosaver_enabled = configData.NETWORK.autosaver_enabled === 'true';
            this.form.idle_timeout = parseInt(configData.NETWORK.idle_timeout ?? this.form.idle_timeout, 10);
          }
          
          // 处理MISC部分
          if (configData.MISC) {
            this.form.console_enabled = configData.MISC.console_enabled === 'true';
            this.form.max_snapshots = parseInt(configData.MISC.max_snapshots ?? this.form.max_snapshots, 10);
          }
          
          // 处理SHARD部分
          if (configData.SHARD) {
            this.form.shard_enabled = configData.SHARD.shard_enabled === 'true';
            this.form.bind_ip = configData.SHARD.bind_ip ?? '';
            this.form.master_ip = configData.SHARD.master_ip ?? '';
            this.form.master_port = parseInt(configData.SHARD.master_port ?? this.form.master_port, 10);
            this.form.cluster_key = configData.SHARD.cluster_key ?? '';
          }
          
          // 处理STEAM部分
          if (configData.STEAM) {
            this.form.steam_group_only = configData.STEAM.steam_group_only === 'true';
            this.form.steam_group_id = parseInt(configData.STEAM.steam_group_id ?? this.form.steam_group_id, 10);
            this.form.steam_group_admins = configData.STEAM.steam_group_admins === 'true';
          }
          
          if (notify) toast.success(this.$t('rooms.settings.feedback.loaded'));
          this.captureBaseline();
        } else {
          throw new Error(this.$t('rooms.settings.feedback.loadFailed'));
        }
      } catch (error) {
        console.error('Failed to load room configuration:', error);
        this.loadError = this.handleError(error, this.$t('rooms.settings.feedback.loadingFailed'));
      } finally {
        this.loading = false;
      }
    },
    async saveSettings() {
      try {
        if (this.configurationReadOnly) {
          toast.error(this.$t('rooms.settings.feedback.readOnly'));
          return;
        }
        this.formErrors = [];
        const pendingListErrors = [];
        
        if (!this.validateSettings()) {
          toast.error(this.$t('rooms.settings.validation.completeForm'));
          this.focusFirstError();
          return;
        }
        if (!this.isEdit) this.savename = this.saveNameForm.savename;
        if (!this.isEdit && !this.form.offline_cluster) {
          const tokenError = clusterTokenError(this.form.serverToken, { translator: this.$t });
          if (tokenError) {
            toast.error(tokenError);
            this.activeTab = 'token';
            this.$nextTick(() => document.getElementById('server-token')?.focus());
            return;
          }
        }
        
        // 将表单数据转换为API所需的格式
        const convertedData = {
          GAMEPLAY: {
            game_mode: this.form.game_mode.toString(),
            max_players: this.form.max_players.toString(),
            pvp: this.form.pvp.toString(),
            pause_when_empty: this.form.pause_when_empty ? "yes" : "no",
            vote_enabled: this.form.vote_enabled.toString(),
            vote_kick_enabled: this.form.vote_kick_enabled.toString()
          },
          NETWORK: {
            lan_only_cluster: this.form.lan_only_cluster.toString(),
            cluster_intention: this.form.cluster_intention,
            cluster_password: this.form.cluster_password,
            cluster_description: this.form.cluster_description,
            cluster_name: this.form.cluster_name,
            offline_cluster: this.form.offline_cluster.toString(),
            cluster_language: this.form.cluster_language,
            whitelist_slots: this.form.whitelist_slots.toString(),
            tick_rate: this.form.tick_rate.toString(),
            autosaver_enabled: this.form.autosaver_enabled.toString(),
            idle_timeout: this.form.idle_timeout.toString()
          },
          MISC: {
            console_enabled: this.form.console_enabled.toString(),
            max_snapshots: this.form.max_snapshots.toString()
          },
          SHARD: {
            shard_enabled: this.form.shard_enabled.toString(),
            bind_ip: this.form.bind_ip,
            master_ip: this.form.master_ip,
            master_port: this.form.master_port.toString(),
            cluster_key: this.form.cluster_key
          },
          STEAM: {
            steam_group_only: this.form.steam_group_only.toString(),
            steam_group_id: this.form.steam_group_id.toString(),
            steam_group_admins: this.form.steam_group_admins.toString()
          }
        };
        
        this.saving = true;
        if (this.isEdit) {
          // 编辑模式: 使用已有的roomId
          await roomConfigApi.saveRoomConfig(this.roomId, convertedData, this.configurationRevision);
          await this.loadRoomSettings(this.roomId, { notify: false });
        } else {
          // 创建模式: v2 会先真实创建房间，再应用完整 cluster.ini 配置。
          const created = await roomConfigApi.createRoom(
            this.savename,
            convertedData,
            this.form.serverToken
          );
          const createdRoom = created.data;
          const roomValue = createdRoom.id || this.savename;
          this.roomId = roomValue;
          this.savename = createdRoom.name || this.savename;
          this.isEdit = true;
          if (typeof applyNewRoomAutomationDefaults === 'function' && (this.automaticBackup || this.automaticModUpdate || this.automaticGameUpdate)) {
            const automationWarnings = await applyNewRoomAutomationDefaults(roomValue, {
              automaticBackup: Boolean(this.automaticBackup),
              automaticModUpdate: Boolean(this.automaticModUpdate),
              automaticGameUpdate: Boolean(this.automaticGameUpdate),
              translator: this.$t
            });
            pendingListErrors.push(...automationWarnings);
          } else if (this.automaticBackup) {
            try {
              const schedules = await backupsV2API.schedules(roomValue);
              const defaults = schedules.defaults || {};
              if (!schedules.items?.length && !schedules.legacyPolicy?.enabled) await backupsV2API.configureSchedule(roomValue, { name: this.$t('novice.backupName'), schedule: defaults.schedule || '0 4 * * *', timezone: defaults.timezone || 'Asia/Shanghai', keep: 7, enabled: true, createNew: true });
            } catch { pendingListErrors.push(this.$t('novice.backupSetupFailed')); }
          }
          const { adminList, blockList, whiteList } = this.form;
          // 每次名单写入都会生成新 revision，必须按顺序应用。
          const pendingLists = [
            { label: this.$t('rooms.settings.lists.administrators'), values: adminList, update: serverApi.updateAdminList },
            { label: this.$t('rooms.settings.lists.blocklist'), values: blockList, update: serverApi.updateBlockList },
            { label: this.$t('rooms.settings.lists.allowlist'), values: whiteList, update: serverApi.updateWhiteList }
          ];
          for (const list of pendingLists) {
            if (!list.values.length) continue;
            try {
              await list.update(roomValue, list.values);
            } catch (error) {
              pendingListErrors.push(`${list.label}: ${error.message || this.$t('rooms.settings.feedback.listWriteFailed')}`);
            }
          }
          await this.loadRoomSettings(roomValue, { notify: false });
          this.captureBaseline();
          if (!this.setupMode) await this.$router.replace({
            path: this.$route.path,
            query: { ...this.$route.query, id: roomValue }
          });
        }

        if (pendingListErrors.length) {
          this.postCreateWarnings = pendingListErrors;
          toast.warning(this.$t('novice.createdNeeds'), { description: pendingListErrors.join('; ') });
        } else {
          toast.success(this.$t('rooms.settings.feedback.saved'));
        }
        this.captureBaseline();
        if (this.setupMode) this.$emit('saved', this.roomId);
      } catch (error) {
        console.error('Failed to save room configuration:', error);
        this.handleError(error, this.$t('rooms.settings.feedback.saveFailed'));
      } finally {
        this.saving = false;
      }
    },
    handleError(error, defaultMessage) {
      const revisionConflict = error.code === 'CONFIG_REVISION_CONFLICT' || error?.context?.targetErrorCode === 'CONFIG_REVISION_CONFLICT';
      let errorMessage = error.message || defaultMessage;

      if (revisionConflict) {
        errorMessage = this.$t('rooms.settings.feedback.revisionConflict');
      }

      if (error.details && error.details.fields) {
        const fieldErrors = Object.fromEntries(
          Object.entries(error.details.fields).map(([key, message]) => [frontendRoomFieldKey(key), message])
        );
        this.validationErrors = { ...this.validationErrors, ...fieldErrors };
        this.formErrors = Object.values(this.validationErrors);
        this.focusFirstError();
      }
      
      if (error.response && !revisionConflict) {
        // 处理HTTP错误
        switch (error.response.status) {
          case 400:
            errorMessage = this.$t('rooms.settings.feedback.badRequest');
            break;
          case 401:
            errorMessage = this.$t('rooms.settings.feedback.unauthorized');
            break;
          case 403:
            errorMessage = this.$t('rooms.settings.feedback.forbidden');
            break;
          case 404:
            errorMessage = this.$t('rooms.settings.feedback.notFound');
            break;
          case 500:
            errorMessage = this.$t('rooms.settings.feedback.serverError');
            break;
          default:
            errorMessage = this.$t('rooms.settings.feedback.requestFailed', { status: error.response.status });
        }
        
        // 如果有详细的错误信息，添加到表单错误列表
        if (error.response.data && error.response.data.errors) {
          this.formErrors = Array.isArray(error.response.data.errors) 
            ? error.response.data.errors 
            : [error.response.data.errors];
        }
      } else if (!revisionConflict && error.request) {
        errorMessage = this.$t('rooms.settings.feedback.networkFailed');
      }
      
      toast.error(errorMessage, { id: globalJobFailureToastId(error?.context?.jobId) });
      return errorMessage;
    }
  },
  watch: {
    form: {
      deep: true,
      handler() {
        this.updateDirtyState();
      }
    },
    saveNameForm: {
      deep: true,
      handler() {
        this.updateDirtyState();
      }
    },
    '$route.query.tab'(tab) {
      const value = String(tab || '');
      if (this.isEdit && (value === 'auto-update' || value === 'maintenance')) this.activeTab = 'maintenance';
      else if (value === 'token') this.activeTab = 'token';
      else if (value === 'special-lists') this.activeTab = 'special-lists';
    }
  },
  async beforeRouteLeave() {
    return this.confirmLeaveRoomSettings();
  },
  async beforeRouteUpdate(to, from) {
    if (to.query.id !== from.query.id) return this.confirmLeaveRoomSettings();
    return true;
  }
}
</script>

<style lang="scss" scoped>
.room-settings-page {
  display: flex;
  flex-direction: column;
  gap: 24px;
  width: 100%;
  min-width: 0;
}

.page-header,
.header-actions,
.title-row,
.section-title,
.loading-state {
  display: flex;
  align-items: center;
}

.page-header {
  justify-content: space-between;
  gap: 16px;
}

.title-section {
  min-width: 0;

  h1 {
    margin: 0;
    font-size: 24px;
    font-weight: 600;
  }

  p {
    margin: 4px 0 0;
    color: var(--muted-foreground);
    font-size: 14px;
  }
}

.title-row {
  flex-wrap: wrap;
  gap: 10px;
}

.runtime-source-badge {
  min-width: 0;
  max-width: min(420px, 45vw);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.change-state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--muted-foreground);
  font-size: 12px;
  line-height: 20px;
}

.change-state-dot {
  width: 7px;
  height: 7px;
  background: var(--chart-2);
  border-radius: 999px;
}

.change-state[data-dirty='true'] .change-state-dot {
  background: var(--chart-3);
}

.room-reference {
  display: block;
  width: fit-content;
  max-width: 100%;
  margin-top: 6px;
  overflow: hidden;
  color: var(--muted-foreground);
  font-size: 12px;
  line-height: 18px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.header-actions {
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.loading-state {
  justify-content: center;
  gap: 8px;
  min-height: 48px;
  color: var(--muted-foreground);
}

.error-alert,
.save-name-card {
  margin: 0;
}

.save-name-card :deep([data-slot='card-header']),
.settings-section-card :deep([data-slot='card-header']) {
  border-bottom: 1px solid var(--border);
}

.save-name-card :deep([data-slot='field-group']) {
  max-width: 560px;
}

.error-list {
  margin: 6px 0 0;
  padding-left: 18px;
}

.placement-managed-alert {
  margin-bottom: 16px;
}

.settings-tabs {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  min-width: 0;
}

.settings-tabs-nav {
  flex: 1 1 15rem;
  width: 100%;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  border-bottom: 1px solid var(--border);
  scrollbar-width: thin;
}

.settings-tab-list {
  display: inline-flex;
  width: max-content;
  min-width: 100%;
  height: auto;
  padding: 0 0 8px;
  flex: none;
  align-self: flex-start;
  max-width: none;
  justify-content: flex-start;
  overflow: visible;
}

.settings-tab-trigger {
  min-height: 32px;
  flex: none;
  padding-right: 12px;
  padding-left: 12px;
}

.settings-tab-content {
  min-width: 0;
  margin: 0;
}

.settings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 18px 24px;
}

.setting-field {
  min-width: 0;
}

.setting-field--wide {
  grid-column: 1 / -1;
}

.setting-field--switch {
  min-height: 72px;
  padding: 12px 14px;
  background: var(--muted);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.setting-field--switch[data-disabled] {
  background: transparent;
}

.setting-field[data-orientation='horizontal'] {
  justify-content: space-between;
  gap: 16px;
}

.setting-field[data-orientation='horizontal'] :deep([data-slot='field-content']) {
  min-width: 0;
}

.setting-field[data-orientation='horizontal'] :deep([data-slot='switch']) {
  flex: none;
}

.section-title {
  gap: 8px;

  svg {
    width: 18px;
    height: 18px;
  }
}

.required-indicator {
  margin-left: 2px;
  color: var(--destructive);
}

.field-constraint {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  color: var(--muted-foreground);
  font-size: 12px;
  line-height: 18px;
}

.field-constraint :deep([data-slot='badge']) {
  flex: none;
}

@media (max-width: 920px) {
  .settings-grid {
    grid-template-columns: 1fr;
  }

  .setting-field--wide {
    grid-column: auto;
  }
}

@media (max-width: 760px) {
  .page-header {
    align-items: stretch;
    flex-direction: column;
  }

  .header-actions > * {
    flex: 1;
  }

  .settings-tab-list {
    min-width: max-content;
  }

  .save-name-card :deep([data-slot='card-action']) {
    grid-row: auto;
    grid-column: 1 / -1;
    justify-self: start;
  }
}
</style>
