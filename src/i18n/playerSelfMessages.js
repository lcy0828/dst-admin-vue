// Commands are literal plugin inputs. Translate the instructions, never the commands.
export const playerSelfCommands = {
  check: '/dst 接入检查', enableGroup: '/dst 启用本群', settings: '/dst 设置', alerts: '/dst 播报 开', maintenanceAlerts: '/dst 通知 房间维护 开',
  firstRoom: '一服', link: '绑定游戏', verify: '确认绑定', guide: '玩家自助', status: '绑定状态', cancel: '取消绑定', unlink: '解绑游戏', confirm: '确认解绑',
  profile: '我的档案', inventory: '我的背包', deaths: '我的死亡记录', activity: '我最近两天做了什么', apply: '申请白名单', progress: '白名单进度',
  start: '订阅开服提醒', maintenance: '订阅维护提醒', subscriptions: '我的订阅', cancelStart: '取消开服提醒', cancelMaintenance: '取消维护提醒'
}

export const playerSelfMessages = {
  'zh-CN': {
    playerSelf: {
      title: '玩家自助', description: '玩家可在 QQ 群里绑定游戏账号、私下查资料、申请白名单和订阅提醒。',
      room: '选择房间', noRoom: '请先创建或导入房间。', missingRoom: '原房间不可用，请重新选择房间。',
      unavailable: '当前面板不支持玩家自助。请用所有者账号打开最新的主管理面板。',
      enabled: '为此房间开启玩家自助',
      setup: '打开「{toggle}」并保存，无需填写模型。为插件单独创建「{profile}」密钥，房间留空，不开启角色限制。',
      connector: '在 AstrBot 插件 0.4.12 或更新版本中填写面板首页地址或面板提供的 MCP 地址，再填入专用密钥。群里需开启查询，玩家需能接收机器人私信。',
      selfOnly: '普通群成员只能查自己的详细资料', privacy: '开启自助后，设置通常约 15 秒同步到配套插件。其他接入方式的权限不变。',
      privacyPaused: '玩家自助已关闭，这项限制暂不生效。普通成员能查谁由群权限决定。',
      privacyOff: '普通群成员仍可按群权限查询其他玩家。', disabled: '关闭期间仍可解绑、拒绝申请和核实上次处理结果。',
      check: {
        title: '机器人接入检查',
        summary: { access: '面板接入未开启', key: '缺少可用密钥', disabled: '自助已关闭', request: '待检查', queries: '群员查询未开放', private: '私信未发出', broadcast: '播报未发出', received: '已收到检查结果' },
        next: {
          access: '在「{page} → {tab}」打开「{toggle}」并保存，无需配置模型。',
          key: '为插件创建「{profile}」密钥，房间留空，不开启角色限制。',
          disabled: '想让玩家在群内绑定账号，请先开启此房间的玩家自助。',
          request: '请 AstrBot 管理员在目标群发送「{check}」，然后刷新本页。',
          queries: '请 AstrBot 管理员在发起检查的群发送「{settings}」，核对查询权限和房间。',
          private: '请核对机器人能否发送私信，以及玩家的私信设置。',
          broadcast: '请核对机器人在发起检查的群里是否有发言权限。',
          received: '{time} 收到群内检查结果。展开查看当时的设置和发送记录。'
        },
        panel: '面板设置', group: '最近发起检查的群', deliveries: '该群的发送记录',
        origin: '{time} · 插件 {version} · 检查时的设置',
        fields: {
          apiEnabled: '面板接入', fullKeyAvailable: '符合要求的密钥', activityEnabled: '该房间的活动记录',
          queriesEnabled: '普通群员查询', broadcastEnabled: '该房间的群播报', maintenanceEnabled: '维护播报', chatEnabled: '游戏聊天转发',
          lastDelivery: '最近一次群播报', privateDelivery: '最近一次自助私信'
        },
        state: { on: '已开启', off: '已关闭', available: '有', missing: '无', none: '暂无记录', sent: '平台已接受', not_sent: '未发出', unknown: '结果未知', sending: '当时发送中', expired: '已过期' },
        notes: {
          panel: '活动记录已关闭。死亡和活动查询只能看到以前采集的内容。',
          group: '订阅提醒需要同时开启群播报和维护播报。可在群里发送「{alerts}」和「{maintenanceAlerts}」。',
          deliveries: '只看检查前 24 小时内该群的最后一次播报和自助私信，可能来自其他房间或玩家。平台接受后仍可能未送达或未读。检查不会试发私信。'
        },
        connector: '把面板首页地址和专用密钥填入可信插件的私有连接，不要把密钥发到群里。初次接入请在目标群发送「{enableGroup}」。',
        refresh: '请 AstrBot 管理员使用 0.4.13 或更新版插件，在群里发送「{check}」后刷新本页。结果最多保留 24 小时，面板重启后需重新检查。',
        multiple: '只检查一个房间时，在指令后加空格和完整房间名。',
        copy: '复制检查指令'
      },
      guide: '玩家怎么用？', steps: [
        '在群里发「/dst {link}」并查看机器人私信。多个房间时请加上房间名，例如「/dst {firstRoom} {link}」中的「{firstRoom}」要换成实际房间名。',
        '5 分钟内进入对应房间，用自己的游戏账号在公屏原样发送验证码。其他玩家也能看到，请勿代发。',
        '回群发「/dst {verify}」。在群里发「/dst {guide}」可随时查看帮助。'
      ],
      more: '其他指令也可加上 /dst 前缀使用。机器人只会私信回复验证码和个人详情。',
      commands: [
        '账号管理 · {status}、{cancel}、{unlink}、{confirm}',
        '个人查询 · {profile}、{inventory}、{deaths}、{activity}',
        '白名单 · {apply}、{progress}。未能进服时可用「{apply} KU_example 理由」，把 KU_example 换成自己的游戏 ID，通过后仍需绑定。',
        '订阅 · {start}、{maintenance}、{subscriptions}、{cancelStart}、{cancelMaintenance}。需已绑定且群内已开启该房间的维护播报。'
      ],
      tabs: { pending: '白名单申请', bindings: '已绑定', history: '已处理' },
      notes: { pending: '通过申请会把游戏账号加入房间白名单。请先核实手动填写的账号。', bindings: '每个房间单独绑定。申请人标识用于核对同一账号，已隐藏 QQ 号。', history: '保留最近 100 条已处理的白名单申请。' },
      empty: { pending: '暂时没有待处理的白名单申请。', bindings: '还没有玩家绑定游戏账号。', history: '暂无已处理的申请。' },
      search: '搜索昵称、KU ID 或申请人标识', noMatches: '没有匹配的记录。', actor: '申请人标识 {hint}',
      verified: '申请时已绑定', manual: '手动填写 · 未验证', processing: '正在处理，请稍后刷新。', uncertain: '上次处理结果不明。请核对房间白名单，再按实际结果登记，不会重复添加。',
      status: { pending: '待审核', processing: '处理中', uncertain: '待核实', approved: '已通过', rejected: '已拒绝', unknown: '状态未知' },
      actions: { approve: '通过', reject: '拒绝', revoke: '解绑', checkPresent: '核实已加入', checkAbsent: '核实未加入', disable: '关闭自助', relax: '放宽查询限制' },
      confirm: {
        approve: '将 {player} 加入「{room}」的白名单？',
        manual: '申请人手动填写了 {player}，尚未验证账号归属。确定将此账号加入「{room}」白名单？通过申请不会自动绑定。',
        reject: '拒绝 {player} 在「{room}」的申请？房间白名单保持不变。',
        revoke: '解除 {player} 在「{room}」的绑定？同一申请人待审核的申请会被拒绝，已加入的白名单不受影响。',
        checkPresent: '检查「{room}」的白名单。只有找到 {player} 才会登记为已通过，不会再次添加。',
        checkAbsent: '检查「{room}」的白名单。只有确认 {player} 不在其中才会登记为已拒绝，不会删除玩家。',
        disable: '关闭「{room}」的玩家自助？已绑定的账号和申请记录会保留。普通成员查询其他玩家的权限将恢复为群设置。',
        relax: '允许「{room}」的普通成员按群权限查询其他玩家的详细资料？'
      },
      saved: '已保存房间设置。', complete: '已更新记录。', reload: '请刷新后核对最新状态。',
      errors: {
        read: '暂时无法读取玩家自助信息。', write: '未确认处理结果，请勿重复提交。',
        SELF_DISABLED: '此房间已关闭玩家自助。', SELF_CONFLICT: '记录或房间设置已变化，请核对绑定和白名单。', SELF_NOT_FOUND: '找不到该记录。',
        SELF_BUSY: '房间正在处理其他任务。', SELF_RATE_LIMITED: '操作过于频繁，请稍候。', SELF_BLOCKED: '该玩家在房间黑名单中，无法通过申请。',
        SELF_UNAVAILABLE: '暂时无法核对房间信息或保存设置。', SELF_UNCERTAIN: '无法确认白名单结果，请勿重复添加。', SELF_INVALID: '提交的内容无效。'
      }
    }
  },
  'en-US': {
    playerSelf: {
      title: 'Player self-service', description: 'Players can link game accounts, check private details, request whitelist access and subscribe to alerts in QQ.',
      room: 'Choose a room', noRoom: 'Create or import a room first.', missingRoom: 'The original room is unavailable. Choose a room to continue.',
      unavailable: 'Self-service is unavailable. Open the latest controller panel as the owner.',
      enabled: 'Enable self-service for this room',
      setup: 'Turn on “{toggle}” and save. No model is required. Create a dedicated “{profile}” key for the plugin. Leave the room list empty and role limits off.',
      connector: 'In AstrBot plugin 0.4.12 or later, enter the panel homepage or MCP URL and the dedicated key. Enable group queries and allow private messages from the bot.',
      selfOnly: 'Limit regular group members to their own player details', privacy: 'With self-service enabled, changes usually reach the companion plugin in about 15 seconds. Other integrations retain their permissions.',
      privacyPaused: 'This limit is inactive while self-service is off. Group permissions determine whose details members can see.',
      privacyOff: 'Group rules may allow members to look up other players.', disabled: 'You can still unlink accounts, decline requests and verify previous results.',
      check: {
        title: 'Bot connection check',
        summary: { access: 'Panel access off', key: 'Key needed', disabled: 'Self-service off', request: 'Check needed', queries: 'Member queries off', private: 'Private message failed', broadcast: 'Broadcast failed', received: 'Report received' },
        next: {
          access: 'In {page} → {tab}, turn on “{toggle}” and save. No model is required.',
          key: 'Create a dedicated “{profile}” key. Leave the room list empty and role limits off.',
          disabled: 'To allow players to link their accounts, first enable self-service for this room.',
          request: 'Ask an AstrBot administrator to send “{check}” in the target group, then refresh this page.',
          queries: 'Ask an AstrBot administrator to send “{settings}” in the reporting group and check query permissions and room access.',
          private: 'Check whether the bot can send private messages and the player allows them.',
          broadcast: 'Check whether the bot can post to the reporting group.',
          received: 'Report received at {time}. Expand to view the settings and recent sends at the time of the check.'
        },
        panel: 'Panel settings', group: 'Last group to report', deliveries: 'Messages from this group',
        origin: '{time} · Plugin {version} · Settings at check time',
        fields: {
          apiEnabled: 'Panel access', fullKeyAvailable: 'Eligible key', activityEnabled: 'Activity recording for this room',
          queriesEnabled: 'Regular member queries', broadcastEnabled: 'Room broadcasts', maintenanceEnabled: 'Maintenance notices', chatEnabled: 'Game chat relay',
          lastDelivery: 'Last group broadcast', privateDelivery: 'Last private self-service message'
        },
        state: { on: 'On', off: 'Off', available: 'Available', missing: 'Missing', none: 'No record', sent: 'Platform accepted', not_sent: 'Not sent', unknown: 'Unknown', sending: 'Sending at check time', expired: 'Expired' },
        notes: {
          panel: 'Activity recording is off. Death and activity queries are limited to existing records.',
          group: 'Subscriptions require both room broadcasts and maintenance notices. Send “{alerts}” and “{maintenanceAlerts}” in the group to enable them.',
          deliveries: 'Shows the latest broadcast and private self-service message for this group in the 24 hours before the check. They may concern other rooms or players. Platform acceptance does not guarantee delivery or reading. The check sends no test messages.'
        },
        connector: 'Enter the panel home URL and dedicated key in the trusted plugin’s private connection. Never post the key in a group. Send “{enableGroup}” in a new group to enable it.',
        refresh: 'With plugin 0.4.13 or later, ask an AstrBot administrator to send “{check}” in the group. Refresh this page. Reports expire within 24 hours or on a panel restart.',
        multiple: 'To check one room, append a space and the full room name.',
        copy: 'Copy check command'
      },
      guide: 'How do players get started?', steps: [
        'Send “/dst {link}” in the QQ group and check your private messages. With multiple rooms, replace “{firstRoom}” in “/dst {firstRoom} {link}” with the actual room name.',
        'Within 5 minutes, join the room with your game account and send the exact code in public game chat. Other players can see it. Never send codes for others.',
        'Send “/dst {verify}” in the group. Use “/dst {guide}” for help at any time.'
      ],
      more: 'Use /dst before these commands. The bot replies privately with codes and player details.',
      commands: [
        'Account · {status}, {cancel}, {unlink}, {confirm}',
        'Private queries · {profile}, {inventory}, {deaths}, {activity}',
        'Whitelist · {apply}, {progress}. If you cannot join yet, replace KU_example with your game ID in “{apply} KU_example reason” and link after approval.',
        'Alerts · {start}, {maintenance}, {subscriptions}, {cancelStart}, {cancelMaintenance}. Link first and enable room maintenance notices in the group.'
      ],
      tabs: { pending: 'Requests', bindings: 'Linked', history: 'History' },
      notes: { pending: 'Approval adds the account to this room’s whitelist. Verify manually entered accounts first.', bindings: 'Links are specific to each room. Use the account reference to match records. QQ numbers are hidden.', history: 'The last 100 decisions are retained.' },
      empty: { pending: 'No pending whitelist requests.', bindings: 'No linked players yet.', history: 'No decisions yet.' },
      search: 'Search name, KU ID or reference', noMatches: 'No matching records.', actor: 'Account reference {hint}',
      verified: 'Linked at submission', manual: 'Entered manually · Unverified', processing: 'Processing. Refresh later.', uncertain: 'The previous result is unknown. Check the room whitelist and record the actual outcome. This will not add the player again.',
      status: { pending: 'Pending', processing: 'Processing', uncertain: 'Check result', approved: 'Approved', rejected: 'Declined', unknown: 'Unknown' },
      actions: { approve: 'Approve', reject: 'Decline', revoke: 'Unlink', checkPresent: 'Verify listed', checkAbsent: 'Verify absent', disable: 'Disable self-service', relax: 'Allow broader access' },
      confirm: {
        approve: 'Add {player} to the whitelist for “{room}”?',
        manual: 'The applicant entered {player} manually. Ownership is unverified. Add this account to the whitelist for “{room}”? This will not link the account.',
        reject: 'Decline the request for {player} in “{room}”? The whitelist stays unchanged.',
        revoke: 'Unlink {player} in “{room}”? Pending requests from this applicant will be declined. Existing whitelist access stays unchanged.',
        checkPresent: 'Check the whitelist for “{room}”. Mark as approved only if {player} is present. No player will be added.',
        checkAbsent: 'Check the whitelist for “{room}”. Mark as declined only if {player} is absent. No player will be removed.',
        disable: 'Disable self-service for “{room}”? Links and requests will be kept. Group rules will control access to other players’ details.',
        relax: 'Allow regular group members to view other players’ details in “{room}” according to group rules?'
      },
      saved: 'Room settings saved.', complete: 'Record updated.', reload: 'Refresh to check the latest status.',
      errors: {
        read: 'Unable to load player self-service.', write: 'The result is unknown. Do not submit again.',
        SELF_DISABLED: 'Self-service is disabled for this room.', SELF_CONFLICT: 'The record or settings changed. Check links and the whitelist.', SELF_NOT_FOUND: 'Record not found.',
        SELF_BUSY: 'The room is busy.', SELF_RATE_LIMITED: 'Too many requests. Please wait.', SELF_BLOCKED: 'This player is blocked and cannot be approved.',
        SELF_UNAVAILABLE: 'Unable to check room data or save settings.', SELF_UNCERTAIN: 'Whitelist result unknown. Do not add the player again.', SELF_INVALID: 'Invalid request.'
      }
    }
  }
}
