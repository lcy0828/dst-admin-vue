export function playerSelfAvailable(capabilities) {
  return capabilities?.features?.playerSelfService === true && !capabilities.deployment?.memberEnabled
}

export { roomChoices } from './roomChoices.mjs'

// A broken or ambiguous deep link must never select another room for a write.
export function selectSelfRoom(rooms, requested, remembered) {
  if (requested !== undefined) return rooms.find(room => room.id === requested) || null
  return rooms.find(room => room.id === remembered) || rooms[0] || null
}

export function isSelfDashboard(value) {
  const cfg = value?.settings
  const validRow = row => typeof row?.id === 'string' && row.id && typeof row.playerId === 'string' && row.playerId
  return typeof cfg?.enabled === 'boolean' && typeof cfg?.selfOnly === 'boolean' &&
    Number.isSafeInteger(cfg.revision) && cfg.revision >= 0 &&
    Array.isArray(value.bindings) && value.bindings.every(validRow) &&
    Array.isArray(value.applications) && value.applications.every(row => validRow(row) && typeof row.status === 'string' && typeof row.verified === 'boolean')
}

const panelFlags = ['apiEnabled', 'fullKeyAvailable', 'activityEnabled']
const groupFlags = ['queriesEnabled', 'broadcastEnabled', 'maintenanceEnabled', 'chatEnabled']
const deliveryStates = ['none', 'sent', 'not_sent', 'unknown', 'sending', 'expired']

function checkFlags(keys, values) {
  return keys.map(key => {
    const states = key === 'fullKeyAvailable' ? ['available', 'missing'] : ['on', 'off']
    return { key, state: values[key] ? states[0] : states[1] }
  })
}

// The controller checks the report age and key validity on every dashboard read.
// A key on file is not evidence that a bot is connected or can deliver messages.
export function playerSelfChecks(dashboard) {
  const checks = dashboard?.checks
  if (!panelFlags.every(key => typeof checks?.[key] === 'boolean')) return null
  const { apiEnabled, fullKeyAvailable, latest } = checks
  const result = { panel: checkFlags(panelFlags, checks), report: null, step: 'request', variant: 'outline' }
  if (!apiEnabled || !fullKeyAvailable) {
    result.step = apiEnabled ? 'key' : 'access'
    result.variant = 'warning'
    return result
  }
  if (groupFlags.every(key => typeof latest?.[key] === 'boolean') &&
      typeof latest.receivedAt === 'string' && Number.isFinite(Date.parse(latest.receivedAt)) &&
      typeof latest.pluginVersion === 'string' && /^v?\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(latest.pluginVersion)) {
    result.report = {
      receivedAt: latest.receivedAt,
      version: latest.pluginVersion,
      group: checkFlags(groupFlags, latest),
      deliveries: ['lastDelivery', 'privateDelivery'].map(key => ({
        key, state: deliveryStates.includes(latest[key]) ? latest[key] : 'unknown'
      }))
    }
  }
  if (!dashboard.settings.enabled) result.step = 'disabled'
  else if (result.report) {
    if (!latest.queriesEnabled) result.step = 'queries'
    else if (latest.privateDelivery === 'not_sent') result.step = 'private'
    else if (latest.lastDelivery === 'not_sent') result.step = 'broadcast'
    else result.step = 'received'
    result.variant = result.step === 'received' ? 'info' : 'warning'
  }
  return result
}

export function selfRecords(dashboard) {
  const pending = [], history = []
  for (const application of dashboard.applications) {
    if (['approved', 'rejected'].includes(application.status)) history.push(application)
    else pending.push(application)
  }
  history.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
  return { pending, bindings: dashboard.bindings, history }
}

export function matchSelfRecords(records, search) {
  const query = search.trim().toLowerCase()
  return query ? records.filter(row => [row.playerName, row.playerId, row.actorHint].some(value =>
    typeof value === 'string' && value.toLowerCase().includes(query))) : records
}

// Resolving an uncertain review must never repeat the original whitelist write.
// The two resolution actions ask the server to check for presence or absence.
export function reviewActions(status, enabled) {
  if (status === 'pending') return enabled ? ['reject', 'approve'] : ['reject']
  if (status === 'uncertain') return ['checkAbsent', 'checkPresent']
  return []
}

export function reviewSucceeded(row, action, response) {
  if (action === 'revoke') return response?.deleted === true
  const expected = ['approve', 'checkPresent'].includes(action) ? 'approved' : 'rejected'
  return response?.id === row.id && response.playerId === row.playerId && response.status === expected
}
