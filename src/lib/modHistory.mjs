// Stored entries are room-wide. An empty target selection must never mean all worlds.
export function defaultModMapping(entry, worlds) {
  const sources = entry.worlds || []
  const pairs = []
  for (const world of worlds) {
    const matches = sources.filter(source => entry.kind !== 'preset'
      ? source.worldId === world.id
      : source.directoryName && source.directoryName === world.directoryName)
    if (matches.length === 1) pairs.push([world.id, matches[0].worldId])
  }
  return Object.fromEntries(pairs)
}

// A truncated preview or changed selection must be reviewed again before any write.
export function modRestoreRequest(worldMapping, preview, { kind, includeFiles = false } = {}) {
  if (includeFiles && !canRestoreModFiles(kind, preview)) return null
  const targets = Object.keys(worldMapping)
  if (!targets.length || !preview?.topologyRevision || !Array.isArray(preview.worlds) || preview.worlds.length !== targets.length) return null
  const targetWorlds = new Map(preview.worlds.map(world => [world.worldId, world]))
  const revisions = []
  for (const id of targets) {
    const world = targetWorlds.get(id)
    const revision = preview.revisions?.[id]
    if (!worldMapping[id] || world?.sourceWorldId !== worldMapping[id] ||
        typeof world.changed !== 'boolean' || typeof revision !== 'string' || !revision) return null
    revisions.push([id, revision])
  }
  return {
    worldMapping: { ...worldMapping },
    expectedRevisions: Object.fromEntries(revisions),
    expectedTopologyRevision: preview.topologyRevision,
    ...(includeFiles ? { filePlanRevision: preview.filePlanRevision } : {})
  }
}

export function modChangeLabelKey(change) {
  if (change.operation === 'enabled_changed') return change.enabled ? 'mods.history.enable' : 'mods.history.disable'
  if (change.operation === 'added' && change.enabled === false) return 'mods.history.addDisabled'
  if (['added', 'removed', 'options_changed'].includes(change.operation)) {
    return 'mods.installed.configFile.preview.actionLabels.' + change.operation
  }
  return 'mods.history.changed'
}

export function canRestoreModFiles(kind, preview) {
  const files = preview?.files
  return kind === 'verified' && !!preview?.filePlanRevision && Array.isArray(files) &&
    files.every(file => file.state === 'current' || file.state === 'available') &&
    files.some(file => file.state === 'available')
}

export function modFileImpact(files) {
  const rooms = new Set()
  for (const file of files || []) {
    if (file.state !== 'available') continue
    for (const id of file.affectedRoomIds || []) if (id) rooms.add(id)
  }
  return rooms.size
}

export function modRestoreConfirmed(preview, includeFiles, result) {
  const configurations = preview.worlds.filter(world => world.changed).length
  const files = includeFiles ? preview.files.filter(file => file.state === 'available').length : 0
  return configurations + files > 0 && (result?.publishedTargets ?? 0) === configurations &&
    (result?.restoredFiles ?? 0) === files
}
