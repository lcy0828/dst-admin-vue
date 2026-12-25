import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { babelParse, parse } from '@vue/compiler-sfc'
import { computed, reactive, ref, watch } from 'vue'
import { roomMaintenanceMessages } from '../src/i18n/roomMaintenanceMessages.js'
import { pageHasMachineScope } from '../src/lib/pageScope.mjs'
import { navigationForFeatures } from '../src/v2/navigation.js'
import * as support from '../src/lib/roomAutoUpdateSupport.mjs'
import * as maintenance from '../src/lib/roomMaintenance.mjs'

const roomId = 'test-room'
const action = 'game.update-empty'
const task = {
  roomId, action, id: 'test-task', groupId: 'group', enabled: true, schedule: '0 */6 * * *', timezone: 'UTC',
  nextRunAt: '2026-02-03T06:00:00Z', dependencies: ['other'], timeoutSeconds: 1200, retryIntervalSeconds: 42, revision: 'previous'
}
const group = { roomId, id: 'group', name: 'room-maintenance', enabled: true }
const policy = { roomId, enabled: true, countdownSeconds: 75 }
const overview = {
  policy: {
    roomId, autoCheck: true, autoPrepare: true, applyWhenEmpty: false, gameAnnouncement: false,
    checkIntervalMinutes: 17, emptyGraceSeconds: 89, revision: 'initial'
  },
  state: { roomId, status: 'idle', availableModIds: [] }
}
const gameRun = { roomId, taskId: task.id, id: 'one', action, trigger: 'schedule', status: 'skipped', createdAt: '2026-02-03T06:00:00Z' }

test('maintenance opens directly from the sidebar on both local and multi-machine installs', () => {
  for (const fleetMode of [false, true]) {
    const section = navigationForFeatures({}, { fleetMode }).flatMap(section => section.items)
    assert.equal(section.filter(item => item.to === '/rooms/maintenance').length, 1)
  }
  assert.equal(pageHasMachineScope({ path: '/rooms/maintenance' }), true)
})

test('game update schedule uses only active groups, never assumes a missing group is active', () => {
  const schedule = (tasks, groups) => maintenance.gameSchedule(roomId, { items: tasks }, { items: groups })
  assert.equal(schedule(null, null).enabled, false)
  assert.equal(schedule([task], [group]).next, task.nextRunAt)
  assert.equal(schedule([task], [group]).preset, 'custom')
  const paused = schedule([task], [{ ...group, enabled: false }])
  assert.equal(paused.enabled, false)
  assert.equal(paused.next, undefined)
  assert.equal(paused.issue, 'groupPaused')
  assert.equal(schedule([], [{ ...group, enabled: false }]).issue, 'groupPaused')
  assert.equal(schedule([task], []).issue, 'missingGroup')
  const multiple = schedule([
    { ...task, enabled: false }, { ...task, id: 'later', nextRunAt: '2026-02-03T08:00:00Z' },
    { ...task, id: 'earlier', nextRunAt: '2026-02-03T07:00:00Z' }
  ], [group])
  assert.equal(multiple.issue, 'multiple')
  assert.equal(multiple.enabled, true)
  assert.equal(multiple.next, '2026-02-03T07:00:00Z')
  assert.throws(() => schedule([task], [{ ...group, roomId: 'other' }]))
  assert.throws(() => schedule([{ ...task, roomId: 'other' }], [group]))
  assert.throws(() => schedule(undefined, [group]))
  assert.throws(() => schedule([{ ...task, action: undefined }], [group]))
  assert.throws(() => maintenance.gameSchedule(roomId, { items: [], total: 1 }, { items: [group] }))
})

