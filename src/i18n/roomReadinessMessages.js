export const roomReadinessMessages = {
  'zh-CN': {
    roomReadiness: {
      title: '开服检查', currentHost: '查看当前机器', imported: '已导入「{name}」', importHint: '开服前可以先检查房间令牌、端口和模组。',
      loading: '正在检查房间和各个世界，游戏会照常运行。', retry: '重新检查', checkedAt: '检查于 {time}', observedAt: '记录时间 {time}',
      passed: '已通过 {count} 项', port: '端口 {port}', machine: '运行机器 {target}',
      summary: { pass: '本次检查未发现问题', fail: '有问题需要处理', warning: '有设置或运行情况需要留意', unknown: '部分情况还无法确认' },
      status: { pass: '通过', fail: '需处理', warning: '请留意', unknown: '待确认' },
      actions: {
        room_settings: '房间设置', steam_settings: 'Steam 群组设置', token: '检查令牌', world_settings: '世界设置', game_update: '管理游戏服务端',
        mods: '房间模组', mod_diagnostics: '检查模组', logs: '查看日志', runtime: '查看运行控制', topology: '查看运行位置'
      },
      errors: {
        moved: '开服检查中的世界已找不到，或运行位置发生变化。请重新选择房间并检查。',
        installationMissing: '找不到开服检查中的游戏安装，请重新检查世界的运行位置。',
        unavailable: '找不到这个房间，或当前面板版本暂不支持开服检查。请刷新房间列表并检查面板版本。',
        forbidden: '当前账号没有使用这项功能的权限。', limited: '操作太频繁，请稍后再试。',
        failed: '暂时拿不到完整的检查结果，请稍后重试。', invite: '没能确认验证码是否生成，请重新检查后再试。',
        replaced: '原验证码已失效。请使用最近生成的验证码，或重新生成。', worldLimit: '超过 16 个世界的房间暂不支持好友试连。',
        member: '请在管理中心邀请朋友试连。',
        expired: '验证码已过期。可以重新检查结果，或生成新的验证码。'
      },
      invite: '邀请好友验证', newCode: '更换验证码', replace: '生成新验证码后，原来的验证码将失效。', copy: '复制验证说明', expires: '{time} 前有效', sending: '正在生成验证码…',
      instructions: '请使用外部网络进入这个房间，在游戏公屏单独发送 {code}',
      verify: '验证码有效期 10 分钟。朋友发送后，点击「重新检查」查看结果。确认收到消息也无法判断朋友使用的网络。'
    }
  },
  'en-US': {
    roomReadiness: {
      title: 'Room check', currentHost: 'View current host', imported: 'Imported “{name}”', importHint: 'Check the room token, ports and mods before you start the room.',
      loading: 'Checking the room and its worlds. The game will keep running.', retry: 'Check again', checkedAt: 'Checked {time}', observedAt: 'Recorded {time}',
      passed: 'Passed checks ({count})', port: 'Port {port}', machine: 'Host {target}',
      summary: { pass: 'No issues found in this check', fail: 'Some issues need attention', warning: 'Review these settings and conditions', unknown: 'Some checks are inconclusive' },
      status: { pass: 'Passed', fail: 'Fix needed', warning: 'Review', unknown: 'Unconfirmed' },
      actions: {
        room_settings: 'Room settings', steam_settings: 'Steam group settings', token: 'Check token', world_settings: 'World settings', game_update: 'Manage game server',
        mods: 'Room mods', mod_diagnostics: 'Check mods', logs: 'View logs', runtime: 'Open room controls', topology: 'View placement'
      },
      errors: {
        moved: 'The checked world is missing or has moved. Select the room again and repeat the check.',
        installationMissing: 'The checked game installation was not found. Check where the world runs and try again.',
        unavailable: 'The room may no longer exist or the panel may need an update. Refresh the room list and check the panel version.',
        forbidden: 'Your account lacks permission for this action.', limited: 'Too many requests. Try again later.',
        failed: 'The check could not finish. Try again later.', invite: 'Could not confirm whether the code was created. Check the room again before retrying.',
        replaced: 'That code is no longer valid. Use the latest code or create a new one.', worldLimit: 'Friend tests support up to 16 worlds per room.',
        member: 'Ask a friend to test from the central panel.',
        expired: 'The code expired. Check the result or request a new code.'
      },
      invite: 'Ask a friend to test', newCode: 'Replace code', replace: 'A new code replaces any previous code for this room.', copy: 'Copy instructions', expires: 'Valid until {time}', sending: 'Creating code…',
      instructions: 'Please join the room from a different network and send this code by itself in public game chat: {code}',
      verify: 'The code expires in 10 minutes. After your friend sends it, select “Check again”. A chat message cannot identify the network they used.'
    }
  }
}

