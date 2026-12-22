import { inviteToken, publicRoom } from '../lib/roomShare.mjs'

// This anonymous endpoint must not inherit panel cookies, CSRF, server
// overrides, session handling or a login redirect from the management API.
export async function fetchPublicRoom(hash, signal) {
  const token = inviteToken(hash)
  if (!token) return { error: 'expired' }
  try {
    const response = await fetch('/api/v2/public/room-share', {
      method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
      mode: 'same-origin', referrerPolicy: 'no-referrer', signal,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ token })
    })
    if ([400, 404, 410].includes(response.status)) return { error: 'expired' }
    if (response.status === 429) return { error: 'limited' }
    if (!response.ok) return { error: 'failed' }
    const envelope = await response.json()
    const room = !envelope?.error && publicRoom(envelope?.data)
    if (!room) return { error: 'failed' }
    if (Date.parse(room.expiresAt) <= Date.now()) return { error: 'expired' }
    return { room }
  } catch {
    return { error: 'failed' }
  }
}