test('save preserves custom task fields and avoids writes for multiple, missing, or unconfigured schedules', async () => {
  const writes = []
  const automationApi = { updateTask: async (...args) => { writes.push(args); return task } }
  const save = (tasks, groups = [group]) => support.configureRoomGameAutoUpdate(roomId, {
    automationApi, tasks, groups, enabled: false, schedule: task.schedule
  })
  await save([])
  await assert.rejects(save([task, task]))
  await assert.rejects(save([task], []))
  assert.deepEqual(writes, [])
  await save([task])
  assert.equal(writes.length, 1)
  const [id, taskId, input] = writes[0]
  assert.deepEqual([id, taskId], [roomId, task.id])
  assert.equal(input.enabled, false)
  assert.equal(input.expectedRevision, task.revision)
  for (const field of ['timezone', 'schedule', 'timeoutSeconds', 'retryIntervalSeconds', 'groupId', 'dependencies']) {
    assert.deepEqual(input[field], task[field])
  }
})

test('scheduled game history filters out manual or unrelated tasks, limits rows, and hides raw output', async () => {
  const result = await maintenance.scheduledGameRuns(roomId, { async runs(id, query) {
    assert.equal(id, roomId)
    assert.deepEqual(query, { taskId: task.id, action, trigger: 'schedule', limit: 3 })
    return { items: [
      { ...gameRun, taskId: 'deleted' }, { ...gameRun, taskId: undefined }, { ...gameRun, roomId: 'another' }, { ...gameRun, trigger: 'manual' }, { ...gameRun, action: 'backup.create' },
      { ...gameRun, skipReason: 'presence_unknown', output: 'arbitrary text' },
      { ...gameRun, skipReason: 'new_reason', output: '游戏服务端已是最新版本，无需重启' },
      { ...gameRun, status: 'failed', skipReason: 'up_to_date', error: 'arbitrary text' }, gameRun
    ] }
  } }, [task])
  assert.deepEqual(result.map(row => row.result), ['presence_unknown', 'skipped', 'failed'])
  assert.equal(result[0].at, gameRun.createdAt)
  assert.doesNotMatch(JSON.stringify(result), /arbitrary text|new_reason/)
})

test('dependency skips in new and old histories do not expose task names', async () => {
  const records = await maintenance.scheduledGameRuns(roomId, { async runs() {
    return { items: [{ ...gameRun, skipReason: 'dependency_pending' }, { ...gameRun, error: '依赖任务“test”尚未成功执行' }] }
  } }, [task])
  assert.deepEqual(records.map(row => row.result), ['dependency_pending', 'dependency_pending'])
  assert.doesNotMatch(JSON.stringify(records), /test/)
})

test('a recreated room never inherits old game history when it has no tasks or different plans', async () => {
  const calls = []
  const api = { async runs(id, query) {
    calls.push(query)
    return { items: [
      { ...gameRun, taskId: 'removed' }, { ...gameRun, taskId: 'second' }, gameRun
    ] }
  } }
  assert.deepEqual(await maintenance.scheduledGameRuns(roomId, api, []), [])
  assert.equal(calls.length, 0)
  const rows = await maintenance.scheduledGameRuns(roomId, api, [task, { ...task, id: 'second' }])
  assert.equal(rows.length, 2)
  assert.deepEqual(calls, [{ action, trigger: 'schedule', limit: 3 }])
})

test('old panels get one bounded fallback on unsupported filters and none on permission errors', async () => {
  const calls = []
  const result = await maintenance.scheduledGameRuns(roomId, { async runs(id, filters) {
    calls.push(filters)
    if (filters.action) throw { status: 400 }
    return { items: [
      { ...gameRun, output: '受影响房间仍有玩家在线，等待下次检查 (room)' },
      { ...gameRun, output: '无法确认受影响房间无人，已跳过自动维护 (room)' },
      { ...gameRun, output: '游戏服务端已是最新版本，无需重启' }
    ] }
  } }, [task])
  assert.deepEqual(result.map(row => row.result), ['players_online', 'presence_unknown', 'up_to_date'])
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[1], { taskId: task.id, limit: 12 })
  let denied = 0
  await assert.rejects(maintenance.scheduledGameRuns(roomId, { async runs() { denied++; throw { status: 403 } } }, [task]))
  assert.equal(denied, 1)
})

