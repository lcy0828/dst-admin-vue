import { createApp } from 'vue'
import { createI18n } from 'vue-i18n'
import './assets/css/main.css'
import { roomShareMessages } from './i18n/roomShareMessages.js'
import PublicRoom from './views/rooms/PublicRoom.vue'

const locale = navigator.language.toLowerCase().startsWith('en') ? 'en-US' : 'zh-CN'
const i18n = createI18n({ legacy: false, locale, fallbackLocale: 'zh-CN', messages: roomShareMessages })

document.body.dataset.uiVersion = 'v2'
createApp(PublicRoom).use(i18n).mount('#app')
