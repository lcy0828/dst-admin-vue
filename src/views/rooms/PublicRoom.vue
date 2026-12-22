<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  CalendarDays, Flame, Languages, Leaf, LockKeyhole, Megaphone, RefreshCw,
  ScrollText, TentTree, UsersRound, Wrench
} from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { fetchPublicRoom } from '@/api/publicRoom.mjs'
import { expireInvite, shareTime } from '@/lib/roomShare.mjs'
import ShareCopy from './ShareCopy.vue'

const { t, locale } = useI18n()
const otherLocale = computed(() => locale.value === 'zh-CN' ? 'en-US' : 'zh-CN')
const room = ref(null)
const error = ref('')
const notices = { announcement: Megaphone, rules: ScrollText, maintenance: Wrench }
const warning = computed(() => ({
  partial: 'partial', stopped: 'notRunning', starting: 'notRunning', unknown: 'unverified'
})[room.value?.status])
let request
let cancelExpiry

watchEffect(() => {
  document.documentElement.lang = locale.value
  document.title = t('roomShare.guest.title')
})

function clear() {
  request?.abort()
  request = null
  cancelExpiry?.()
  room.value = null
  error.value = ''
}

async function load() {
  clear()
  const current = new AbortController()
  request = current
  const timeout = setTimeout(() => current.abort(), 15000)
  const result = await fetchPublicRoom(location.hash, current.signal)
  clearTimeout(timeout)
  if (request !== current) return
  request = null
  if (result.error) {
    error.value = result.error
    return
  }
  room.value = result.room
  cancelExpiry = expireInvite(result.room.expiresAt, () => {
    room.value = null
    error.value = 'expired'
  })
}

function restored(event) {
  if (event.persisted) load()
}

onMounted(() => {
  window.addEventListener('hashchange', load)
  window.addEventListener('pagehide', clear)
  window.addEventListener('pageshow', restored)
  load()
})
onBeforeUnmount(() => {
  window.removeEventListener('hashchange', load)
  window.removeEventListener('pagehide', clear)
  window.removeEventListener('pageshow', restored)
  clear()
})
</script>