test('a 200 from an older panel that ignores trigger and a deleted schedule cannot hide active runs', async () => {
  for (const multiple of [false, true]) {
    const tasks = multiple ? [task, { ...task, id: 'second' }] : [task]
    const hidden = multiple ? { taskId: 'removed' } : { trigger: 'manual' }
    const list = [
      ...Array.from({ length: 3 }, (_, i) => ({ ...gameRun, ...hidden, id: 'ignored-' + i })),
      gameRun, { ...gameRun, id: 'two', taskId: tasks.at(-1).id }, { ...gameRun, id: 'three' }
    ]
    const reads = []
    const result = await maintenance.scheduledGameRuns(roomId, { async runs(id, query) {
      reads.push(query)
      const offset = query.offset || 0
      return { items: list.slice(offset, offset + query.limit), offset, total: list.length }
    } }, tasks)
    assert.deepEqual(result.map(item => item.id), ['one', 'two', 'three'])
    assert.equal(reads.length, 2)
    assert.equal(reads[1].offset, 3)
    assert.equal(reads[1].taskId, multiple ? undefined : task.id)
    assert.equal(reads[1].trigger, 'schedule')
  }
})

test('an incomplete history is bounded and never reported as empty', async () => {
  let reads = 0
  const api = { async runs(_, query) {
    reads++
    return { total: 10000, offset: query.offset || 0, items: Array.from({ length: query.limit }, (_, i) => ({
      ...gameRun, id: 'manual-' + ((query.offset || 0) + i), trigger: 'manual'
    })) }
  } }
  await assert.rejects(maintenance.scheduledGameRuns(roomId, api, [task]), /Incomplete/)
  assert.equal(reads, 3)
  await maintenance.scheduledGameRuns(roomId, api, [task], () => false)
  assert.equal(reads, 4)
  const repeats = { runs: async () => ({ total: 4, items: [{ ...gameRun, trigger: 'manual' }] }) }
  await assert.rejects(maintenance.scheduledGameRuns(roomId, repeats, [task]), /Invalid/)
})

test('changing a task revision, group or task set while editing cancels the stale write', async () => {
  const original = maintenance.gameSchedule(roomId, { items: [task] }, { items: [group] })
  for (const [tasks, groups] of [
    [[task, { ...task, id: 'second' }], [group]],
    [[{ ...task, revision: 'new' }], [group]],
    [[task], [{ ...group, enabled: false }]],
    [[task], []],
    [[], [group]]
  ]) {
    const api = { tasks: async () => ({ items: tasks }), groups: async () => ({ items: groups }) }
    const outcome = await maintenance.saveGameSchedule(roomId, api, original, { enabled: false })
    assert.equal(outcome.warning, 'planChanged')
    assert.deepEqual(outcome.schedule.tasks, tasks)
  }
})

test('a room switch during group creation cancels any subsequent task write', async () => {
  let current = true
  const api = {
    tasks: async () => ({ items: [] }), groups: async () => ({ items: [] }),
    createGroup: async () => { current = false; return group },
    createTask: async () => assert.fail('stale task submitted')
  }
  const original = await maintenance.readGameSchedule(roomId, api)
  await assert.rejects(maintenance.saveGameSchedule(roomId, api, original, { enabled: true }, () => current), /Room changed/)
})

