export const roomShareMessages = {
  'zh-CN': {
    roomShare: {
      title: '邀请朋友', description: '有链接的人无需登录就能查看房间名称、运行状态、在线人数和下方内容。请勿填写密码、令牌或个人信息。',
      member: '这台机器已加入集中管理。可在这里撤销旧链接，创建或修改分享请前往管理中心。',
      loading: '正在读取分享设置…', create: '创建分享链接', close: '关闭', retry: '重新读取', cancel: '取消',
      active: '分享中', inactive: '尚未分享', expires: '{time} 到期', copy: '复制链接', copied: '已复制', manual: '请选中内容，手动复制。',
      preview: '打开分享页', link: '分享链接', saved: '已保存，原来的链接仍然有效。', created: '分享链接已生成。', rotated: '已更换链接，原来的链接已失效。', revoked: '链接已撤销。',
      local: '此链接使用内网或本机地址。朋友需要能访问这个地址才能打开。', insecure: '当前连接未加密。对外分享建议使用 HTTPS。',
      visibility: '分享内容', announcement: '房间公告', rules: '游戏规则', maintenance: '维护计划', optional: '选填，留空时不展示',
      announcementHint: '例如，欢迎来一起建家', rulesHint: '例如，请勿在基地使用火把', maintenanceHint: '例如，每周三 06:00 至 06:30 维护，请注明时区',
      direct: '提供游戏直连代码', directHint: '开启后，链接持有人可以看到游戏地址和端口。房间密码请私下告知朋友。',
      host: '游戏地址', hostHint: '域名或 IP 地址', port: '游戏端口', serverHint: '填写玩家实际连接的地面游戏地址和端口。请勿填写面板网址或管理端口。',
      endpointError: '请填写可用的游戏域名或 IP 地址，以及 1 到 65535 之间的端口。', privateGameHost: '这个游戏地址只适用于能连接该内网的朋友。',
      lifetime: '链接有效期', keep: '保留当前到期时间', changeLifetime: '保存后从现在起重新计时。', validFor: { 1: '1 小时', 24: '1 天', 168: '7 天', 720: '30 天' },
      save: '保存修改', rotate: '更换链接', revoke: '撤销链接',
      rotateWarning: '更换后，原链接立即失效。新链接会使用当前填写的内容。', revokeWarning: '撤销后，朋友无法再通过这个链接查看房间。游戏照常运行。',
      directWarning: '保存后，已经拿到链接的人也能看到新的游戏地址和端口。',
      confirmRevoke: '确认撤销', confirmRotate: '确认更换', confirmDirect: '确认公开直连信息',
      errors: {
        member: '这台机器已加入集中管理。请重新读取分享设置，可在这里撤销旧链接。',
        unavailable: '面板暂不支持分享，或找不到这个房间。请刷新房间列表并检查面板版本。', conflict: '分享设置已发生变化，请重新读取后再修改。',
        invalid: '请检查分享内容、有效期和直连地址。', failed: '暂时无法读取分享设置，请稍后再试。', uncertain: '还无法确认操作结果，请重新读取分享设置后再决定。',
        expired: '此链接已到期。请重新读取设置后创建新链接。'
      },
      guest: {
        title: '饥荒联机版 · 服务器邀请', game: '饥荒联机版', label: '服务器邀请', language: '中文', refresh: '刷新', loading: '正在查看房间…',
        expired: '邀请链接不可用', expiredHint: '链接可能已过期、被撤销或不完整。请联系服主获取新链接。', limited: '刷新得有点快', limitedHint: '稍等片刻再试。',
        failed: '暂时无法查看房间', failedHint: '请检查网络，或稍后重新打开邀请链接。',
        status: { running: '运行中', partial: '部分世界运行中', starting: '启动中', stopped: '已停服', unknown: '状态待确认' },
        season: { spring: '春季', summer: '夏季', autumn: '秋季', winter: '冬季' }, online: '在线玩家', day: '世界天数', days: '第 {day} 天', seasonTitle: '季节',
        overview: '房间概况', askName: '请向服主询问游戏内的房间名称。', passwordUnknown: '是否需要密码，请向服主确认。', capacityUnknown: '人数上限待确认',
        unknown: '待确认', observed: '更新于 {time}', join: '加入房间', search: '在游戏的“浏览游戏”中搜索房间名称。', copyName: '复制房间名',
        connect: '在游戏主菜单按 ~ 打开控制台，粘贴直连代码后按回车。', copyCode: '复制直连代码', code: '直连代码', password: '加入需要密码，请向服主索取。',
        notRunning: '房间还未开好，请稍后刷新或联系服主。', unverified: '面板尚未确认开服情况，能否加入请以游戏内为准。', partial: '部分世界尚未就绪，切换世界可能会受影响。',
        private: '请只把这个链接转发给受邀的朋友。'
      }
    }
  },
  'en-US': {
    roomShare: {
      title: 'Invite friends', description: 'Anyone with the link can see the room name, status, player count and details below without signing in. Keep passwords, tokens and personal information private.',
      member: 'This host is centrally managed. You can revoke an existing link here. Create or edit invites in the central panel.',
      loading: 'Loading sharing settings…', create: 'Create invite link', close: 'Close', retry: 'Reload settings', cancel: 'Cancel',
      active: 'Sharing', inactive: 'Not shared', expires: 'Expires {time}', copy: 'Copy link', copied: 'Copied', manual: 'Select the text and copy it manually.',
      preview: 'Open invite', link: 'Invite link', saved: 'Saved. The same link still works.', created: 'Invite link created.', rotated: 'The new link is ready. The previous link has expired.', revoked: 'Link revoked.',
      local: 'This link uses a local address. Your friends must be able to reach this address to open it.', insecure: 'This connection is unencrypted. Use HTTPS for public links.',
      visibility: 'Shared details', announcement: 'Announcement', rules: 'Room rules', maintenance: 'Maintenance plans', optional: 'Optional fields are hidden when blank',
      announcementHint: 'For example, join us to build a new base', rulesHint: 'For example, keep torches away from the base', maintenanceHint: 'For example, Wednesdays from 06:00 to 06:30 UTC',
      direct: 'Include direct connection code', directHint: 'Anyone with the link will see the game address and port. Share the room password privately.',
      host: 'Game address', hostHint: 'Domain or IP address', port: 'Game port', serverHint: 'Use the address and port players use to join the Master world. Leave out the admin panel address and port.',
      endpointError: 'Enter a valid domain or IP address and a game port between 1 and 65535.', privateGameHost: 'Only friends with access to this private network can use the game address.',
      lifetime: 'Link lifetime', keep: 'Keep current expiry', changeLifetime: 'The new lifetime starts when you save.', validFor: { 1: '1 hour', 24: '1 day', 168: '7 days', 720: '30 days' },
      save: 'Save changes', rotate: 'Replace link', revoke: 'Revoke link',
      rotateWarning: 'The previous link will stop working immediately. The new link will use the details shown here.', revokeWarning: 'Friends will lose access through this link. The game will keep running.',
      directWarning: 'Anyone who already has the link will also see this game address and port.',
      confirmRevoke: 'Revoke link now', confirmRotate: 'Create replacement link', confirmDirect: 'Share connection details',
      errors: {
        member: 'This host is centrally managed. Reload the sharing settings to revoke an existing link.',
        unavailable: 'The room was not found or this panel does not support invites. Refresh the room list and check the panel version.', conflict: 'Sharing settings have changed. Reload them before making changes.',
        invalid: 'Check the shared details, lifetime and game address.', failed: 'Unable to load sharing settings. Try again later.', uncertain: 'The result is still unknown. Reload the settings before trying again.',
        expired: 'This link has expired. Reload settings to create a new one.'
      },
      guest: {
        title: 'Don’t Starve Together · Server invite', game: 'Don’t Starve Together', label: 'Server invite', language: 'English', refresh: 'Refresh', loading: 'Checking room status…',
        expired: 'Invite unavailable', expiredHint: 'The link may have expired, been revoked or been cut short. Ask the host for a new one.', limited: 'Too many requests', limitedHint: 'Wait a little before refreshing.',
        failed: 'Room unavailable', failedHint: 'Check your connection or try opening the link again later.',
        status: { running: 'Running', partial: 'Partly running', starting: 'Starting', stopped: 'Stopped', unknown: 'Status unknown' },
        season: { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' }, online: 'Players online', day: 'World age', days: 'Day {day}', seasonTitle: 'Season',
        overview: 'Room overview', askName: 'Ask the host for the in-game room name.', passwordUnknown: 'Check with the host whether a password is needed.', capacityUnknown: 'Player limit unknown',
        unknown: 'Unknown', observed: 'Updated {time}', join: 'Join the room', search: 'Open Browse Games in the game and search for the room name.', copyName: 'Copy room name',
        connect: 'From the main menu, press ~ to open the console, paste the connection code and press Enter.', copyCode: 'Copy connection code', code: 'Connection code', password: 'Ask the host for the room password.',
        notRunning: 'The room is not ready yet. Refresh later or contact the host.', unverified: 'Room status is unverified. Check availability in the game.', partial: 'Some worlds are unavailable. Travel between worlds may be affected.',
        private: 'Only forward this link to invited friends.'
      }
    }
  }
}
