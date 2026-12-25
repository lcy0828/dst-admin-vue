import {
  ArchiveRestore,
  Blocks,
  CalendarClock,
  FileSearch,
  Globe2,
  House,
  LayoutDashboard,
  Megaphone,
  RefreshCw,
  RadioTower,
  ServerCog,
  Settings2,
  ShieldCheck,
  Sparkles,
  UsersRound
} from '@lucide/vue'

export const V2_NAVIGATION = [
  {
    labelKey: 'navigation.sections.overview',
    items: [
      { labelKey: 'navigation.dashboard', to: '/dashboard', icon: LayoutDashboard }
    ]
  },
  {
    labelKey: 'navigation.sections.services',
    items: [
      { labelKey: 'rooms.settings.automaticMaintenance', to: '/rooms/maintenance', icon: RefreshCw },
      {
        labelKey: 'navigation.servers',
        icon: ServerCog,
        children: [
          { labelKey: 'navigation.commandSettings', to: '/servers/commands' },
          { labelKey: 'navigation.gameTools', to: '/servers/tools' },
          { labelKey: 'navigation.gameReleases', to: '/servers/releases' },
          { labelKey: 'performance.title', to: '/servers/performance' }
        ]
      },
      {
        labelKey: 'navigation.rooms',
        icon: House,
        children: [
          { labelKey: 'navigation.roomList', to: '/rooms/list' },
          { labelKey: 'navigation.roomTopology', to: '/rooms/topology' },
          { labelKey: 'navigation.roomDiagnostics', to: '/rooms/diagnostics' }
        ]
      },
      {
        labelKey: 'navigation.worlds',
        icon: Globe2,
        children: [
          { labelKey: 'navigation.worldList', to: '/worlds/list' },
          { labelKey: 'navigation.worldSettings', to: '/worlds/settings' },
          { labelKey: 'navigation.worldState', to: '/worlds/state' },
          { labelKey: 'navigation.worldMaps', to: '/worlds/maps' }
        ]
      }
    ]
  },
  {
    labelKey: 'navigation.sections.content',
    items: [
      {
        labelKey: 'navigation.mods',
        icon: Blocks,
        to: '/mods'
      },
      {
        labelKey: 'navigation.players',
        icon: UsersRound,
        children: [
          { labelKey: 'navigation.playerList', to: '/players/list' },
          { labelKey: 'playerSelf.title', to: '/players/self-service', ownerOnly: true, requiresFeature: 'playerSelfService' },
          { labelKey: 'navigation.bans', to: '/players/bans' }
        ]
      }
    ]
  },
  {
    labelKey: 'navigation.sections.operations',
    items: [
      { labelKey: 'ai.title', to: '/ai', icon: Sparkles },
      {
        labelKey: 'navigation.logs',
        icon: FileSearch,
        children: [
          { labelKey: 'navigation.logQuery', to: '/logs/query' },
          { labelKey: 'serviceLogs.title', to: '/logs/service' },
          { labelKey: 'navigation.logRules', to: '/logs/rules' }
        ]
      },
      { labelKey: 'navigation.announcements', to: '/announcements', icon: Megaphone },
      { labelKey: 'navigation.backups', to: '/backups', icon: ArchiveRestore },
      {
        labelKey: 'navigation.schedules',
        icon: CalendarClock,
        children: [
          { labelKey: 'navigation.taskList', to: '/cron/tasks' },
          { labelKey: 'navigation.createTask', to: '/cron/add' },
          { labelKey: 'navigation.taskGroup', to: '/cron/groups' },
          { labelKey: 'navigation.executionLogs', to: '/cron/logs' },
          { labelKey: 'navigation.runtimeStatistics', to: '/cron/charts' },
          { labelKey: 'navigation.importExport', to: '/cron/import-export' }
        ]
      }
    ]
  },
  {
    labelKey: 'navigation.sections.settings',
    items: [
      {
        labelKey: 'navigation.agents',
        icon: RadioTower,
        children: [
          { labelKey: 'navigation.agentList', to: '/agents/list' },
          { labelKey: 'navigation.agentCommands', to: '/agents/command' },
          { labelKey: 'navigation.agentSecurity', to: '/agents/security' }
        ]
      },
      { labelKey: 'navigation.systemSettings', to: '/system/settings', icon: Settings2 }
    ]
  }
]

export function navigationForFeatures(features = {}, { fleetMode = true, owner = false } = {}) {
  const commonPaths = ['/dashboard', '/rooms/list', '/players/list', '/mods', '/backups', '/system/settings']
  const all = V2_NAVIGATION.flatMap(section => section.items)
  const flat = all.flatMap(item => item.children?.map(child => ({ ...child, icon: item.icon })) || [item])
  const common = commonPaths.flatMap(path => { const item = flat.find(item => item.to === path); return item ? [item] : [] })
  const more = all.flatMap(item => {
    if (!fleetMode && item.labelKey === 'navigation.agents') return []
    if (item.children) {
      const children = item.children.filter(child => (
        (!child.ownerOnly || owner)
        && (!child.requiresFeature || features[child.requiresFeature] === true)
        && !commonPaths.includes(child.to)
        && (fleetMode || child.to !== '/rooms/topology')
      ))
      return children.length ? [{ ...item, children }] : []
    }
    return commonPaths.includes(item.to) ? [] : [item]
  }).filter(item => !item.requiresFeature || features[item.requiresFeature] !== false)
  if (owner) more.push({ labelKey: 'team.title', to: '/system/team', icon: ShieldCheck })
  if (!fleetMode) {
    more.push({
      labelKey: 'navigation.fleetDeployment',
      icon: RadioTower,
      children: [
        { labelKey: 'navigation.agentList', to: '/agents/list' },
        { labelKey: 'navigation.agentCommands', to: '/agents/command' },
        { labelKey: 'navigation.agentSecurity', to: '/agents/security' },
        { labelKey: 'navigation.roomTopology', to: '/rooms/topology' }
      ]
    })
  }
  return [{ labelKey: 'novice.common', items: common }, { labelKey: 'novice.more', items: more }]
}
