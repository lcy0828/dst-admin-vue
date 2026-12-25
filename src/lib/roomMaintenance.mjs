import {
  GAME_AUTO_UPDATE_ACTION, ROOM_MAINTENANCE_GROUP_NAME, configureRoomGameAutoUpdate, summarizeGameAutoUpdate
} from './roomAutoUpdateSupport.mjs'
import { roomModUpdateErrorKey } from './roomModOverview.mjs'

function items(response) {
  // Some older panels encode empty slices as null.
  if (response?.items === null && !response.total) return []
  if (!Array.isArray(response?.items)) throw new TypeError('Invalid maintenance list')
  return response.items
}

function inRoom(value, roomId) {
  return value && (value.roomId === undefined || value.roomId === roomId)
}

export function gameSchedule(roomId, taskList, groupList) {
  const allTasks = items(taskList)
  const groups = items(groupList)
  if (taskList.total > allTasks.length || groupList.total > groups.length || allTasks.some(task => !task?.action) ||
      [...allTasks, ...groups].some(item => !inRoom(item, roomId) || !item.id || typeof item.enabled !== 'boolean')) {
    throw new TypeError('Invalid maintenance schedules')
  }
  const tasks = allTasks.filter(task => task.action === GAME_AUTO_UPDATE_ACTION)
  const summary = summarizeGameAutoUpdate(tasks, groups)
  const groupStatus = new Map(groups.map(group => [group.id, group.enabled]))
  const active = tasks.filter(task => task.enabled && groupStatus.get(task.groupId))
  const next = active.map(task => task.nextRunAt).filter(value => value && Number.isFinite(Date.parse(value)))
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0]
  const missingGroup = tasks.some(task => !groupStatus.has(task.groupId))
  return {
    ...summary, tasks, groups, next, enabled: active.length > 0,
    issue: missingGroup ? 'missingGroup' : summary.multiple ? 'multiple' : summary.groupPaused ? 'groupPaused' : ''
  }
}

export async function readGameSchedule(roomId, api) {
  const [tasks, groups] = await Promise.all([api.tasks(roomId), api.groups(roomId)])
  return gameSchedule(roomId, tasks, groups)
}

function scheduleGroup(schedule) {
  return schedule.groups.find(group => schedule.task
    ? group.id === schedule.task.groupId
    : group.name === ROOM_MAINTENANCE_GROUP_NAME)
}

function samePlan(previous, current) {
  const before = scheduleGroup(previous)
  const after = scheduleGroup(current)
  return !previous.issue && !current.issue && before?.id === after?.id && before?.revision === after?.revision &&
    ['id', 'revision', 'groupId', 'enabled', 'schedule', 'timezone'].every(key => previous.task?.[key] === current.task?.[key])
}

// A task revision cannot guard another tab adding a second task or pausing
// the group. Only display the enabled state read back for the whole room.
export async function saveGameSchedule(roomId, api, original, input, active = () => true) {
  const current = await readGameSchedule(roomId, api)
  if (!active()) return
  if (!samePlan(original, current)) return { schedule: current, warning: 'planChanged' }
  if (!current.configured && !input.enabled) return { schedule: current }
  let saved
  try {
    const result = await configureRoomGameAutoUpdate(roomId, {
      ...input, tasks: current.tasks, groups: current.groups, automationApi: api, active
    })
    saved = result.task
  } catch (error) {
    if (error?.code !== 'AUTOMATION_REVISION_CONFLICT') throw error
    if (!active()) return
    return { schedule: await readGameSchedule(roomId, api), warning: 'planChanged' }
  }
  if (!active()) return
  let schedule
  try {
    schedule = await readGameSchedule(roomId, api)
  } catch {
    return { schedule: undefined, warning: 'planUnverified' }
  }
  if (schedule.issue || !saved?.id || schedule.task?.id !== saved.id || schedule.task.revision !== saved.revision ||
      schedule.enabled !== input.enabled || schedule.task.schedule !== saved.schedule || schedule.task.timezone !== saved.timezone) {
    return { schedule, warning: 'planChangedAfterSave' }
  }
  return { schedule }
}

const gameReasons = new Set(['players_online', 'presence_unknown', 'blocked', 'up_to_date', 'already_running', 'dependency_pending'])
const gameStatuses = new Set(['queued', 'running', 'succeeded', 'failed', 'canceled', 'skipped'])
function gameOutcome(run) {
  if (run.status !== 'skipped') return gameStatuses.has(run.status) ? run.status : 'unconfirmed'
  if (run.skipReason) return gameReasons.has(run.skipReason) ? run.skipReason : 'skipped'
  // Legacy runs stored only the scheduler's fixed messages. Never show the
  // arbitrary suffix (diagnostics and IDs), or infer a reason from other text.
  const output = String(run.output || '').trim()
  if (output.startsWith('受影响房间仍有玩家在线，等待下次检查')) return 'players_online'
  if (output.startsWith('无法确认受影响房间无人，已跳过自动维护')) return 'presence_unknown'
  if (run.error === '上一轮仍在运行') return 'already_running'
  if (run.error === '依赖任务不存在' || /^依赖任务“.+”尚未成功执行$/.test(run.error)) return 'dependency_pending'
  if (output === '游戏服务端已是最新版本，无需重启') return 'up_to_date'
  if (output.startsWith('game release preview contains blockers')) return 'blocked'
  return 'skipped'
}