<template>
  <main class="min-h-dvh bg-stone-100 pb-8 text-stone-900 [overflow-wrap:anywhere]">
    <header class="relative isolate overflow-hidden bg-teal-950 text-white">
      <svg class="pointer-events-none absolute right-0 bottom-0 -z-10 h-48 text-teal-900 sm:h-60" viewBox="0 0 640 240" fill="currentColor" aria-hidden="true">
        <defs>
          <path id="pine" d="M0 0 -19 36 -10 32 -29 64 -16 59 -38 94 -5 90 -5 109 5 109 5 90 35 96 16 60 26 63 10 32 17 35Z" />
        </defs>
        <circle cx="561" cy="80" r="32" fill="#ffe4ac" />
        <g fill="#ffe4ac">
          <circle cx="304" cy="84" r="2" /><circle cx="409" cy="45" r="1.5" />
          <circle cx="543" cy="22" r="2" /><circle cx="581" cy="74" r="1.5" />
        </g>
        <path d="M0 232 Q264 200 396 128 T640 105 V240H0Z" />
        <use v-for="n in 7" :key="n" href="#pine" :x="276 + n * 50" :y="156 - n * 9 - (n % 3) * 18" />
        <g fill="#042f2e">
          <path d="M0 240 Q410 230 640 150 V240Z" />
          <use href="#pine" x="407" y="108" /><use href="#pine" x="492" y="90" />
          <use href="#pine" x="602" y="66" />
        </g>
      </svg>
      <div class="mx-auto max-w-3xl px-5 pt-5 pb-20 sm:px-8">
        <div class="flex items-center justify-between gap-3 text-sm">
          <span class="flex items-center gap-1.5 font-semibold"><Flame class="size-5 shrink-0 text-amber-300" aria-hidden="true" />{{ t('roomShare.guest.game') }}</span>
          <Button variant="secondary" size="sm" :lang="otherLocale" @click="locale = otherLocale">
            <Languages />{{ t('roomShare.guest.language', {}, { locale: otherLocale }) }}
          </Button>
        </div>
        <div class="relative mt-9 max-w-[75%] [text-shadow:0_2px_8px_#042f2e]">
          <p class="mb-1 text-sm font-medium tracking-wide text-teal-100">{{ t('roomShare.guest.label') }}</p>
          <h1 class="text-2xl leading-tight font-bold sm:text-4xl" aria-live="polite">
            {{ room ? room.name || t('roomShare.guest.overview') : t('roomShare.guest.' + (error || 'loading')) }}
          </h1>
        </div>
      </div>
    </header>

    <div class="relative mx-auto -mt-12 grid max-w-3xl gap-4 px-4 sm:px-8">
      <section v-if="!room" class="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-6 shadow-sm" role="status">
        <template v-if="error">
          <p>{{ t('roomShare.guest.' + error + 'Hint') }}</p>
          <Button v-if="error !== 'expired'" variant="outline" @click="load"><RefreshCw />{{ t('roomShare.guest.refresh') }}</Button>
        </template>
        <Spinner v-else class="size-6" />
      </section>

      <template v-else>
        <section class="rounded-2xl bg-white px-4 py-4 shadow-sm sm:px-6">
          <div class="flex flex-wrap items-center gap-2 border-b pb-3">
            <div class="flex items-center gap-2 text-sm font-semibold">
              <span class="size-2.5 rounded-full" :class="room.status === 'running' ? 'bg-emerald-600' : room.status === 'stopped' ? 'bg-stone-400' : 'bg-amber-500'" />
              {{ t('roomShare.guest.status.' + room.status) }}
            </div>
            <time v-if="room.observedAt" :datetime="room.observedAt" class="order-last w-full text-xs text-stone-600 sm:order-none sm:w-auto">
              {{ t('roomShare.guest.observed', { time: shareTime(room.observedAt, locale) }) }}
            </time>
            <Button variant="ghost" size="sm" class="ml-auto" @click="load"><RefreshCw />{{ t('roomShare.guest.refresh') }}</Button>
          </div>
          <dl class="mt-4 grid grid-cols-3 gap-1 text-center text-xs text-stone-600 sm:text-sm">
            <div>
              <dt><UsersRound class="mx-auto mb-1 size-5 text-teal-700" aria-hidden="true" />{{ t('roomShare.guest.online') }}</dt>
              <dd class="mt-1 text-base font-bold text-stone-900 sm:text-xl">
                {{ room.online ?? t('roomShare.guest.unknown') }}
                <span v-if="room.maxPlayers" class="text-sm font-normal text-stone-600">/ {{ room.maxPlayers }}</span>
                <span v-else class="mt-1 block text-xs font-normal text-stone-600">{{ t('roomShare.guest.capacityUnknown') }}</span>
              </dd>
            </div>
            <div class="border-x">
              <dt><CalendarDays class="mx-auto mb-1 size-5 text-amber-700" aria-hidden="true" />{{ t('roomShare.guest.day') }}</dt>
              <dd class="mt-1 text-base font-bold text-stone-900 sm:text-xl">{{ room.day === null ? t('roomShare.guest.unknown') : t('roomShare.guest.days', { day: room.day }) }}</dd>
            </div>
            <div>
              <dt><Leaf class="mx-auto mb-1 size-5 text-green-700" aria-hidden="true" />{{ t('roomShare.guest.seasonTitle') }}</dt>
              <dd class="mt-1 text-base font-bold text-stone-900 sm:text-xl">{{ room.season ? t('roomShare.guest.season.' + room.season) : t('roomShare.guest.unknown') }}</dd>
            </div>
          </dl>
        </section>

        <section class="grid gap-3 rounded-2xl bg-white p-5 text-sm leading-relaxed shadow-sm sm:p-6">
          <h2 class="flex items-center gap-2 text-lg font-semibold"><TentTree class="size-5 text-teal-700" aria-hidden="true" />{{ t('roomShare.guest.join') }}</h2>
          <p v-if="warning" class="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">{{ t('roomShare.guest.' + warning) }}</p>
          <p v-if="room.passwordProtected" class="flex items-center gap-2 text-amber-900"><LockKeyhole class="size-4 shrink-0" aria-hidden="true" />{{ t('roomShare.guest.password') }}</p>
          <p v-else-if="room.passwordProtected === null" class="text-stone-600">{{ t('roomShare.guest.passwordUnknown') }}</p>
          <div v-if="room.name" class="flex flex-wrap items-center justify-between gap-2">
            <p>{{ t('roomShare.guest.search') }}</p>
            <ShareCopy :text="room.name" :label="t('roomShare.guest.copyName')" />
          </div>
          <p v-else>{{ t('roomShare.guest.askName') }}</p>
          <template v-if="room.code">
            <p class="border-t pt-4">{{ t('roomShare.guest.connect') }}</p>
            <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-stone-100 p-3">
              <code class="select-all max-sm:text-xs" dir="ltr">{{ room.code }}</code>
              <ShareCopy :text="room.code" :label="t('roomShare.guest.copyCode')" />
            </div>
          </template>
        </section>

        <template v-for="(icon, key) in notices" :key="key">
          <section v-if="room[key]" class="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
            <h2 class="mb-2 flex items-center gap-2 text-base font-semibold"><component :is="icon" class="size-5 text-teal-700" aria-hidden="true" />{{ t('roomShare.' + key) }}</h2>
            <p class="text-sm leading-relaxed whitespace-pre-line text-stone-700">{{ room[key] }}</p>
          </section>
        </template>
        <footer class="space-y-1 text-center text-xs leading-relaxed text-stone-600">
          <p>{{ t('roomShare.expires', { time: shareTime(room.expiresAt, locale) }) }}</p>
          <p>{{ t('roomShare.guest.private') }}</p>
        </footer>
      </template>
    </div>
  </main>
</template>
