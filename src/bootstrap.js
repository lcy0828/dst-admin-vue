// Load the guest view before any management session, setup, AI or router code.
// The fragment belongs to the invite and must never become a login redirect.
if (/^\/share\/?$/.test(window.location.pathname)) {
  for (const [name, content] of [['referrer', 'no-referrer'], ['robots', 'noindex, nofollow']]) {
    document.head.append(Object.assign(document.createElement('meta'), { name, content }))
  }
  import('./publicRoom.js')
} else {
  import('./main.js')
}
