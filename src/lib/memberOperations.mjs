export const roomActions = {
  start: 'room.start', stop: 'room.stop', restart: 'room.restart', save: 'room.save', createDistributedBackupSet: 'backup.create'
}

const playerPermissions = {
  getRoomPlayerInventory: 'players.inventory',
  resurrectRoomPlayer: 'players.resurrect',
  giveRoomPlayerItem: 'players.give',
  setRoomPlayerGodMode: 'players.modes',
  setRoomPlayerCreativeMode: 'players.modes',
  kickRoomPlayer: 'players.kick',
  banRoomPlayer: 'players.ban',
  unbanRoomPlayer: 'players.ban'
}

export function playerActions(player, permissions) {
  const live = player.online && player.presenceStatus === 'live' && player.worldId && player.worldConfirmed &&
    !player.presenceConflict && !player.historical && player.localEntity !== false
  const actions = []
  for (const [name, permission] of Object.entries(playerPermissions)) {
    if (!permissions.includes(permission)) continue
    if (permission === 'players.inventory' || permission === 'players.ban' || live) actions.push(name)
  }
  return actions
}

export function roomOperation(roomId, action) {
  if (!Object.hasOwn(roomActions, action)) throw new Error('Invalid action')
  if (action === 'createDistributedBackupSet') return [action, { path: { roomId }, body: { mode: 'hot-consistent' } }]
  return ['runRoomAction', { path: { roomId, action }, body: {} }]
}

export function playerOperation(room, player, action, options = {}) {
  if (!room?.id || player.roomId !== room.id || !player.id || !Object.hasOwn(playerPermissions, action)) throw new Error('Invalid player action')
  const path = { roomId: room.id, playerId: player.id }
  const worldId = player.worldId
  let body
  switch (action) {
    case 'kickRoomPlayer': case 'resurrectRoomPlayer':
      body = { worldId, confirmation: player.id }; break
    case 'banRoomPlayer':
      body = { confirmation: room.name, reason: options.reason.trim(), duration: options.duration }; break
    case 'unbanRoomPlayer':
      body = { confirmation: room.name }; break
    case 'setRoomPlayerGodMode': case 'setRoomPlayerCreativeMode':
      if (typeof options.enabled !== 'boolean') throw new Error('Choose a mode')
      body = { worldId, enabled: options.enabled }; break
    case 'giveRoomPlayerItem':
      body = { item: options.item.trim(), count: Number(options.count) }; break
    default: throw new Error('Invalid action')
  }
  return [action, { path, body }, { timeout: 30000 }]
}

export function hasWorldSample(snapshot) {
  return Date.parse(snapshot?.observedAt) > 0
}

export function receiptState(value) {
  if (value?.runId) {
    if (value.status === 'failed') return 'failedGrant'
    if (value.status === 'succeeded' && value.complete && value.executionOutcome === 'confirmed' &&
        value.granted > 0 && value.granted === value.requested) return 'granted'
    return 'unknown'
  }
  if (value?.outcome === 'partial') return 'partial'
  return value?.id && ['queued', 'running', 'succeeded', 'failed', 'canceled'].includes(value.status) ? value.status : 'unknown'
}