export async function scheduledGameRuns(roomId, api, tasks, active = () => true) {
  // A recreated room may reuse a directory ID. Its new schedules have
  // different IDs, so older runs belong only in the full task history.
  const ids = new Set(tasks.filter(task => inRoom(task, roomId) && task.action === GAME_AUTO_UPDATE_ACTION)
    .map(task => task.id).filter(Boolean))
  if (!ids.size) return []
  const scope = ids.size === 1 ? { taskId: [...ids][0] } : {}
  let filters = { ...scope, action: GAME_AUTO_UPDATE_ACTION, trigger: 'schedule' }
  let response
  try {
    response = await api.runs(roomId, { ...filters, limit: 3 })
  } catch (error) {
    if (![400, 422].includes(error?.status)) throw error
    if (!active()) return []
    filters = scope
    response = await api.runs(roomId, { ...filters, limit: 12 })
  }
  // Older servers may silently ignore the new filters. Multiple schedules
  // also share a feed with removed tasks. Bound extra reads to two pages.
  const rows = []
  const seen = new Set()
  let offset = 0
  for (let page = 0; ; page++) {
    const batch = items(response)
    if (response.offset !== undefined && response.offset !== offset ||
        page && batch.length && batch.every(run => seen.has(run?.id))) {
      throw new TypeError('Invalid maintenance history page')
    }
    const relevant = batch.filter(run => inRoom(run, roomId) && ids.has(run.taskId) &&
      run.action === GAME_AUTO_UPDATE_ACTION && run.trigger === 'schedule' && !seen.has(run.id))
    for (const run of batch) if (run?.id) seen.add(run.id)
    rows.push(...relevant.slice(0, 3 - rows.length))
    offset += batch.length
    if (rows.length === 3 || !(response.total > offset)) break
    if (!active()) return []
    if (!batch.length || page === 2) {
      if (rows.length) break
      throw new TypeError('Incomplete maintenance history')
    }
    response = await api.runs(roomId, { ...filters, limit: 30, offset })
  }
  return rows.map(run => ({
    id: run.id, at: run.finishedAt || run.startedAt || run.createdAt, result: gameOutcome(run)
  }))
}

const modResults = new Set(['up_to_date', 'available', 'waiting_for_players', 'presence_unknown', 'scheduled',
  'loaded', 'prepared', 'failed', 'canceled', 'blocked', 'busy', 'unconfirmed'])

export function modHistory(state) {
  if (!Array.isArray(state?.recentAutomation)) return []
  return state.recentAutomation.filter(item => item && ['check', 'apply'].includes(item.action))
    .slice(0, 3)
    .map(item => ({
      at: item.finishedAt, action: item.action, result: modResults.has(item.result) ? item.result : 'unconfirmed'
    }))
}

export function modProgress(state) {
  if (!state) return ''
  if (['PLAYER_PRESENCE_STALE', 'PLAYER_PRESENCE_CHECK_FAILED', 'PLAYER_PRESENCE_RECHECK_FAILED'].includes(state.errorCode)) return 'results.presence_unknown'
  if (state.status === 'waiting_for_players' && state.presenceFresh === false) return 'results.presence_unknown'
  if (state.errorCode === 'MOD_UPDATE_VERSION_UNCONFIRMED') return 'results.unconfirmed'
  if (state.errorMessage) return roomModUpdateErrorKey(state)
  switch (state.status) {
    case 'waiting_for_players':
    case 'prepared':
    case 'scheduled':
    case 'loaded':
    case 'blocked': return 'results.' + state.status
    case 'checking':
    case 'preparing':
    case 'activating':
    case 'verifying':
    case 'rolled_back': return 'progress.' + state.status
    case 'available':
      return state.checkSummary?.complete && state.availableModIds?.length ? '' : 'results.unconfirmed'
    case 'idle':
      if (!state.lastCheckedAt && !state.checkSummary) return ''
      return state.lastCheckedAt && state.checkSummary?.complete === true && !state.checkSummary.unknown && !state.checkSummary.outdated &&
        state.availableModIds?.length === 0 && !state.pendingUpdate?.modIds?.length ? 'results.up_to_date' : 'results.unconfirmed'
    default: return ''
  }
}

export function checkedModOverview(roomId, overview) {
  const { policy, state } = overview || {}
  if (!inRoom(policy, roomId) || !inRoom(state, roomId) ||
    ['autoCheck', 'autoPrepare', 'applyWhenEmpty'].some(key => typeof policy[key] !== 'boolean')) {
    throw new TypeError('Invalid mod policy')
  }
  return overview
}

export function checkNoticePolicy(roomId, policy) {
  if (!inRoom(policy, roomId) || typeof policy.enabled !== 'boolean' ||
    !Number.isInteger(policy.countdownSeconds) || policy.countdownSeconds < 10 || policy.countdownSeconds > 600) {
    throw new TypeError('Invalid notice policy')
  }
  return { enabled: policy.enabled, countdownSeconds: policy.countdownSeconds }
}

// This legacy endpoint has no revision field. Detect an edit from another
// open page before replacing the two settings, including a custom countdown.
export async function saveNoticePolicy(api, roomId, original, draft, staleMessage, active = () => true) {
  const input = checkNoticePolicy(roomId, draft)
  const current = checkNoticePolicy(roomId, await api.policy(roomId))
  if (!active() || current.enabled !== original.enabled || current.countdownSeconds !== original.countdownSeconds) {
    throw new Error(staleMessage)
  }
  const saved = checkNoticePolicy(roomId, await api.savePolicy(roomId, input))
  if (saved.enabled !== input.enabled || saved.countdownSeconds !== input.countdownSeconds) throw new Error(staleMessage)
  return saved
}
