export const teamMessages = {
  'zh-CN': {
    team: {
      title: '成员与权限', description: '每人用自己的账号登录，服主可以指定能进入的房间和可用操作。',
      members: '成员账号', records: '操作记录', add: '添加成员', edit: '编辑成员',
      addHint: '创建账号后，成员可以在同一个登录页使用自己的用户名和密码。',
      editHint: '保存后，成员需要重新登录。只在需要更换密码时打开重置开关。',
      noRooms: '请先创建或导入房间，再为成员分配权限。', ownerHint: '可以管理全部房间、机器和系统设置。',
      roles: { owner: '服主', viewer: '观察员', moderator: '协管员', admin: '房间管理员' },
      role: '角色', roleHint: '切换角色会重新勾选推荐权限。可按需调整，保存后以勾选的权限为准。',
      grantCount: '可用权限 · {count} 项', active: '允许登录', resetPassword: '重置密码', saved: '成员设置已更新。',
      rooms: '可访问的房间（已选 {count} 个）', assignFirst: '请至少选择一个房间。', unavailable: '无法访问房间 {id}，请取消勾选并重新选择。',
      confirm: {
        disable: '停用“{name}”后，该成员会退出登录，重新启用前无法使用面板。',
        enable: '允许“{name}”重新登录并使用已分配的房间和权限？',
        delete: '删除成员“{name}”后，该成员会退出登录。房间、存档和操作记录都会保留。',
        stop: '停止“{name}”中的所有世界？在线玩家会断开连接。',
        restart: '重启“{name}”中的所有世界？在线玩家需要重新连接。'
      },
      tokenUnavailable: '当前用途不能访问房间，请选择其他用途。', tokenLimit: '进一步限制房间操作', tokenLimitHint: '密钥只能使用上方范围和下方勾选权限都允许的功能。开启后需指定房间，不能管理整个面板。',
      actor: '操作人或密钥编号', source: '操作来源', filterRoom: '选择房间', allRooms: '所有房间',
      sources: { all: '所有来源', panel: '面板', mcp: 'MCP', astrbot: 'AstrBot', ai: '面板 AI' },
      details: '查看记录详情', actorId: '操作人编号', requestId: '请求编号', jobId: '任务编号', replayed: '已沿用上次结果',
      noRecords: '未找到符合条件的操作记录。', total: '共 {total} 条', previous: '上一页', next: '下一页',
      result: {
        denied: '无权限', failed: '失败', canceled: '已取消', succeeded: '任务完成', queued: '排队中', running: '进行中',
        submitted: '已提交', received: '请求成功', unknown: '结果待确认', partial: '部分完成', failedGrant: '发放失败', possibleGrant: '可能已部分发放，请先检查背包，不要重复操作。', granted: '已确认发放'
      },
      actions: {
        start: '启动房间', stop: '停止房间', restart: '重启房间', save: '保存世界', createDistributedBackupSet: '不停服备份',
        getRoomPlayerInventory: '查看背包', resurrectRoomPlayer: '复活玩家', giveRoomPlayerItem: '发放物品', setRoomPlayerGodMode: '无敌模式',
        setRoomPlayerCreativeMode: '制造模式', kickRoomPlayer: '踢出玩家', banRoomPlayer: '封禁玩家', unbanRoomPlayer: '解除封禁',
        getRoomPlayerSelfService: '查看玩家自助', invokePlayerSelfService: '使用玩家自助', reportPlayerSelfCheck: '机器人接入检查',
        updateRoomPlayerSelfService: '设置玩家自助', revokeRoomPlayerBinding: '解除绑定', reviewRoomWhitelistApplication: '审核白名单',
        login: '登录', logout: '退出登录', changePassword: '修改密码', createPanelMember: '添加成员', enableMember: '启用成员', disableMember: '停用成员', updatePanelMember: '修改成员', deletePanelMember: '删除成员',
        checkRoomReadiness: '检查开服条件', createAIToken: '创建外部密钥', revokeAIToken: '撤销外部密钥', createRoom: '创建房间', deleteRoom: '删除房间'
      },
      selfActions: {
        updateRoomPlayerSelfService: { enable: '开启玩家自助', private: '开启玩家自助并限制为仅查本人', disable: '关闭玩家自助' },
        reviewRoomWhitelistApplication: { approve: '通过或核实已加入白名单', reject: '拒绝或核实未加入白名单' },
        invokePlayerSelfService: {
          status: '查看自助状态', challenge: '申请绑定验证码', verify: '确认游戏账号绑定', cancel: '取消绑定申请', unlink: '自行解绑游戏账号',
          profile: '查看我的档案', inventory: '查看我的背包', activity: '查看我的活动', deaths: '查看我的死亡记录', apply: '申请加入白名单'
        }
      },
      myRooms: '我的房间', noAccess: '暂无可访问的房间，请联系服主检查分配。', noWorlds: '房间中还没有世界。',
      worlds: '世界状态', players: '玩家', chat: '游戏聊天', sample: '采样于 {time}', noSample: '暂无采样', stale: '上次记录', checkResult: '查看进度',
      capacity: '这台机器的负载可能过高，请联系服主检查后再启动。',
      unknownHint: '还不能确定操作是否生效，请先查看进度或刷新游戏状态，避免重复执行。',
      playerSearch: '输入玩家昵称或游戏 ID', noPlayers: '没有找到玩家记录。', stalePlayers: '部分玩家状态未更新，请以最新采样为准。',
      target: '房间 {room} · 玩家 {name}（{id}）', item: '物品名称或代码', count: '数量（1 到 400）', reason: '封禁原因',
      duration: '封禁时长', chooseMode: '选择要设置的状态', granted: '已发放 {count} 个 {name}'
    }
  },
  'en-US': {
    team: {
      title: 'Members and permissions', description: 'Each member signs in with their own account. The owner chooses which rooms and actions they can access.',
      members: 'Members', records: 'Operation history', add: 'Add member', edit: 'Edit member',
      addHint: 'Members sign in on the same page with their own username and password.',
      editHint: 'Members must sign in again after changes. Enable password reset only to set a new password.',
      noRooms: 'Create or import a room before granting access.', ownerHint: 'Can manage all rooms, machines and system settings.',
      roles: { owner: 'Owner', viewer: 'Viewer', moderator: 'Moderator', admin: 'Room administrator' },
      role: 'Role', roleHint: 'Changing the role resets the suggested permissions. Adjust as needed. Only checked permissions will be saved.',
      grantCount: 'Permissions ({count})', active: 'Allow sign-in', resetPassword: 'Reset password', saved: 'Member settings updated.',
      rooms: 'Allowed rooms ({count} selected)', assignFirst: 'Choose at least one room.', unavailable: 'Room {id} is unavailable. Uncheck it and choose another room.',
      confirm: {
        disable: 'Disable “{name}”? This member will be signed out until the account is enabled again.',
        enable: 'Allow “{name}” to sign in again with the assigned rooms and permissions?',
        delete: 'Delete “{name}” and sign them out? Rooms, saves and operation history will be kept.',
        stop: 'Stop all worlds in “{name}”? Online players will be disconnected.',
        restart: 'Restart all worlds in “{name}”? Online players will need to reconnect.'
      },
      tokenUnavailable: 'This key type cannot access rooms. Choose another scope.', tokenLimit: 'Restrict room actions further', tokenLimitHint: 'The key can only use operations allowed by both the selected scope and the checked permissions. Choose specific rooms. Panel-wide administration will be unavailable.',
      actor: 'User or key ID', source: 'Operation source', filterRoom: 'Select room', allRooms: 'All rooms',
      sources: { all: 'All sources', panel: 'Panel', mcp: 'MCP', astrbot: 'AstrBot', ai: 'Panel AI' },
      details: 'Record details', actorId: 'Actor ID', requestId: 'Request ID', jobId: 'Job ID', replayed: 'Reused previous result',
      noRecords: 'No matching operations.', total: '{total} records', previous: 'Previous', next: 'Next',
      result: {
        denied: 'Denied', failed: 'Failed', canceled: 'Canceled', succeeded: 'Job completed', queued: 'Queued', running: 'Running',
        submitted: 'Submitted', received: 'Request succeeded', unknown: 'Unconfirmed', partial: 'Partially completed', failedGrant: 'Grant failed', possibleGrant: 'Some items may have been given. Check the inventory before trying again.', granted: 'Grant confirmed'
      },
      actions: {
        start: 'Start room', stop: 'Stop room', restart: 'Restart room', save: 'Save worlds', createDistributedBackupSet: 'Back up while running',
        getRoomPlayerInventory: 'View inventory', resurrectRoomPlayer: 'Revive player', giveRoomPlayerItem: 'Give items', setRoomPlayerGodMode: 'God mode',
        setRoomPlayerCreativeMode: 'Creative mode', kickRoomPlayer: 'Kick player', banRoomPlayer: 'Ban player', unbanRoomPlayer: 'Unban player',
        getRoomPlayerSelfService: 'View player self-service', invokePlayerSelfService: 'Use player self-service', reportPlayerSelfCheck: 'Check bot connection',
        updateRoomPlayerSelfService: 'Manage player self-service', revokeRoomPlayerBinding: 'Unlink player', reviewRoomWhitelistApplication: 'Review whitelist request',
        login: 'Sign in', logout: 'Sign out', changePassword: 'Change password', createPanelMember: 'Add member', enableMember: 'Enable member', disableMember: 'Disable member', updatePanelMember: 'Update member', deletePanelMember: 'Delete member',
        checkRoomReadiness: 'Check readiness', createAIToken: 'Create access key', revokeAIToken: 'Revoke access key', createRoom: 'Create room', deleteRoom: 'Delete room'
      },
      selfActions: {
        updateRoomPlayerSelfService: { enable: 'Enable player self-service', private: 'Enable self-service for own details only', disable: 'Disable player self-service' },
        reviewRoomWhitelistApplication: { approve: 'Approve or verify whitelist inclusion', reject: 'Decline or verify whitelist absence' },
        invokePlayerSelfService: {
          status: 'View self-service status', challenge: 'Request a linking code', verify: 'Confirm game account link', cancel: 'Cancel linking', unlink: 'Unlink own game account',
          profile: 'View my profile', inventory: 'View my inventory', activity: 'View my activity', deaths: 'View my deaths', apply: 'Request whitelist access'
        }
      },
      myRooms: 'My rooms', noAccess: 'No rooms are available. Ask the owner to check your access.', noWorlds: 'This room has no worlds yet.',
      worlds: 'World status', players: 'Players', chat: 'Game chat', sample: 'Sampled {time}', noSample: 'No samples yet', stale: 'Last known state', checkResult: 'Check progress',
      capacity: 'Starting this room may overload the machine. Ask the owner to review capacity.',
      unknownHint: 'The outcome is still uncertain. Check progress or refresh the game state before repeating this action.',
      playerSearch: 'Player name or game ID', noPlayers: 'No player records found.', stalePlayers: 'Some player states may be outdated. Check the latest sample.',
      target: 'Room {room} · Player {name} ({id})', item: 'Item name or code', count: 'Quantity (1–400)', reason: 'Ban reason',
      duration: 'Ban duration', chooseMode: 'Choose the desired state', granted: 'Gave {count} × {name}'
    }
  }
}