test('mod status only claims a current version after a complete check, and labels unavailable player counts separately', () => {
  const idle = { status: 'idle', lastCheckedAt: '2026-02-03T06:00:00Z', availableModIds: [] }
  assert.equal(maintenance.modProgress(overview.state), '')
  for (const checkSummary of [null, undefined, {}, { complete: false }, { complete: true, unknown: 1 }]) {
    assert.equal(maintenance.modProgress({ ...idle, checkSummary }), 'results.unconfirmed')
    assert.equal(maintenance.modProgress({ ...idle, checkSummary, status: 'available' }), 'results.unconfirmed')
  }
  assert.equal(maintenance.modProgress({ ...idle, checkSummary: { complete: true } }), 'results.up_to_date')
  for (const errorCode of ['PLAYER_PRESENCE_STALE', 'PLAYER_PRESENCE_RECHECK_FAILED', 'PLAYER_PRESENCE_CHECK_FAILED']) {
    assert.equal(maintenance.modProgress({ status: 'blocked', errorCode, errorMessage: 'discard this' }), 'results.presence_unknown')
  }
  assert.equal(maintenance.modProgress({ status: 'waiting_for_players', presenceFresh: false }), 'results.presence_unknown')
  assert.equal(maintenance.modProgress({ status: 'waiting_for_players', presenceFresh: true }), 'results.waiting_for_players')
  assert.equal(maintenance.modProgress({ status: 'scheduled' }), 'results.scheduled')
})

test('mod history is independent of manual checks and future result codes never look successful', () => {
  assert.deepEqual(maintenance.modHistory(overview.state), [])
  const records = maintenance.modHistory({ recentAutomation: [
    { action: 'check_only', result: 'up_to_date' }, { action: 'apply_now', result: 'loaded' },
    { action: 'check', result: 'scheduled' }, { action: 'apply', result: 'future_result' },
    { action: 'apply', result: 'presence_unknown' }, { action: 'check', result: 'available' }
  ] })
  assert.deepEqual(records.map(entry => entry.result), ['scheduled', 'unconfirmed', 'presence_unknown'])
  for (const lang of Object.values(roomMaintenanceMessages)) {
    assert.deepEqual(Object.keys(lang.results).sort(), Object.keys(roomMaintenanceMessages['en-US'].results).sort())
    for (const row of records) assert.ok(lang.results[row.result])
  }
})

test('legacy download-only and notification preferences survive a round trip', () => {
  assert.throws(() => maintenance.checkedModOverview('another', overview))
  assert.throws(() => maintenance.checkedModOverview(roomId, { state: overview.state, policy: {} }))
  const input = support.normalizeModUpdateDraft(overview.policy)
  assert.equal(input.mode, 'prepare')
  assert.equal(support.summarizeModAutoUpdate(overview).state, 'prepare')
  const output = support.buildModUpdatePolicyPayload(input, overview.policy.revision)
  assert.deepEqual(output, {
    expectedRevision: 'initial', autoCheck: true, autoPrepare: true, applyWhenEmpty: false, restartWithPlayers: false,
    gameAnnouncement: false, checkIntervalMinutes: 17, emptyGraceSeconds: 89
  })
})

test('countdown changes reject stale, invalid and cross-room data and retain unlisted countdown values', async () => {
  let current = policy
  const writes = []
  const api = { policy: async () => current, savePolicy: async (room, input) => { writes.push([room, input]); return input } }
  const save = input => maintenance.saveNoticePolicy(api, roomId, policy, input, 'conflict')
  const disabled = { ...policy, enabled: false }
  for (const value of [9, 601, 100.1, '60', null, NaN]) await assert.rejects(save({ ...disabled, countdownSeconds: value }))
  current = { ...policy, roomId: 'other' }
  await assert.rejects(save(disabled))
  current = { ...policy, countdownSeconds: 35 }
  await assert.rejects(save(disabled), /conflict/)
  assert.equal(writes.length, 0)
  current = policy
  await assert.rejects(maintenance.saveNoticePolicy(api, roomId, policy, disabled, 'conflict', () => false))
  assert.equal(writes.length, 0)
  await save(disabled)
  assert.deepEqual(writes, [[roomId, { enabled: false, countdownSeconds: 75 }]])
})