// Server explanations are currently in Chinese. Describe only what the
// stable check code and status establish for other locales.
export const englishChecks = {
  installation: {
    title: 'Game installation', pass: 'Game server files were found.', fail: 'Check the installation directory and verify the game files.',
    warning: 'The installation needs attention. Review the server details.', unknown: 'Check that the host is reachable and the game is installed.'
  },
  version: {
    title: 'Game version', pass: 'The installed version matches the known stable release.', warning: 'A newer stable version is available. Schedule a game update.',
    unknown: 'The version comparison is unavailable. Check for updates again.'
  },
  token: {
    title: 'Room token', pass: 'A Klei token has been entered.', fail: 'Add a valid Klei token to host online.',
    warning: 'This offline room has no token. Add a token before hosting online.', unknown: 'Check whether a Klei token is configured.'
  },
  authentication: {
    title: 'Online registration', pass: 'The latest startup log shows successful registration.', fail: 'Registration failed. Check the Klei token and the startup log.',
    unknown: 'The latest startup log has yet to confirm registration. Check the log after the main world starts.'
  },
  visibility: {
    title: 'Room visibility', pass: 'The room settings allow online discovery.', warning: 'Check offline mode, LAN restrictions and Steam group access.',
    unknown: 'The panel could not confirm who can find this room.'
  },
  world: {
    title: 'World status', pass: 'The world is running.', fail: 'Check whether a main world exists and review its latest startup log.',
    warning: 'Review the world status and the latest log before taking action.', unknown: 'Wait for startup to finish and check the host connection.'
  },
  placement: { title: 'Game host', unknown: 'Check the host connection and world placement, then try again.' },
  ports: {
    title: 'Game ports', pass: 'No issues found in the ports checked.', fail: 'Check for invalid or conflicting ports in world and room settings.',
    warning: 'Check the host port settings.', unknown: 'The panel could not verify all ports.'
  },
  shard_link: {
    title: 'World connections', pass: 'No issues found in the world links checked.', fail: 'Check the connection to the main world and its port.',
    warning: 'Review the connections between the worlds.', unknown: 'Check the world logs after all worlds have started.'
  },
  mods: {
    title: 'Enabled mods', pass: 'No known issues found with enabled mods.', fail: 'Check for missing downloads, unreadable files or incompatible mods.',
    warning: 'Check whether all required mods are enabled.', unknown: 'The panel could not confirm the enabled mods and their files.'
  },
  player_join: {
    title: 'Player joins', pass: 'A player authenticated after startup. They may have joined from the local network.',
    unknown: 'No confirmed player joins were found in the logs checked.'
  },
  limit: { title: 'Check coverage', unknown: 'Only the first 16 worlds were checked.' },
  external: {
    title: 'Joining from another network', pass: 'The game received the test message. Its network of origin is unknown.',
    unknown: 'Ask a friend to join from another network and send a test code in game chat.'
  },
  other: { title: 'Room check', message: 'Review the room settings and logs for details.' }
}

const englishReasons = {
  save_write_failed: 'The world is running, but the last save failed. Progress could be lost. Check free disk space and write access to the save folder.',
  backup_not_resumed: 'The world is running, but play may not have resumed after backup. Check whether players can continue before restarting.',
  stopped: 'The world is stopped. Start it to let players join.',
  klei_connection_failed: 'The server could not reach Klei. Check its network connection, DNS and proxy settings.',
  world_limit: roomReadinessMessages['en-US'].roomReadiness.errors.worldLimit,
  member_read_only: roomReadinessMessages['en-US'].roomReadiness.errors.member
}

export function describeEnglishCheck(item) {
  const details = Object.hasOwn(englishChecks, item.code) ? englishChecks[item.code] : englishChecks.other
  const message = Object.hasOwn(englishReasons, item.reason) ? englishReasons[item.reason] : details[item.status] || englishChecks.other.message
  return { ...item, title: details.title, message, advice: '' }
}
