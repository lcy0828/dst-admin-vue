import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import './assets/css/main.css'
import api from './api'
import { AUTH_SCOPE_EVENT } from './lib/automationScope.mjs'
import { authAPI, SESSION_EXPIRED_EVENT, systemV2API } from './api/v2'
import { i18n } from './i18n'
import { applySystemPreferences, getSystemPreferences } from './utils/systemPreferences'
import './utils/themeManager'
import { navigationTarget } from './lib/pageScope.mjs'
import { managementScopeTargetId, setManagementScope } from './lib/managementScope.mjs'
import { memberSession } from './lib/team.mjs'
import { authenticatedDestination, setupRouteRedirect } from './lib/initialSetup.mjs'

document.documentElement.lang = i18n.global.locale.value
document.documentElement.dataset.systemTimezone = getSystemPreferences().timezone
document.documentElement.dataset.systemDateFormat = getSystemPreferences().dateFormat

function loginRedirect(value, fallback = '/dashboard') {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//')
    ? value
    : fallback
}

function updateDocumentTitle(route = router.currentRoute.value) {
  const configuredName = getSystemPreferences().systemName
  const systemName = configuredName === '饥荒管理系统' ? i18n.global.t('app.defaultName') : configuredName
  const routeTitle = route.meta?.titleKey ? i18n.global.t(route.meta.titleKey) : route.meta?.title
  document.title = routeTitle ? `${routeTitle} - ${systemName}` : systemName
}

// 路由守卫
router.beforeEach(async to => {
  try {
    const session = await authAPI.session()
    if (memberSession(session)) {
      // Use session preferences only. Members must not mount the owner layout
      // or fetch controller settings, machine state and global tasks.
      if (to.name !== 'MemberRooms') return '/my-rooms'
      const prefs = session.preferences || {}
      applySystemPreferences({ fields: ['systemName', 'timezone', 'dateFormat', 'theme'].map(key => ({
        id: 'ui.' + key, value: key === 'theme' ? prefs.themeColor : prefs[key]
      })) })
      updateDocumentTitle(to)
      return true
    }
    if (session.authenticated) {
      if (to.name === 'MemberRooms' || to.meta?.ownerOnly && session.user?.role !== 'owner') return '/dashboard'
      try {
        applySystemPreferences(await systemV2API.settings())
      } catch (error) {
        console.error('读取系统偏好失败，继续使用当前主题', error)
      }
    }
    updateDocumentTitle(to)
    const setupRedirect = setupRouteRedirect(session, to.path, to.query)
    if (setupRedirect) return setupRedirect
    if (to.path === '/setup' && session.setupRequired) return true
    if (to.path === '/login') {
      return session.authenticated ? authenticatedDestination(session, loginRedirect(to.query.redirect)) : true
    }
    return session.authenticated ? true : { path: '/login', query: { redirect: to.fullPath } }
  } catch {
    return to.path === '/login'
      ? true
      : { path: '/login', query: { reason: 'backend-unavailable', redirect: to.fullPath } }
  }
})

// Explicit dashboard and game installation links take precedence over the remembered machine.
router.afterEach((to, _from, failure) => {
  if (failure) return
  const targetId = navigationTarget(to)
  if (targetId !== null && targetId !== managementScopeTargetId()) {
    setManagementScope({ kind: targetId ? 'target' : 'all', targetId })
  }
})

const app = createApp(App)

app.config.globalProperties.$api = api
app.use(i18n)
app.use(router)
app.mount('#app')
window.addEventListener('system-preferences-updated', () => updateDocumentTitle())

window.addEventListener(SESSION_EXPIRED_EVENT, () => {
  if (router.currentRoute.value.path !== '/login') router.replace('/login')
})

// Tabs share the login cookie. Never leave the previous account's room data,
// forms or pending confirmations mounted after a sign-in change elsewhere.
if ('BroadcastChannel' in window) {
  const channel = new BroadcastChannel('dst-admin:account')
  window.addEventListener(AUTH_SCOPE_EVENT, () => channel.postMessage('changed'))
  channel.onmessage = event => {
    if (event.data === 'changed') window.location.reload()
  }
}