const source = parse(readFileSync(new URL('../src/components/RoomMaintenancePanel.vue', import.meta.url), 'utf8')).descriptor.scriptSetup.content
const script = babelParse(source, { sourceType: 'module' }).program.body
  .filter(node => node.type !== 'ImportDeclaration')
  .map(node => source.slice(node.start, node.end)).join('\n')
const flush = () => new Promise(resolve => setImmediate(resolve))

function panelFixture() {
  const props = reactive({ roomId })
  const requests = []
  const notices = []
  let unmount, stop, failRuns = false
  const pending = name => (id, ...args) => new Promise((resolve, reject) => requests.push({ id, name, args, resolve, reject }))
  const setup = runInNewContext(script + '; ({ game, mods, notice, runs, loading, editing, draft, edit, save, error, setFrequency })', {
    ...support, ...maintenance, defineProps: () => props, defineEmits: () => () => {}, defineExpose: () => {}, computed, ref,
    watch: (...args) => { stop = watch(...args) }, onBeforeUnmount: callback => { unmount = callback },
    toast: { success: message => notices.push(message), warning: message => notices.push(message) },
    useI18n: () => ({ t: key => key, locale: ref('zh-CN') }), roomMaintenanceMessages, systemTimeZone: () => 'UTC',
    automationV2API: {
      tasks: pending('tasks'), groups: pending('groups'), updateTask: pending('updateTask'), async runs(id) {
        requests.push({ name: 'runs', id })
        if (failRuns) throw { status: 404 }
        return { items: [{ ...gameRun, roomId: id }] }
      }
    },
    modUpdatesV2API: { overview: pending('mods'), updatePolicy: pending('saveMods') },
    gameNotificationsV2API: { policy: pending('notice'), savePolicy: pending('saveNotice') }
  })
  function complete(id, { unsupported = [] } = {}) {
    failRuns = unsupported.includes('runs')
    const values = {
      tasks: { items: [{ ...task, roomId: id }] }, groups: { items: [{ ...group, roomId: id }] },
      notice: { ...policy, roomId: id },
      mods: { policy: { ...overview.policy, roomId: id }, state: { ...overview.state, roomId: id } }
    }
    for (const request of requests.filter(request => request.id === id && request.name !== 'runs')) {
      if (unsupported.includes(request.name)) request.reject({ status: 404 })
      else request.resolve(values[request.name])
    }
    return flush()
  }
  return { props, setup, requests, complete, notices, dispose: () => { stop(); unmount() } }
}

test('the panel shows the actual room schedule after a concurrent write or an unavailable readback', async () => {
  const saved = { ...task, enabled: false, revision: 'saved' }
  for (const mode of ['verified', 'added', 'unavailable']) {
    const page = panelFixture()
    await page.complete(roomId)
    const { setup, requests, notices } = page
    setup.edit('game')
    setup.draft.value.enabled = false
    const saving = setup.save()
    await page.complete(roomId)
    const write = requests.at(-1)
    assert.equal(write.name, 'updateTask')
    assert.equal(write.args[0], task.id)
    assert.equal(write.args[1].expectedRevision, task.revision)
    write.resolve(saved)
    await flush()
    const [read, groupRead] = requests.slice(-2)
    assert.deepEqual([read.name, groupRead.name], ['tasks', 'groups'])
    groupRead.resolve({ items: [group] })
    if (mode === 'unavailable') read.reject({ status: 503 })
    else read.resolve({ items: mode === 'added' ? [saved, { ...task, id: 'secondary' }] : [saved] })
    await saving
    assert.equal(setup.editing.value, '')
    assert.equal(setup.game.value?.enabled, mode === 'unavailable' ? undefined : mode === 'added')
    if (mode === 'added') assert.equal(setup.game.value.issue, 'multiple')
    if (mode === 'unavailable') assert.equal(setup.runs.value, undefined)
    assert.deepEqual(notices, [mode === 'verified' ? 'saved'
      : 'gameReleases.autoUpdate.' + (mode === 'added' ? 'planChangedAfterSave' : 'planUnverified')])
    assert.equal(requests.filter(request => request.name === 'updateTask').length, 1)
    page.dispose()
  }
})

