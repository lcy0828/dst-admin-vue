export const roomRuntimeProtectionMessages = {
  'zh-CN': {
    title: '房间运行保护', help: '开关只影响当前房间，修改后自动保存。', refresh: '刷新状态',
    autoRecover: '意外退出后自动启动', autoRecoverHint: '确认世界异常退出后最多尝试 3 次。手动停服后不会自动启动。',
    restoreOnBoot: '机器重启后恢复开服', restoreOnBootHint: '只启动重启前正在运行的世界。原本已停止的世界保持停止。',
    alerts: '异常提醒', alertsHint: '世界无响应时只提醒。空间或内存不足、备份或更新异常也会提醒。仅在确认有世界运行且未暂停时检查备份是否逾期。',
    channels: '设置通知渠道', subscription: '接收外部通知时，请在通知渠道中勾选“运行异常与恢复”。',
    loading: '正在读取运行保护设置…', saved: '运行保护设置已保存',
    changed: '设置已在别处更改，本次修改未保存。请核对最新开关后再操作。',
    lastKnown: '暂时无法刷新，以下为上次检查结果。',
    unsupported: '当前服务暂不支持运行保护，请更新面板后重试。',
    loadFailed: '未能读取运行保护设置，请刷新重试。', saveFailed: '未能确认保存结果，请刷新状态后再修改。',
    states: {
      idle: '待命', watching: '守护中', pending: '等待启动', recovering: '正在恢复',
      recovered: '已恢复', blocked: '恢复受阻', exhausted: '已停止重试', unknown: '状态待确认'
    },
    reasons: {
      unexpected_exit: '世界意外退出。', host_reboot: '机器已重启。', start_failed: '上次启动失败，请查看游戏日志。',
      attempts_exhausted: '已达到尝试上限，请排查问题后手动启动。', uncertain: '启动结果待确认，请先核对世界状态。',
      interrupted: '恢复中断，请检查世界状态。', placement_changed: '运行位置发生变化，请检查运行机器。',
      capacity: '机器可用资源不足，请检查负载和内存。', dependency: '请先检查主世界的运行状态。'
    },
    alertsActive: '待处理的提醒', notices: {
      disk_low: '存档盘剩余空间不足。', memory_low: '可用内存不足。', backup_overdue: '备份已逾期。', backup_missed: '计划备份未按时完成。',
      game_update_failed: '游戏更新失败。', mod_update_failed: '模组更新失败。', collection_failed: '游戏数据采集失败。',
      console_unresponsive: '游戏指令未能及时收到结果，请查看游戏日志，避免重复操作。', unresponsive: '世界状态持续异常，请检查游戏日志。', observation_unavailable: '暂时无法确认运行状态。', unknown: '请检查运行情况。'
    },
    attempts: '已尝试 {count} / 3 次', incident: '最近异常 {time}', next: '下次尝试 {time}', since: '自 {time} 起',
    reset: '手动启动或停止世界后，尝试次数会清零。', firstError: '查看最早的报错', worldFallback: '未命名世界',
    attention: '运行保护提醒', more: '另有 {count} 条', details: '查看运行保护'
  },
  'en-US': {
    title: 'Room protection', help: 'Changes are saved automatically for this room only.', refresh: 'Refresh status',
    autoRecover: 'Restart after a crash', autoRecoverHint: 'Try up to three times after a confirmed crash. Manually stopped worlds stay stopped.',
    restoreOnBoot: 'Resume after a reboot', restoreOnBootHint: 'Start only the worlds that were running before the machine rebooted.',
    alerts: 'Issue alerts', alertsHint: 'Get alerts for low disk space or memory, backup and update issues, or unresponsive worlds. Unresponsive worlds get an alert only. Backup checks require at least one world known to be running and unpaused.',
    channels: 'Set up notifications', subscription: 'To receive external alerts, select “Runtime issues and recovery” in your notification channel.',
    loading: 'Loading room protection…', saved: 'Room protection saved',
    changed: 'The settings changed elsewhere. Your change was not saved. Review the latest switches before trying again.',
    lastKnown: 'Could not refresh. Showing the previous check.',
    unsupported: 'This server does not support room protection yet. Update the panel and try again.',
    loadFailed: 'Could not load room protection. Refresh to try again.', saveFailed: 'Could not confirm the change. Refresh before making further changes.',
    states: {
      idle: 'Idle', watching: 'Watching', pending: 'Waiting to start', recovering: 'Recovering',
      recovered: 'Recovered', blocked: 'Recovery blocked', exhausted: 'Retries stopped', unknown: 'Status unknown'
    },
    reasons: {
      unexpected_exit: 'The world exited unexpectedly.', host_reboot: 'The machine rebooted.', start_failed: 'The last start failed. Check the game logs.',
      attempts_exhausted: 'Retry limit reached. Resolve the issue and start this world manually.', uncertain: 'Check the world status before trying to start it again.',
      interrupted: 'Recovery was interrupted. Check the world status.', placement_changed: 'The world moved. Check its host.',
      capacity: 'Insufficient resources. Check CPU load and memory.', dependency: 'Check that the primary world is running.'
    },
    alertsActive: 'Open alerts', notices: {
      disk_low: 'Low disk space on the save drive.', memory_low: 'Low available memory.', backup_overdue: 'A backup is overdue.', backup_missed: 'A scheduled backup did not finish on time.',
      game_update_failed: 'Game update failed.', mod_update_failed: 'Mod update failed.', collection_failed: 'Game data collection failed.',
      console_unresponsive: 'The game did not respond in time. Check the game log before repeating a command.', unresponsive: 'World status is abnormal. Check the game logs.', observation_unavailable: 'Unable to verify the world status.', unknown: 'Check the room status.'
    },
    attempts: '{count} of 3 attempts used', incident: 'Last incident {time}', next: 'Next attempt {time}', since: 'Since {time}',
    reset: 'Starting or stopping a world manually resets its attempt count.', firstError: 'Show first error', worldFallback: 'Unnamed world',
    attention: 'Room protection alert', more: '{count} more', details: 'View room protection'
  }
}
