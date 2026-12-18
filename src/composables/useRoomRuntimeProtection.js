import { onScopeDispose, ref, shallowRef, watch } from 'vue'

export const protectionSwitches = ['autoRecover', 'restoreOnBoot', 'alerts']

function readProtection(view, roomId, requireRevision = false) {
  if (!roomId || view?.roomId !== roomId || protectionSwitches.some(key => typeof view[key] !== 'boolean')) return null
  if (requireRevision || Object.hasOwn(view, 'settingsRevision')) {
    const revision = view.settingsRevision
    if (typeof revision !== 'string' || !revision.trim() || new TextEncoder().encode(revision).length > 64) return null
  }
  // A nil Go slice is encoded as null when there are no worlds or open alerts.
  const worlds = view.worlds === null ? [] : view.worlds
  const alertsActive = view.alertsActive === null ? [] : view.alertsActive
  if (!Array.isArray(worlds) || !worlds.every(item => item?.worldId && item.state) ||
      !Array.isArray(alertsActive) || !alertsActive.every(item => item?.code)) return null
  return { ...view, worlds, alertsActive }
}

export function useRoomRuntimeProtection(roomId, api, page = typeof document === 'undefined' ? null : document) {
  const snapshot = shallowRef(null)
  const error = ref(null)
  const conflict = ref(false)
  const loading = ref(false)
  const saving = ref('')
  let reader
  let revision = 0
  let timer
  let checkAfterRead = false

  function invalidate() {
    revision++
    clearTimeout(timer)
    reader?.abort()
    reader = null
    checkAfterRead = false
    loading.value = false
    return revision
  }

  // Job events cover recovery, but resource and backup alerts can change
  // without a world transition. Only poll a visible, protected room.
  function schedule() {
    clearTimeout(timer)
    if (!page || page.visibilityState === 'hidden' || !protectionSwitches.some(key => snapshot.value?.[key])) return
    const recovering = snapshot.value.worlds.some(world => ['pending', 'recovering'].includes(world.state))
    timer = setTimeout(refreshInBackground, recovering ? 15_000 : 60_000)
  }

  function refreshInBackground() {
    if (saving.value || page?.visibilityState === 'hidden' || error.value?.key === 'unsupported') return
    if (reader) {
      // A recovery can finish during an older status read. Coalesce all
      // transitions into one follow-up without overlapping network calls.
      checkAfterRead = true
      return
    }
    return load(true)
  }

  function refresh() {
    return load(false)
  }

  async function load(background) {
    const id = roomId.value
    if (!id || saving.value) return
    const request = invalidate()
    reader = new AbortController()
    loading.value = !background || !snapshot.value
    try {
      const view = await api.runtimeProtection(id, { signal: reader.signal })
      if (request !== revision) return
      const updated = readProtection(view, id, Boolean(snapshot.value?.settingsRevision))
      if (!updated) {
        if (!background) snapshot.value = null
        error.value = { key: 'loadFailed' }
        return
      }
      snapshot.value = updated
      error.value = null
    } catch (cause) {
      if (request !== revision) return
      if (!background || [401, 403, 404].includes(cause?.status)) snapshot.value = null
      const unsupported = cause?.status === 404 && cause?.code !== 'RESOURCE_NOT_FOUND'
      error.value = unsupported ? { key: 'unsupported' } : { key: 'loadFailed', message: cause?.message }
    } finally {
      if (request === revision) {
        reader = null
        loading.value = false
        if (checkAfterRead && !error.value) void refreshInBackground()
        else schedule()
      }
    }
  }

  async function save(key, value) {
    const id = roomId.value
    const current = snapshot.value
    if (loading.value || saving.value || error.value || !current || current.roomId !== id ||
        !protectionSwitches.includes(key) || typeof value !== 'boolean' || value === current[key]) return false
    // A silent status refresh must never delay or overwrite a user's save.
    const request = invalidate()
    const settings = Object.fromEntries(protectionSwitches.map(name => [name, name === key ? value : current[name]]))
    saving.value = key
    conflict.value = false
    try {
      let version = current.settingsRevision
      if (!version) {
        // Legacy servers accept exactly the three switches. Recheck before
        // writing, and never downgrade a versioned write on an API error.
        reader = new AbortController()
        const latest = await api.runtimeProtection(id, { signal: reader.signal })
        if (request !== revision) return false
        reader = null
        const checked = readProtection(latest, id)
        if (!checked) {
          error.value = { key: 'loadFailed' }
          return false
        }
        if (protectionSwitches.some(name => checked[name] !== current[name])) {
          snapshot.value = checked
          conflict.value = true
          return false
        }
        version = checked.settingsRevision
      }
      if (version) settings.settingsRevision = version
      const view = await api.updateRuntimeProtection(id, settings)
      if (request !== revision) return false
      const updated = readProtection(view, id, Boolean(version))
      if (!updated || protectionSwitches.some(name => updated[name] !== settings[name])) {
        error.value = { key: 'saveFailed' }
        return false
      }
      snapshot.value = updated
      return true
    } catch (cause) {
      if (request !== revision) return false
      if (cause?.status === 409 && cause.code === 'PROTECTION_SETTINGS_CHANGED') {
        conflict.value = true
        saving.value = ''
        if (page?.visibilityState === 'hidden') snapshot.value = null
        else await refresh()
      } else {
        error.value = { key: reader ? 'loadFailed' : 'saveFailed', message: cause?.message }
      }
      return false
    } finally {
      if (request === revision) {
        reader = null
        saving.value = ''
        schedule()
      }
    }
  }

  function visibilityChanged() {
    if (page.visibilityState === 'hidden') {
      if (!saving.value) invalidate()
    } else {
      void refreshInBackground()
    }
  }
  page?.addEventListener('visibilitychange', visibilityChanged)
  onScopeDispose(() => page?.removeEventListener('visibilitychange', visibilityChanged))

  watch(roomId, (_, __, onCleanup) => {
    // Ignore a submitted PUT after navigation. Never replay it.
    onCleanup(invalidate)
    snapshot.value = null
    error.value = null
    conflict.value = false
    saving.value = ''
    if (page?.visibilityState !== 'hidden') void refresh()
  }, { immediate: true, flush: 'sync' })

  return { snapshot, error, conflict, loading, saving, refresh, refreshInBackground, save }
}
