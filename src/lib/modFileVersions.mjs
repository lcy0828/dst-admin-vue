export const MOD_ZIP_LIMIT = 64 * 1024 * 1024

export function modArchiveError(file) {
  if (!file || !/\.zip$/i.test(file.name) || !file.size) return 'mods.files.invalidZip'
  if (file.size > MOD_ZIP_LIMIT) return 'mods.files.tooLarge'
  return ''
}

export function validLocalModName(name) {
  return typeof name === 'string' && name.length > 0 && name === name.trim() &&
    !['dedicated_server_mods_setup.lua', 'modsettings.lua'].includes(name.toLowerCase()) &&
    !/^(\.|workshop-)|[/:\\\p{Cc}]/iu.test(name) && new TextEncoder().encode(name).length <= 255
}

export function modVersionTarget(installation, modId) {
  if (typeof modId !== 'string' || !installation?.online || !installation.targetId || !installation.installationId) return null
  if (!/^\d{1,20}$/.test(modId) && !(modId.startsWith('local:') && validLocalModName(modId.slice(6)))) return null
  return { targetId: installation.targetId, installationId: installation.installationId, modId }
}
