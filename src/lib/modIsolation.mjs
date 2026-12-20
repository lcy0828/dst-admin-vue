import { usableBackupSet, validBackupJob } from './backupVault.mjs'

// The room catalog normally only includes worldCount. Reuse the overview that
// the diagnostics page has already loaded, never the previous room's snapshot.
export function diagnosticWorlds(room, overview) {
  if (!room?.id) return []
  if (overview?.roomId === room.id && overview.shards?.length) {
    return overview.shards.map(shard => ({ id: shard.worldId, name: shard.worldName || shard.worldId }))
  }
  return Array.isArray(room.worlds) ? room.worlds : []
}

export function testBackups(items, source) {
  return (items || []).filter(item => item.id && item.roomId === source.roomId &&
    usableBackupSet({ ...item, source: 'set' }) &&
    item.parts.some(part => part.worldId === source.worldId && part.status === 'verified'))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
}

// A dependency can itself depend on a second mod. Keep every connected
// component together so known requirements are never split between tests.
export function isolationGroups(mods, findings = []) {
  const byId = new Map(mods.map(mod => [mod.id, mod]))
  const linked = new Map(mods.map(mod => [mod.id, new Set()]))
  for (const mod of mods) {
    for (const id of mod.dependencies || []) {
      if (!byId.has(id)) continue
      linked.get(mod.id).add(id)
      linked.get(id).add(mod.id)
    }
  }
  const leads = new Set(findings.flatMap(finding => finding.modIds || []))
  const sorted = [...byId.keys()].sort((a, b) => Number(leads.has(b)) - Number(leads.has(a)))
  const visited = new Set()
  const groups = []
  for (const id of sorted) {
    if (visited.has(id)) continue
    const group = [id]
    visited.add(id)
    for (const member of group) {
      for (const next of linked.get(member)) {
        if (visited.has(next)) continue
        group.push(next)
        visited.add(next)
      }
    }
    groups.push(group)
  }
  return groups
}

export function startIsolation(groups) {
  return { phase: 'baseline', candidates: groups, enabled: groups.flat(), rounds: [] }
}

// Establish reproducibility first. If neither half reproduces the original
// symptom, stop at the last reproducible combination instead of assigning blame.
export function recordIsolation(state, reproduced) {
  if (state.outcome || typeof reproduced !== 'boolean') return state
  const rounds = [...state.rounds, { enabled: state.enabled, reproduced }]
  const next = { ...state, rounds }
  const finish = outcome => ({ ...next, outcome })
  if (state.phase === 'baseline') {
    return reproduced ? { ...next, phase: 'control', enabled: [] } : finish('notRepeated')
  }
  if (state.phase === 'control' && reproduced) return finish('alsoWithout')
  const split = Math.ceil(state.candidates.length / 2)
  if (state.phase === 'first' && !reproduced) {
    return { ...next, phase: 'second', enabled: state.candidates.slice(split).flat() }
  }
  if (state.phase === 'second' && !reproduced) return finish('combination')
  if (state.phase === 'first') next.candidates = state.candidates.slice(0, split)
  if (state.phase === 'second') next.candidates = state.candidates.slice(split)
  if (next.candidates.length <= 1) return finish('narrowed')
  return { ...next, phase: 'first', enabled: next.candidates.slice(0, Math.ceil(next.candidates.length / 2)).flat() }
}

export function newTestPlan(session, name) {
  const candidate = session?.manifest?.candidates?.[0]
  if (!name || session?.newRoomOnly !== true || session.status !== 'ready' || !candidate?.id ||
    session.manifest.candidates.length !== 1 || candidate.compatibility === 'blocked') return null
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(session.id)) return null
  const suffix = session.id.replaceAll('-', '')
  return {
    mode: 'new', candidateId: candidate.id, directoryName: 'ModTest_' + suffix,
    roomName: name + ' ' + suffix.slice(0, 8), allowPartial: false,
    tokenPolicy: 'none', allowMissingToken: true, networkPolicy: 'isolated', modPolicy: 'preserve'
  }
}

export function findTestRoom(items, source, plan) {
  if (!source?.roomId || !source.worldId || plan?.networkPolicy !== 'isolated' || plan.mode !== 'new' ||
      !/^ModTest_[0-9a-f]{32}$/.test(plan.directoryName)) return null
  const matches = (items || []).filter(room => room.directoryName === plan.directoryName)
  const room = matches[0]
  if (matches.length !== 1 || !room?.id || room.id === source.roomId || room.name !== plan.roomName ||
      room.targetIds?.length !== 1 || room.targetIds[0] !== 'local') return null
  return { roomId: room.id, worldId: source.worldId, name: room.name, directoryName: room.directoryName }
}

// Only poll the currently requested job. Losing its receipt must never lead to
// a second import, write or start request.
export async function waitTestJob(job, { kind, target, read, active, wait = () => new Promise(resolve => setTimeout(resolve, 1200)) }) {
  const id = job?.id
  for (let attempts = 0; attempts < 1500 && active(); attempts++) {
    if (!validBackupJob(job, kind) || job.id !== id) break
    if (kind.startsWith('save-import.')) {
      if (job.targets?.length !== 1 || job.targets[0].targetId !== target) break
    } else if (job.roomId !== target) break
    if (['succeeded', 'canceled', 'failed'].includes(job.status)) return job
    await wait()
    if (!active()) break
    job = await read(id)
  }
  return null
}

// The copy is restored on the panel host even for a distributed source.
// Refuse a moved, partial, stale or reconfigured copy instead of guessing.
export function testRoomStatus(source, copy, overview, config) {
  const values = config?.values
  if (!source?.roomId || !copy?.roomId || source.roomId === copy.roomId || source.worldId !== copy.worldId ||
    overview?.roomId !== copy.roomId || !config?.revision || config.sync?.stale || config.sync?.readOnly ||
    !copy.name || values?.clusterName !== copy.name || values.offline !== true || values.lanOnly !== true ||
    values.masterIp !== '127.0.0.1' || values.bindIp !== '127.0.0.1' ||
    !overview.shards?.some(shard => shard.worldId === copy.worldId) ||
    new Set(overview.shards.map(shard => shard.worldId)).size !== overview.shards.length ||
    !overview.shards.every(shard => shard.worldId && shard.placement?.appliedTargetId === 'local' && shard.placement.state === 'aligned' &&
      shard.runtime && !shard.runtimeProblem && ['running', 'stopped', 'starting', 'failed'].includes(shard.runtime.state))) return null
  return {
    revision: config.revision,
    worldIds: overview.shards.map(shard => shard.worldId),
    stopped: overview.shards.every(shard => shard.runtime.state === 'stopped' && shard.runtime.sessionExists === false),
    running: overview.shards.some(shard => shard.runtime.sessionExists || ['running', 'starting'].includes(shard.runtime.state))
  }
}

export function testChanges(initial, current, desired) {
  const before = new Set(current)
  const after = new Set(desired)
  return Object.fromEntries(initial.filter(id => before.has(id) !== after.has(id)).map(id => [id, after.has(id)]))
}

export function matchesTestPreview(preview, file, changes) {
  if (!preview?.normalizedContent || !preview.nextRevision || preview.revision !== file.revision ||
      preview.topologyRevision !== file.topologyRevision || !Array.isArray(preview.changes)) return false
  const ids = new Set(Object.keys(changes))
  return preview.changes.length > 0 && preview.changes.every(item => item.operation === 'enabled_changed' &&
    ids.delete(item.modId) && item.enabled === changes[item.modId]) && ids.size === 0
}
