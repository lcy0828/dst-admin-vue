// Older servers have no role field and only support the original owner.
export function memberSession(session) {
  return Boolean(session?.authenticated && session.user?.role && session.user.role !== 'owner')
}

export function allowedRooms(items, user) {
  const permitted = new Set(user?.roomIds || [])
  return (items || []).filter(room => permitted.has(room.id))
}

export function roleDefaults(catalog, role) {
  return [...(catalog?.roles?.find(item => item.id === role)?.permissions || [])]
}

// Legacy catalogs have no profile metadata. Once supplied, explicit lists
// decide what each key type can actually use, including player prerequisites.
export function credentialCatalog(catalog, profile) {
  if (!catalog) return null
  const profiled = catalog.permissions.some(item => Object.hasOwn(item, 'profiles'))
  const visible = catalog.permissions.filter(item => !profiled || Array.isArray(item.profiles) && item.profiles.includes(profile))
  if (!visible.some(item => item.id === 'room.view')) return null
  const hasPlayers = visible.some(item => item.id === 'players.view')
  const permissions = visible.filter(item => hasPlayers || !item.id.startsWith('players.'))
  const roles = catalog.roles.map(role => ({ ...role, permissions: intersectGrants(role.permissions, { permissions }) }))
  return { roles, permissions }
}

export function intersectGrants(selected, catalog) {
  const allowed = new Set(catalog?.permissions.map(item => item.id))
  return selected.filter(id => allowed.has(id))
}

export function togglePermission(grants, id, checked) {
  const selected = new Set(grants)
  if (checked) {
    selected.add(id)
    if (id.startsWith('players.')) selected.add('players.view')
  } else if (id !== 'room.view') {
    selected.delete(id)
    if (id === 'players.view') {
      for (const key of selected) if (key.startsWith('players.')) selected.delete(key)
    }
  }
  return [...selected]
}

export function validGrants({ role, permissions, roomIds }) {
  return Boolean(['admin', 'moderator', 'viewer'].includes(role) && roomIds?.length && roomIds.length <= 64 &&
    Array.isArray(permissions) && permissions.includes('room.view') &&
    permissions.every(key => typeof key === 'string' && (!key.startsWith('players.') || permissions.includes('players.view'))))
}

export function memberPayload(form) {
  return {
    username: form.username.trim(),
    ...(form.password ? { password: form.password } : {}),
    ...(form.id ? { revision: form.revision } : {}),
    role: form.role, roomIds: [...form.roomIds], permissions: [...form.permissions], disabled: Boolean(form.disabled)
  }
}

export function recordStatus(entry) {
  if (entry.code === 'SELF_UNCERTAIN') return { id: 'unknown', variant: 'warning' }
  if (entry.status === 401 || entry.status === 403) return { id: 'denied', variant: 'warning' }
  if (entry.jobOutcome === 'partial') return { id: 'partial', variant: 'warning' }
  if (entry.status >= 400 || entry.jobStatus === 'failed') return { id: 'failed', variant: 'destructive' }
  if (entry.jobStatus === 'canceled') return { id: 'canceled', variant: 'secondary' }
  if (entry.jobStatus === 'succeeded') return { id: 'succeeded', variant: 'success' }
  if (['queued', 'running'].includes(entry.jobStatus)) return { id: entry.jobStatus, variant: 'info' }
  if (entry.status === 202 || entry.jobId) return { id: 'submitted', variant: 'secondary' }
  if (entry.status >= 200 && entry.status < 300) return { id: 'received', variant: 'success' }
  return { id: 'unknown', variant: 'warning' }
}
