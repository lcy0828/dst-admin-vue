import { buildDirectConnectCode, formatConnectionEndpoint } from './serverConnection.mjs'

export const shareLimits = { announcement: 500, rules: 1500, maintenance: 500 }
export const shareLifetimes = [1, 24, 168, 720]

export function inviteToken(hash) {
  return typeof hash === 'string' && /^#[A-Za-z0-9_-]{43}$/.test(hash) ? hash.slice(1) : ''
}

export function inviteURL(origin, token) {
  if (typeof token !== 'string' || !inviteToken('#' + token)) return ''
  try {
    const base = new URL(origin)
    if (!['http:', 'https:'].includes(base.protocol)) return ''
    return base.origin + '/share#' + token
  } catch {
    return ''
  }
}

export function isLocalPanel(hostname) {
  const name = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  return /^(localhost$|0\.|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$|f[cd][\da-f]{2}:|fe[89ab][\da-f]:)/.test(name)
    || name.endsWith('.local') || (!name.includes('.') && !name.includes(':'))
}

// Never copy admin-supplied command text, credentials or arbitrary URL syntax
// into the game console. The guest view rebuilds its own two-argument command.
function directHost(value) {
  if (typeof value !== 'string') return ''
  const name = value.trim()
  if (name.includes(':')) {
    const raw = name.startsWith('[') && name.endsWith(']') ? name.slice(1, -1) : name
    if (!/^[a-fA-F0-9:.]+$/.test(raw)) return ''
    try {
      const host = new URL('http://[' + raw + ']/').hostname.slice(1, -1)
      if (host === '::' || host === '::1' || /^(?:fe[89ab]|ff)/.test(host)) return ''
      const mapped = host.match(/^::ffff:([a-f0-9]+):([a-f0-9]+)$/)
      if (!mapped) return host
      const high = parseInt(mapped[1], 16)
      const low = parseInt(mapped[2], 16)
      return directHost([high >> 8, high & 255, low >> 8, low & 255].join('.'))
    } catch {
      return ''
    }
  }
  if (!name || name.length > 253) return ''
  const labels = name.split('.')
  if (/^[0-9.]+$/.test(name)) {
    if (labels.length !== 4 || !labels.every(part => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)) return ''
    if (['0', '127'].includes(labels[0]) || name.startsWith('169.254.') || Number(labels[0]) >= 224) return ''
    return name
  }
  const last = labels.at(-1)
  if (labels.length < 2 || last.toLowerCase() === 'localhost' || !/^[A-Za-z]/.test(last)) return ''
  if (!labels.every(label => /^[A-Za-z\d](?:[A-Za-z\d-]{0,61}[A-Za-z\d])?$/.test(label))) return ''
  return name
}

export function directEndpoint(host, port) {
  const address = directHost(host)
  const numericPort = typeof port === 'string' && /^\d{1,5}$/.test(port) ? Number(port) : port
  if (!address || !Number.isInteger(numericPort) || numericPort < 1 || numericPort > 65535) return null
  return { host: address, port: numericPort }
}

export function shareDraft(record) {
  return {
    announcement: record.announcement || '', rules: record.rules || '', maintenance: record.maintenance || '',
    direct: Boolean(record.active && (record.host || record.port)), host: record.host || '', port: record.port || ''
  }
}

export function shareInput(record, draft, hours, rotate = false) {
  if (record?.readOnly || typeof record?.revision !== 'string' || !record.revision || typeof record.active !== 'boolean') return null
  const body = { revision: record.revision, rotate }
  for (const [key, limit] of Object.entries(shareLimits)) {
    if (typeof draft[key] !== 'string' || Array.from(draft[key]).length > limit ||
        Array.from(draft[key]).some(char => /\p{Cc}/u.test(char) && !'\n\r\t'.includes(char))) return null
    body[key] = draft[key].trim()
  }
  if (!record.active || rotate || hours) {
    if (!shareLifetimes.includes(Number(hours))) return null
    body.validHours = Number(hours)
  }
  if (draft.direct) {
    const endpoint = directEndpoint(draft.host, draft.port)
    if (!endpoint) return null
    Object.assign(body, endpoint)
  }
  return body
}

const knownStatus = new Set(['running', 'partial', 'starting', 'stopped'])
const knownSeasons = new Set(['autumn', 'winter', 'spring', 'summer'])
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null
const text = value => typeof value === 'string' ? value.trim() : ''

// Project the guest response to a fixed list of public fields. Missing
// telemetry must stay unknown even when the room has room for more players.
export function publicRoom(value) {
  if (typeof value?.name !== 'string' || !Number.isFinite(Date.parse(value.expiresAt))) return null
  const endpoint = directEndpoint(value.host, value.port)
  return {
    name: text(value.name), announcement: text(value.announcement), rules: text(value.rules), maintenance: text(value.maintenance),
    passwordProtected: typeof value.passwordProtected === 'boolean' ? value.passwordProtected : null, expiresAt: value.expiresAt,
    status: knownStatus.has(value.status) ? value.status : 'unknown',
    online: count(value.online), maxPlayers: count(value.maxPlayers) || null, day: count(value.day) || null,
    season: knownSeasons.has(value.season) ? value.season : '',
    observedAt: Number.isFinite(Date.parse(value.observedAt)) ? value.observedAt : '',
    endpoint: endpoint ? formatConnectionEndpoint(endpoint.host, endpoint.port) : '',
    code: endpoint ? buildDirectConnectCode(endpoint.host, endpoint.port) : ''
  }
}

export function shareTime(value, locale) {
  if (!Number.isFinite(Date.parse(value))) return ''
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short'
  }).format(new Date(value))
}

// Browsers reject a single timeout longer than about 24.8 days. Keep only
// one local timeout and never poll an inactive invite.
export function expireInvite(expiresAt, onExpire) {
  let timer
  const expire = () => {
    const delay = Date.parse(expiresAt) - Date.now()
    if (delay > 0) timer = setTimeout(expire, Math.min(delay, 2_147_483_647))
    else onExpire()
  }
  expire()
  return () => clearTimeout(timer)
}
