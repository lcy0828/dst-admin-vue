const identifier = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,255}$/.test(value)

export function checkPlacement({ targetId, installationId }) {
  return identifier(targetId) && identifier(installationId) ? { targetId, installationId } : null
}

// Only navigate to known management pages. Never use a URL or room ID from a check.
export function readinessRoute(roomId, { action, worldId, code, targetId, installationId }) {
  if (!roomId) return null
  const scope = { roomId }
  if (typeof worldId === 'string' && worldId) scope.worldId = worldId
  const placement = checkPlacement({ targetId, installationId })
  const route = (path, query) => ({ path, query: { ...query, roomCheck: '1' } })
  switch (action) {
    case 'room_settings':
    case 'steam_settings': {
      const tab = action === 'steam_settings' ? 'steam' : code === 'shard_link' ? 'shard' : 'network'
      return route('/rooms/settings', { id: roomId, tab })
    }
    case 'token': return route('/rooms/settings', { id: roomId, tab: 'token' })
    case 'world_settings':
      if (code === 'ports' || code === 'shard_link') scope.section = 'server-ini'
      return route('/worlds/settings', scope)
    case 'game_update': return placement ? route('/servers/releases', placement) : null
    case 'mods': return route('/mods', { ...scope, tab: 'room' })
    case 'runtime':
      if (!placement || !scope.worldId) return null
      return { ...route('/dashboard', { ...scope, ...placement }), hash: '#room-operations' }
    case 'mod_diagnostics':
    case 'logs':
      return route('/rooms/diagnostics', { ...scope, diagnostic: action === 'mod_diagnostics' ? 'mods' : action })
    case 'topology': return route('/rooms/topology', { roomId })
    default: return null
  }
}

// A checked world can have moved or disappeared since the report was read.
// A remembered room, another running world or an unconfirmed placement cannot substitute for it.
export function matchesCheckedWorld(rooms, query, targetId) {
  const placement = checkPlacement(query)
  if (!placement || placement.targetId !== targetId) return false
  const room = rooms.find(room => room.id === query.roomId)
  const world = room?.worlds?.find(world => world.id === query.worldId)
  return world?.placement?.appliedTargetId === placement.targetId &&
    world.placement.appliedInstallationId === placement.installationId
}

const severity = ['fail', 'warning', 'unknown', 'pass']
const statusOf = value => severity.includes(value) ? value : 'unknown'
const validTime = value => typeof value === 'string' && Number.isFinite(Date.parse(value))

export function readinessReport(value, roomId) {
  if (!roomId || value?.roomId !== roomId || !validTime(value.checkedAt) ||
      !Array.isArray(value.checks) || !value.checks.length) return null
  const checks = []
  for (const item of value.checks) {
    if (typeof item?.code !== 'string' || !item.code || typeof item.title !== 'string' ||
        typeof item.message !== 'string' || !item.title || !item.message) return null
    checks.push({
      code: item.code,
      reason: typeof item.reason === 'string' ? item.reason : '',
      attemptId: item.code === 'external' && identifier(item.attemptId) ? item.attemptId : '',
      status: statusOf(item.status),
      title: item.title,
      message: item.message,
      advice: typeof item.advice === 'string' ? item.advice : '',
      action: typeof item.action === 'string' ? item.action : '',
      route: readinessRoute(roomId, item),
      world: typeof item.worldName === 'string' ? item.worldName : '',
      target: typeof item.targetId === 'string' ? item.targetId : '',
      port: Number.isInteger(item.port) && item.port > 0 && item.port <= 65535 ? item.port : null,
      observedAt: validTime(item.observedAt) ? item.observedAt : ''
    })
  }
  checks.sort((a, b) => severity.indexOf(a.status) - severity.indexOf(b.status))
  const status = severity[Math.min(severity.indexOf(statusOf(value.status)), severity.indexOf(checks[0].status))]
  return {
    status,
    checkedAt: value.checkedAt,
    multipleTargets: new Set(checks.map(item => item.target).filter(Boolean)).size > 1,
    passed: checks.filter(item => item.status === 'pass'),
    attention: checks.filter(item => item.status !== 'pass')
  }
}

export function readinessInvitation(value, now = Date.now()) {
  if (typeof value?.code !== 'string' || !/^DST-[0-9A-F]{12}$/.test(value.code) || !validTime(value.expiresAt)) return null
  const remaining = Date.parse(value.expiresAt) - now
  if (remaining <= 0) return null
  return { code: value.code, attemptId: identifier(value.attemptId) ? value.attemptId : '', expiresAt: value.expiresAt, remaining: Math.min(remaining, 600_000) }
}

export function pendingFriendCheck(report) {
  if (!report || report.attention.some(item => item.code === 'limit')) return null
  return report.attention.find(item => item.code === 'external' &&
    !['world_limit', 'member_read_only'].includes(item.reason)) || null
}

export function readinessError(error) {
  if (error?.code === 'CHECK_LIMIT') return 'worldLimit'
  if (error?.status === 423) return 'member'
  if (error?.status === 403) return 'forbidden'
  if (error?.status === 429) return 'limited'
  if ([404, 405].includes(error?.status) || error?.code === 'INVALID_RESPONSE') return 'unavailable'
  return 'failed'
}
