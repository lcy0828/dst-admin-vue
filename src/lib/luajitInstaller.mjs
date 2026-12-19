import { compareVersions } from './softwareUpdate.mjs'

export function luaJITInstallationKey(item) {
  return JSON.stringify([item?.targetId || '', item?.installationId || ''])
}

export function luaJITReleaseChannel(release) {
  return ['compatibility', 'preview', 'upstream'].includes(release?.channel) ? release.channel : 'imported'
}

export function luaJITCanPreselect(release, performance) {
  if (!release?.id || !release.version || release.channel === 'preview') return false
  // The runtime reports only the installed version. Never infer the installed
  // channel when upstream and preview builds share a version number.
  if (performance?.packageVersion) return [0, 1].includes(compareVersions(release.version, performance.packageVersion))
  return performance?.status === 'not_installed' && !performance.canEnable
}

export function luaJITDefaultRelease(releases, performance) {
  return releases.find(item => item.channel === 'compatibility' && luaJITCanPreselect(item, performance)) || null
}

export function luaJITJobTerminal(job) {
  return ['succeeded', 'failed', 'partial', 'cancelled', 'canceled', 'partial_failed'].includes(job?.status)
}

export function luaJITJobError(job, fallback = 'LuaJIT operation did not complete') {
  const target = (job?.targets || []).find(item => item.error)
  return job?.error?.message || target?.error?.message || (['failed', 'partial', 'partial_failed', 'cancelled', 'canceled'].includes(job?.status) ? job?.message || fallback : '')
}
