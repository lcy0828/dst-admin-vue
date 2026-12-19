import { backupArtifactState } from './backupResults.mjs'
import { buildRuntimeInstallationOptions } from './runtimeModInventory.mjs'

const destinationFields = {
  local: ['directory'],
  webdav: ['endpoint', 'prefix', 'username'],
  s3: ['endpoint', 'region', 'bucket', 'prefix', 'username'],
  oss: ['region', 'bucket', 'prefix', 'username'],
  cos: ['region', 'bucket', 'prefix', 'username'],
  agent: ['targetId', 'installationId']
}
export const vaultKinds = Object.keys(destinationFields)

export function validBackupJob(job, kind, importId) {
  if (typeof job?.id !== 'string' || !job.id.trim() || job.kind !== kind ||
      !['queued', 'running', 'succeeded', 'failed', 'canceled'].includes(job.status)) return false
  return !importId || !job.targets?.length || (Array.isArray(job.targets) && job.targets.some(target => target?.targetId === importId))
}

export function missingVaultRoute(cause) {
  return cause?.status === 405 || (cause?.status === 404 &&
    ['', 'NOT_FOUND', 'ROUTE_NOT_FOUND', 'ENDPOINT_NOT_FOUND', 'INVALID_RESPONSE', 'UNKNOWN_ERROR'].includes(cause.code || ''))
}

export function validVaultSettings(value) {
  return typeof value?.revision === 'string' && value.revision.length > 0 &&
    (value.configured === true ? vaultKinds.includes(value.kind) : value.configured === false && !value.kind)
}

export function vaultSettings(source = {}) {
  const kind = vaultKinds.includes(source.kind) ? source.kind : 'local'
  const fields = destinationFields[kind].map(field => [field, String(source[field] ?? '').trim()])
  return { kind, automatic: source.automatic === true, ...Object.fromEntries(fields) }
}

export function keepVaultSecret(form, previous) {
  return Boolean(previous?.hasSecret) && form.kind === previous.kind &&
    destinationFields[form.kind]?.every(field => String(form[field] ?? '').trim() === (previous[field] ?? ''))
}

export function validVaultPassword(value) {
  const bytes = new TextEncoder().encode(value).length
  return bytes >= 12 && bytes <= 128 && value.trim() === value && !/[\r\n]/.test(value) && !value.includes('\0')
}

export function vaultPayload(form, previous) {
  const settings = vaultSettings(form)
  const username = destinationFields[settings.kind].includes('username')
  if (!vaultKinds.includes(form.kind)) return { error: 'destination' }
  if (destinationFields[settings.kind].some(field => field !== 'prefix' && !settings[field])) return { error: 'required' }
  if (settings.directory && !settings.directory.startsWith('/')) return { error: 'directory' }
  if (settings.endpoint) {
    try {
      const url = new URL(settings.endpoint)
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash ||
          (settings.kind === 's3' && url.pathname !== '/')) return { error: 'endpoint' }
    } catch { return { error: 'endpoint' } }
  }
  if (username && !form.secret && !keepVaultSecret(settings, previous)) return { error: 'secret' }
  if ((form.password || !previous?.hasPassword) && !validVaultPassword(form.password || '')) return { error: 'password' }
  if (form.password && form.password !== form.repeatPassword) return { error: 'repeatPassword' }
  return { body: {
    revision: previous?.revision || '0',
    ...settings,
    ...(username && form.secret ? { secret: form.secret } : {}),
    ...(form.password ? { password: form.password } : {})
  } }
}

export function vaultAgentOptions(response) {
  const items = (response?.items || []).filter(item => item.kind === 'agent' && item.configured &&
    item.capabilities?.includes('runtime.backup-vault.v1') && item.installations?.length)
  return buildRuntimeInstallationOptions({ items })
}

export function vaultImportPayload(fileName, password = '') {
  const name = String(fileName || '').trim()
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.age$/.test(name) || name === '00000000-0000-0000-0000-000000000000.age') return { error: 'fileName' }
  if (password && !validVaultPassword(password)) return { error: 'password' }
  return { body: { fileName: name, ...(password ? { password } : {}) } }
}

export function usableBackupSet(item) {
  return item?.source === 'set' && item.status === 'verified' && Boolean(item.verifiedAt && item.parts?.length) &&
    item.restorable === true && backupArtifactState(item) === 'available'
}

export function vaultActionError(cause, t, locale) {
  if (cause.status === 0) return t('backupVault.unknownResult')
  if (cause.status === 403) return t('backupVault.forbidden')
  if (cause.code === 'BACKUP_VAULT_BUSY') return t('backupVault.busy')
  if (cause.code === 'JOB_CREATE_FAILED' && cause.details?.importId) return t('backupVault.resume')
  if (cause.code === 'BACKUP_VAULT_FAILED') {
    // Only this code carries a server allowlisted explanation, never upstream errors.
    if (locale === 'zh-CN' && cause.rawMessage) return cause.rawMessage
    return t('backupVault.failed')
  }
  return cause.message || t('common.errors.unknown')
}

export function backupCoverageState(value) {
  if (!value) return 'unknown'
  if (value.lastError) return 'failed'
  if (!value.localVerifiedAt && !value.copyVerifiedAt) return 'empty'
  if (!value.copyVerifiedAt) return value.configured ? 'noCopy' : 'local'
  if (value.localVerifiedAt && typeof value.latestLocalCopied === 'boolean') return value.latestLocalCopied ? 'current' : 'behind'
  return Date.parse(value.localVerifiedAt) > Date.parse(value.copyVerifiedAt) ? 'behind' : 'copied'
}

export function unusedImportDirectory(source, rooms) {
  const base = /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(source) ? source : 'ImportedCluster'
  const existing = new Set(rooms.map(room => room.directoryName))
  if (!existing.has(base)) return base
  for (let i = 1; ; i++) {
    const suffix = i === 1 ? '_copy' : '_copy' + i
    const name = base.slice(0, 64 - suffix.length) + suffix
    if (!existing.has(name)) return name
  }
}