test('disabled or hidden settings keep the saved values even when a draft was cleared', async () => {
  const page = panelFixture()
  await page.complete(roomId)
  const { setup, requests } = page
  setup.edit('notice')
  setup.draft.value.countdownSeconds = ''
  await setup.save()
  assert.equal(setup.error.value, 'invalidNotice')
  setup.draft.value.enabled = false
  const pending = setup.save()
  requests.at(-1).resolve(policy)
  await flush()
  const saveNotice = requests.at(-1)
  assert.equal(saveNotice.name, 'saveNotice')
  assert.deepEqual(saveNotice.args[0], { enabled: false, countdownSeconds: 75 })
  saveNotice.resolve(saveNotice.args[0])
  await pending
  setup.edit('mods')
  Object.assign(setup.draft.value, { mode: 'auto', checkIntervalMinutes: '', emptyGraceSeconds: '', gameAnnouncement: true })
  await setup.save()
  assert.equal(setup.error.value, 'invalid')
  setup.draft.value.mode = 'manual'
  const pause = setup.save()
  const saveMods = requests.at(-1)
  assert.equal(saveMods.name, 'saveMods')
  assert.deepEqual(saveMods.args[0], {
    autoCheck: false, autoPrepare: false, applyWhenEmpty: false, restartWithPlayers: false,
    gameAnnouncement: false, checkIntervalMinutes: 17, emptyGraceSeconds: 89, expectedRevision: 'initial'
  })
  saveMods.resolve({ policy: { roomId, ...saveMods.args[0] }, state: overview.state })
  await pause
  setup.edit('game')
  setup.draft.value.timezone = ''
  setup.setFrequency('hourly')
  assert.equal(setup.draft.value.timezone, 'UTC')
  page.dispose()
})

test('panel reads only the selected room and continues to display working cards on a partial failure', async () => {
  const page = panelFixture()
  await page.complete(roomId, { unsupported: ['notice', 'runs'] })
  assert.equal(page.requests.length, 5)
  assert.ok(page.requests.every(request => request.id === roomId))
  assert.equal(page.setup.loading.value, false)
  assert.equal(page.setup.game.value.enabled, true)
  assert.equal(page.setup.mods.value.policy.roomId, roomId)
  assert.equal(page.setup.notice.value, undefined)
  assert.equal(page.setup.runs.value, undefined)
  page.dispose()
})

test('unverified schedules cannot expose history even when the room ID matches', async () => {
  const page = panelFixture()
  await page.complete(roomId, { unsupported: ['groups'] })
  assert.equal(page.setup.game.value, undefined)
  assert.equal(page.setup.runs.value, undefined)
  assert.ok(!page.requests.some(request => request.name === 'runs'))
  assert.equal(page.setup.mods.value.policy.roomId, roomId)
  page.dispose()
})

test('panel discards old reads and save responses after room switches', async () => {
  const page = panelFixture()
  page.props.roomId = 'second-room'
  await flush()
  await page.complete('second-room')
  await page.complete(roomId)
  assert.equal(page.setup.game.value.task.roomId, 'second-room')
  assert.equal(page.setup.mods.value.policy.roomId, 'second-room')
  page.setup.edit('mods')
  const saving = page.setup.save()
  assert.equal(page.requests.at(-1).name, 'saveMods')
  assert.equal(page.requests.at(-1).id, 'second-room')
  const pending = page.requests.at(-1)
  page.props.roomId = 'third-room'
  await flush()
  await page.complete('third-room')
  pending.resolve({ policy: { ...overview.policy, roomId: 'second-room' }, state: { ...overview.state, roomId: 'second-room' } })
  await saving
  assert.equal(page.setup.mods.value.policy.roomId, 'third-room')
  assert.equal(page.notices.length, 0)
  page.dispose()
})
