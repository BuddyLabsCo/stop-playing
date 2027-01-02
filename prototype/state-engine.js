// THROWAWAY PROTOTYPE v4 — Complete Pure Domain State Model & Engine
// Covers ALL MVP flows from Cold Launch -> Onboarding -> Setup -> Rules -> Pairing ->
// Supervision -> Overlay -> Ads -> Calls -> Every Error & Edge State (Issue #11).

(function (global) {
  'use strict';

  const WHEEL_TIERS = [
    { seconds: 50, prob: 24, angle: 86.4, color: '#FF7A2F' },
    { seconds: 60, prob: 20, angle: 72.0, color: '#FFB84D' },
    { seconds: 90, prob: 16, angle: 57.6, color: '#3BB273' },
    { seconds: 120, prob: 13, angle: 46.8, color: '#4D9DE0' },
    { seconds: 150, prob: 10, angle: 36.0, color: '#E15554' },
    { seconds: 180, prob: 7, angle: 25.2, color: '#9B5DE5' },
    { seconds: 210, prob: 5, angle: 18.0, color: '#F15BB5' },
    { seconds: 240, prob: 3, angle: 10.8, color: '#00BBF9' },
    { seconds: 300, prob: 2, angle: 7.2, color: '#2B2D42' }
  ];

  const TRIGGER_REASON_LABELS = {
    app_quota: '应用每日额度已用尽',
    group_quota: '分组共享额度已用尽',
    blocked_window: '当前处于禁用时段',
    outside_allowed_window: '当前不在可用时段内',
    all_day_blocked: '已设为全天禁用'
  };

  // Non-system third-party installed apps available to add to blacklist (system apps excluded)
  const INSTALLED_APP_CATALOG = [
    { id: 'kuaishou', name: '快手', packageName: 'com.smile.gifmaker', icon: '🎬', color: '#FF4906', recentUsageMinutes: 380 },
    { id: 'genshin', name: '原神', packageName: 'com.miHoYo.Yuanshen', icon: '✨', color: '#4F6DF5', recentUsageMinutes: 315 },
    { id: 'instagram', name: 'Instagram', packageName: 'com.instagram.android', icon: '📸', color: '#E1306C', recentUsageMinutes: 240 },
    { id: 'weibo', name: '微博', packageName: 'com.sina.weibo', icon: '👁️', color: '#E6162D', recentUsageMinutes: 185 },
    { id: 'taobao', name: '淘宝', packageName: 'com.taobao.taobao', icon: '🛍️', color: '#FF5000', recentUsageMinutes: 130 },
    { id: 'tieba', name: '百度贴吧', packageName: 'com.baidu.tieba', icon: '🐾', color: '#3385FF', recentUsageMinutes: 95 },
    { id: 'zhihu', name: '知乎', packageName: 'com.zhihu.android', icon: '🔵', color: '#0066FF', recentUsageMinutes: 60 },
    { id: 'discord', name: 'Discord', packageName: 'com.discord', icon: '🎮', color: '#5865F2', recentUsageMinutes: 35 }
  ];

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function formatDuration(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    const m = Math.floor(s / 60);
    const r = s % 60;
    if (m === 0) return `${r} 秒`;
    if (r === 0) return `${m} 分钟`;
    return `${m} 分 ${r} 秒`;
  }

  function formatClock(tsMs) {
    const d = new Date(tsMs);
    return [d.getHours(), d.getMinutes(), d.getSeconds()]
      .map((v) => String(v).padStart(2, '0'))
      .join(':');
  }

  function formatIsoOffset(tsMs) {
    const d = new Date(tsMs);
    const y = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const da = String(d.getDate()).padStart(2, '0');
    return `${y}-${mo}-${da}T${formatClock(tsMs)}+08:00`;
  }

  function drawWheelTier(forceSeconds) {
    if (forceSeconds) {
      const found = WHEEL_TIERS.find((t) => t.seconds === forceSeconds);
      if (found) return found;
    }
    const r = Math.random() * 100;
    let acc = 0;
    for (const tier of WHEEL_TIERS) {
      acc += tier.prob;
      if (r <= acc) return tier;
    }
    return WHEEL_TIERS[0];
  }

  function getTierMidAngle(seconds) {
    let acc = 0;
    for (const tier of WHEEL_TIERS) {
      if (tier.seconds === seconds) return acc + tier.angle / 2;
      acc += tier.angle;
    }
    return 0;
  }

  function createInitialApps() {
    return {
      douyin: {
        id: 'douyin',
        name: '抖音',
        packageName: 'com.ss.android.ugc.aweme',
        icon: '🎵',
        color: '#18181B',
        dailyQuota: { enabled: true, minutes: 30, effectiveMinutes: 30, pendingMidnightMinutes: null },
        usedMinutesToday: 30,
        pendingDeleteAtMidnight: false,
        schedule: {
          enabled: true,
          mode: 'block',
          windows: [{ weekdays: [1, 2, 3, 4, 5], start: '22:00', end: '08:00', next_day: true }]
        }
      },
      bilibili: {
        id: 'bilibili',
        name: '哔哩哔哩',
        packageName: 'tv.danmaku.bili',
        icon: '📺',
        color: '#FB7299',
        dailyQuota: { enabled: true, minutes: 60, effectiveMinutes: 45, pendingMidnightMinutes: 60 },
        usedMinutesToday: 18,
        pendingDeleteAtMidnight: false,
        schedule: { enabled: false, mode: 'block', windows: [] }
      },
      youtube: {
        id: 'youtube',
        name: 'YouTube',
        packageName: 'com.google.android.youtube',
        icon: '▶️',
        color: '#DC2626',
        dailyQuota: { enabled: false, minutes: 20, effectiveMinutes: 20, pendingMidnightMinutes: null },
        usedMinutesToday: 12,
        pendingDeleteAtMidnight: false,
        schedule: {
          enabled: true,
          mode: 'allow',
          windows: [
            { weekdays: [1, 2, 3, 4, 5, 6, 7], start: '12:00', end: '13:30', next_day: false },
            { weekdays: [1, 2, 3, 4, 5, 6, 7], start: '19:00', end: '20:00', next_day: false }
          ]
        }
      },
      wzry: {
        id: 'wzry',
        name: '王者荣耀',
        packageName: 'com.tencent.tmgp.sgame',
        icon: '⚔️',
        color: '#D97706',
        dailyQuota: { enabled: false, minutes: 30, effectiveMinutes: 30, pendingMidnightMinutes: null },
        usedMinutesToday: 0,
        pendingDeleteAtMidnight: false,
        schedule: {
          enabled: true,
          mode: 'block',
          windows: [{ weekdays: [1, 2, 3, 4, 5, 6, 7], start: '00:00', end: '00:00', next_day: true, mode: 'all_day_blocked' }]
        }
      },
      wechat: {
        id: 'wechat',
        name: '微信',
        packageName: 'com.tencent.mm',
        icon: '💬',
        color: '#07C160',
        dailyQuota: { enabled: false, minutes: 60, effectiveMinutes: 60, pendingMidnightMinutes: null },
        usedMinutesToday: 24,
        pendingDeleteAtMidnight: false,
        schedule: {
          enabled: true,
          mode: 'block',
          windows: [{ weekdays: [1, 2, 3, 4, 5, 6, 7], start: '23:00', end: '07:00', next_day: true }]
        },
        forceBlockedWindowNow: true
      },
      xiaohongshu: {
        id: 'xiaohongshu',
        name: '小红书',
        packageName: 'com.xingin.xhs',
        icon: '📕',
        color: '#FF2442',
        dailyQuota: { enabled: false, minutes: 30, effectiveMinutes: 30, pendingMidnightMinutes: null },
        usedMinutesToday: 12,
        pendingDeleteAtMidnight: false,
        schedule: { enabled: false, mode: 'block', windows: [] }
      }
    };
  }

  function createInitialGroups() {
    return {
      grp_a: {
        id: 'grp_a',
        localName: '刷视频黑洞',
        groupCode: 'A',
        members: ['douyin', 'bilibili', 'xiaohongshu'],
        dailyQuota: { enabled: true, minutes: 60, effectiveMinutes: 60, pendingMidnightMinutes: null },
        usedMinutesToday: 60,
        pendingDeleteAtMidnight: false,
        schedule: {
          enabled: true,
          mode: 'block',
          windows: [{ weekdays: [1, 2, 3, 4, 5], start: '22:00', end: '08:00', next_day: true }]
        }
      },
      grp_b: {
        id: 'grp_b',
        localName: '深夜诱惑',
        groupCode: 'B',
        members: ['douyin', 'youtube'],
        dailyQuota: { enabled: true, minutes: 40, effectiveMinutes: 40, pendingMidnightMinutes: null },
        usedMinutesToday: 25,
        pendingDeleteAtMidnight: false,
        schedule: {
          enabled: true,
          mode: 'allow',
          windows: [{ weekdays: [6, 7], start: '14:00', end: '18:00', next_day: false }]
        }
      },
      grp_c: {
        id: 'grp_c',
        localName: '学习清净',
        groupCode: 'C',
        members: ['wzry'],
        dailyQuota: { enabled: false, minutes: 30, effectiveMinutes: 30, pendingMidnightMinutes: null },
        usedMinutesToday: 0,
        pendingDeleteAtMidnight: true,
        schedule: {
          enabled: true,
          mode: 'block',
          windows: [{ weekdays: [1, 2, 3, 4, 5], start: '00:00', end: '00:00', next_day: true, mode: 'all_day_blocked' }]
        }
      }
    };
  }

  function snapshotRules(apps, groups) {
    const appSnap = {};
    for (const [id, app] of Object.entries(apps)) {
      if (app.pendingDeleteAtMidnight) continue;
      appSnap[id] = {
        name: app.name,
        icon: app.icon,
        dailyQuota: { enabled: app.dailyQuota.enabled, minutes: app.dailyQuota.minutes },
        schedule: deepClone(app.schedule)
      };
    }
    const grpSnap = {};
    for (const [id, g] of Object.entries(groups)) {
      if (g.pendingDeleteAtMidnight) continue;
      grpSnap[id] = {
        groupCode: g.groupCode,
        members: [...g.members].sort(),
        dailyQuota: { enabled: g.dailyQuota.enabled, minutes: g.dailyQuota.minutes },
        schedule: deepClone(g.schedule)
      };
    }
    return { apps: appSnap, groups: grpSnap };
  }

  function equalJson(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function computeRuleChanges(baseline, current, seqStart) {
    let seq = seqStart || 1;
    const changes = [];
    const nextId = () => `chg_${seq++}`;

    const allAppIds = new Set([...Object.keys(baseline.apps), ...Object.keys(current.apps)]);
    for (const appId of allAppIds) {
      const prev = baseline.apps[appId];
      const curr = current.apps[appId];
      const appObj = { name: (curr || prev).name, icon_png_base64: null };

      if (!prev && curr) {
        if (curr.dailyQuota.enabled) {
          changes.push({ change_id: nextId(), target: { app: appObj }, kind: 'daily_quota', before: null, after: deepClone(curr.dailyQuota) });
        }
        if (curr.schedule.enabled) {
          changes.push({ change_id: nextId(), target: { app: appObj }, kind: 'schedule', before: null, after: deepClone(curr.schedule) });
        }
        continue;
      }
      if (prev && !curr) {
        changes.push({ change_id: nextId(), target: { app: appObj }, kind: 'daily_quota', before: deepClone(prev.dailyQuota), after: null });
        continue;
      }
      if (!equalJson(prev.dailyQuota, curr.dailyQuota)) {
        changes.push({ change_id: nextId(), target: { app: appObj }, kind: 'daily_quota', before: deepClone(prev.dailyQuota), after: deepClone(curr.dailyQuota) });
      }
      if (!equalJson(prev.schedule, curr.schedule)) {
        changes.push({ change_id: nextId(), target: { app: appObj }, kind: 'schedule', before: deepClone(prev.schedule), after: deepClone(curr.schedule) });
      }
    }

    const allGroupIds = new Set([...Object.keys(baseline.groups), ...Object.keys(current.groups)]);
    for (const gId of allGroupIds) {
      const prev = baseline.groups[gId];
      const curr = current.groups[gId];

      if (!prev && curr) {
        const rules = [{ kind: 'daily_quota', value: deepClone(curr.dailyQuota) }];
        if (curr.schedule.enabled) rules.push({ kind: 'schedule', value: deepClone(curr.schedule) });
        changes.push({ change_id: nextId(), target: { group_code: curr.groupCode, member_count: curr.members.length }, kind: 'group', before: null, after: { rules } });
        continue;
      }
      if (prev && !curr) {
        const rules = [{ kind: 'daily_quota', value: deepClone(prev.dailyQuota) }];
        if (prev.schedule.enabled) rules.push({ kind: 'schedule', value: deepClone(prev.schedule) });
        changes.push({ change_id: nextId(), target: { group_code: prev.groupCode, member_count: prev.members.length }, kind: 'group', before: { rules }, after: null });
        continue;
      }
      if (!equalJson(prev.dailyQuota, curr.dailyQuota)) {
        changes.push({ change_id: nextId(), target: { group_code: curr.groupCode, member_count: curr.members.length }, kind: 'daily_quota', before: deepClone(prev.dailyQuota), after: deepClone(curr.dailyQuota) });
      }
      if (!equalJson(prev.schedule, curr.schedule)) {
        changes.push({ change_id: nextId(), target: { group_code: curr.groupCode, member_count: curr.members.length }, kind: 'schedule', before: deepClone(prev.schedule), after: deepClone(curr.schedule) });
      }
      const prevSet = new Set(prev.members);
      const currSet = new Set(curr.members);
      const allMembers = new Set([...prev.members, ...curr.members]);
      for (const mId of allMembers) {
        const had = prevSet.has(mId);
        const has = currSet.has(mId);
        if (had !== has) {
          const appInfo = current.apps[mId] || baseline.apps[mId] || { name: mId };
          changes.push({
            change_id: nextId(),
            target: { group_code: curr.groupCode, member_count: curr.members.length },
            kind: 'membership',
            member: { name: appInfo.name, icon_png_base64: null },
            before: had,
            after: has
          });
        }
      }
    }
    return changes;
  }

  function evaluateAppTriggers(state, appId) {
    const app = state.apps[appId];
    if (!app) return [];
    const reasons = [];
    if (app.dailyQuota.enabled && app.usedMinutesToday >= app.dailyQuota.effectiveMinutes) {
      reasons.push('app_quota');
    }
    if (app.schedule.enabled) {
      const win = app.schedule.windows[0];
      if (win && win.mode === 'all_day_blocked') {
        reasons.push('all_day_blocked');
      } else if (app.schedule.mode === 'block' && (app.forceBlockedWindowNow || state.simulatedNightWindow)) {
        reasons.push('blocked_window');
      } else if (app.schedule.mode === 'allow' && state.simulatedOutsideAllow) {
        reasons.push('outside_allowed_window');
      }
    }
    for (const grp of Object.values(state.groups)) {
      if (!grp.members.includes(appId)) continue;
      if (grp.dailyQuota.enabled && grp.usedMinutesToday >= grp.dailyQuota.effectiveMinutes) {
        if (!reasons.includes('group_quota')) reasons.push('group_quota');
      }
      if (grp.schedule.enabled && grp.schedule.mode === 'block' && state.simulatedNightWindow) {
        if (!reasons.includes('blocked_window')) reasons.push('blocked_window');
      }
    }
    return reasons;
  }

  function createSupervisedHeartbeatsXiaoyu(nowMs) {
    const hour = 3600 * 1000;
    return [
      {
        // 1. 正常 + 多项规则变更（额度放宽 + 分组成员移出 + 跨天禁用时段修改）+ 广告放行
        heartbeat_id: 'hb_209',
        received_at: formatIsoOffset(nowMs - 18 * 60 * 1000),
        sent_at: formatIsoOffset(nowMs - 18 * 60 * 1000 - 2000),
        after_current_pairing: true,
        accessibility_enabled: true,
        battery_optimization_ignored: true,
        background_restricted: false,
        last_intervention_at: formatIsoOffset(nowMs - 32 * 60 * 1000),
        last_intervention_result: 'success',
        last_intervention_error: null,
        rule_changes: [
          {
            change_id: 'chg_95',
            target: { app: { name: '抖音', icon: '🎵', icon_png_base64: null } },
            kind: 'daily_quota',
            before: { enabled: true, minutes: 30 },
            after: { enabled: true, minutes: 90 }
          },
          {
            change_id: 'chg_96',
            target: { group_code: 'A', member_count: 2 },
            kind: 'membership',
            member: { name: '小红书', icon: '📕', icon_png_base64: null },
            before: true,
            after: false
          },
          {
            change_id: 'chg_97',
            target: { app: { name: '微信', icon: '💬', icon_png_base64: null } },
            kind: 'schedule',
            before: { enabled: true, mode: 'block', windows: [{ weekdays: [1, 2, 3, 4, 5], start: '22:00', end: '08:00', next_day: true }] },
            after: { enabled: true, mode: 'block', windows: [{ weekdays: [1, 2, 3, 4, 5], start: '23:00', end: '08:00', next_day: true }] }
          }
        ],
        ad_grants: [
          {
            grant_id: 'grant_55',
            app: { name: '抖音', icon: '🎵', icon_png_base64: null },
            started_at: formatIsoOffset(nowMs - 31 * 60 * 1000),
            duration_seconds: 120,
            trigger_reasons: ['app_quota'],
            daily_count: 3
          }
        ]
      },
      {
        // 2. 多项配置前提异常（无障碍关闭 + 电池优化未放行 + 后台受限）+ 规则收紧 & 新增全天禁用
        heartbeat_id: 'hb_208',
        received_at: formatIsoOffset(nowMs - hour - 12 * 60 * 1000),
        sent_at: formatIsoOffset(nowMs - hour - 12 * 60 * 1000 - 2000),
        after_current_pairing: true,
        accessibility_enabled: false,
        battery_optimization_ignored: false,
        background_restricted: true,
        last_intervention_at: formatIsoOffset(nowMs - hour - 45 * 60 * 1000),
        last_intervention_result: 'success',
        last_intervention_error: null,
        rule_changes: [
          {
            change_id: 'chg_92',
            target: { app: { name: '哔哩哔哩', icon: '📺', icon_png_base64: null } },
            kind: 'daily_quota',
            before: { enabled: true, minutes: 45 },
            after: { enabled: true, minutes: 20 }
          },
          {
            change_id: 'chg_93',
            target: { app: { name: '王者荣耀', icon: '⚔️', icon_png_base64: null } },
            kind: 'schedule',
            before: null,
            after: { enabled: true, mode: 'block', windows: [{ weekdays: [1, 2, 3, 4, 5, 6, 7], start: '00:00', end: '00:00', next_day: true, mode: 'all_day_blocked' }] }
          }
        ],
        ad_grants: []
      },
      {
        // 3. 遮罩 3 次尝试均失败（overlay_attach_failed）+ 分组共享额度变更 & 成员加入
        heartbeat_id: 'hb_207',
        received_at: formatIsoOffset(nowMs - 2 * hour - 10 * 60 * 1000),
        sent_at: formatIsoOffset(nowMs - 2 * hour - 10 * 60 * 1000 - 2000),
        after_current_pairing: true,
        accessibility_enabled: true,
        battery_optimization_ignored: true,
        background_restricted: false,
        last_intervention_at: formatIsoOffset(nowMs - 2 * hour - 20 * 60 * 1000),
        last_intervention_result: 'failed',
        last_intervention_error: 'overlay_attach_failed',
        rule_changes: [
          {
            change_id: 'chg_90',
            target: { group_code: 'B', member_count: 2 },
            kind: 'daily_quota',
            before: { enabled: true, minutes: 40 },
            after: { enabled: true, minutes: 60 }
          },
          {
            change_id: 'chg_91',
            target: { group_code: 'B', member_count: 2 },
            kind: 'membership',
            member: { name: 'YouTube', icon: '▶️', icon_png_base64: null },
            before: false,
            after: true
          }
        ],
        ad_grants: []
      },
      {
        // 4. 单条心跳携带多条广告放行记录（不同触发原因 + 图标缺失回退默认图标）
        heartbeat_id: 'hb_206',
        received_at: formatIsoOffset(nowMs - 3 * hour - 5 * 60 * 1000),
        sent_at: formatIsoOffset(nowMs - 3 * hour - 5 * 60 * 1000 - 2000),
        after_current_pairing: true,
        accessibility_enabled: true,
        battery_optimization_ignored: true,
        background_restricted: false,
        last_intervention_at: formatIsoOffset(nowMs - 3 * hour - 15 * 60 * 1000),
        last_intervention_result: 'success',
        last_intervention_error: null,
        rule_changes: [],
        ad_grants: [
          {
            grant_id: 'grant_53',
            app: { name: '抖音', icon: '🎵', icon_png_base64: null },
            started_at: formatIsoOffset(nowMs - 3 * hour - 30 * 60 * 1000),
            duration_seconds: 50,
            trigger_reasons: ['group_quota'],
            daily_count: 1
          },
          {
            grant_id: 'grant_54',
            app: { name: 'YouTube', icon: null, icon_png_base64: null },
            started_at: formatIsoOffset(nowMs - 3 * hour - 14 * 60 * 1000),
            duration_seconds: 180,
            trigger_reasons: ['outside_allowed_window'],
            daily_count: 2
          }
        ]
      },
      {
        // 5. 新增分组 + 删除分组 + 停用规则
        heartbeat_id: 'hb_205',
        received_at: formatIsoOffset(nowMs - 4 * hour - 8 * 60 * 1000),
        sent_at: formatIsoOffset(nowMs - 4 * hour - 8 * 60 * 1000 - 2000),
        after_current_pairing: true,
        accessibility_enabled: true,
        battery_optimization_ignored: true,
        background_restricted: false,
        last_intervention_at: formatIsoOffset(nowMs - 4 * hour - 40 * 60 * 1000),
        last_intervention_result: 'success',
        last_intervention_error: null,
        rule_changes: [
          {
            change_id: 'chg_85',
            target: { group_code: 'C', member_count: 1 },
            kind: 'group',
            before: null,
            after: { rules: [{ kind: 'schedule', value: { enabled: true, mode: 'block', windows: [{ weekdays: [1, 2, 3, 4, 5], start: '00:00', end: '00:00', next_day: true, mode: 'all_day_blocked' }] } }] }
          },
          {
            change_id: 'chg_86',
            target: { group_code: 'D', member_count: 3 },
            kind: 'group',
            before: { rules: [{ kind: 'daily_quota', value: { enabled: true, minutes: 60 } }] },
            after: null
          },
          {
            change_id: 'chg_87',
            target: { app: { name: '小红书', icon: '📕', icon_png_base64: null } },
            kind: 'daily_quota',
            before: { enabled: true, minutes: 30 },
            after: { enabled: false, minutes: 30 }
          }
        ],
        ad_grants: []
      },
      {
        // 6. 平稳心跳（无变更、无放行、首次干扰前 last_intervention 为 null）
        heartbeat_id: 'hb_204',
        received_at: formatIsoOffset(nowMs - 5 * hour - 15 * 60 * 1000),
        sent_at: formatIsoOffset(nowMs - 5 * hour - 15 * 60 * 1000 - 3000),
        after_current_pairing: true,
        accessibility_enabled: true,
        battery_optimization_ignored: true,
        background_restricted: false,
        last_intervention_at: null,
        last_intervention_result: null,
        last_intervention_error: null,
        rule_changes: [],
        ad_grants: []
      },
      {
        // 7. 配对前历史心跳（可查阅，不发通知）
        heartbeat_id: 'hb_203',
        received_at: formatIsoOffset(nowMs - 6 * hour),
        sent_at: formatIsoOffset(nowMs - 6 * hour - 2000),
        after_current_pairing: false,
        accessibility_enabled: true,
        battery_optimization_ignored: false,
        background_restricted: false,
        last_intervention_at: formatIsoOffset(nowMs - 6 * hour - 25 * 60 * 1000),
        last_intervention_result: 'success',
        last_intervention_error: null,
        rule_changes: [
          {
            change_id: 'chg_70',
            target: { group_code: 'A', member_count: 3 },
            kind: 'daily_quota',
            before: { enabled: true, minutes: 60 },
            after: { enabled: true, minutes: 90 }
          }
        ],
        ad_grants: [
          {
            grant_id: 'grant_44',
            app: { name: '哔哩哔哩', icon: '📺', icon_png_base64: null },
            started_at: formatIsoOffset(nowMs - 6 * hour - 24 * 60 * 1000),
            duration_seconds: 90,
            trigger_reasons: ['blocked_window'],
            daily_count: 1
          }
        ]
      }
    ];
  }

  function createState(profileId) {
    const profile = profileId || 'dual_active';
    const nowMs = Date.now();
    const apps = createInitialApps();
    const groups = createInitialGroups();
    const baseline = snapshotRules(apps, groups);

    const isColdStart = profile === 'cold_launch_a14';
    const isAndroid13 = profile === 'android13_supervisor_only';
    const noAttest = profile === 'no_attestation_a14';
    const netError = profile === 'network_error_a14';
    const firstLaunch = profile === 'first_launch_a14' || isColdStart;
    const isRegisteredOffline = profile === 'registered_offline';

    const attestationStatus = isColdStart
      ? 'checking'
      : noAttest
      ? 'unsupported'
      : netError
      ? 'network_error'
      : 'verified';

    const loggedIn = !noAttest && !netError && !firstLaunch;
    const localSelfDisciplineSupported = !isAndroid13;
    const accessibilityEnabled = localSelfDisciplineSupported && !firstLaunch;
    const batteryOptIgnored = localSelfDisciplineSupported && !firstLaunch;
    const backgroundRestricted = false;

    const mySupervisors = loggedIn && !isAndroid13
      ? [
          {
            pairId: 'pair_sup_me_1',
            displayName: '阿哲',
            name: 'azhe_01',
            avatarUrl: 'casdoor:azhe',
            pairedAt: '昨天 20:15',
            status: 'active'
          }
        ]
      : [];

    const supervisedPeople = loggedIn
      ? [
          {
            pairId: 'pair_me_sup_1',
            displayName: '小鱼',
            name: 'xiaoyu_99',
            avatarUrl: 'casdoor:xiaoyu',
            deviceName: 'Xiaomi 14',
            pairedAt: '今天 08:30',
            status: 'active',
            offlineHoursSimulated: 0.3,
            heartbeats: createSupervisedHeartbeatsXiaoyu(nowMs),
            pendingRequest: {
              requestId: 'req_xy_01',
              appName: '抖音',
              appIcon: '🎵',
              triggerReasons: ['app_quota', 'group_quota'],
              requestedAt: '3 分钟前',
              expiresInMin: 27,
              message: '查一条做饭教程，看完立刻关，绝不连刷！',
              todayAdCount: 3,
              todayAdTotalSeconds: 310,
              status: 'pending',
              handledByOther: null
            }
          },
          {
            pairId: 'pair_me_sup_2',
            displayName: '', // 演示 display name 缺失时回退到 name
            name: 'laozhou',
            avatarUrl: null, // 演示 Casdoor 头像缺失时回退到默认头像
            deviceName: 'OnePlus 12',
            pairedAt: '今天 06:00（已配对 3.5 小时）',
            status: 'active',
            offlineHoursSimulated: 3.5,
            heartbeats: [],
            pendingRequest: null
          }
        ]
      : [];

    return {
      profile,
      nowMs,
      androidApi: isAndroid13 ? 33 : 34,
      localSelfDisciplineSupported,
      deviceOnline: !isRegisteredOffline && !netError,
      attestationStatus, // 'checking' | 'verified' | 'unsupported' | 'network_error'
      serviceFeaturesVisible: attestationStatus === 'verified',
      onboardingStep: isColdStart ? 'splash_check' : null, // null | 'splash_check' | 'privacy_intro' | 'choose_goal' | 'casdoor_login' | 'reinstall_notice'
      loginError: null,
      loggedIn,
      deviceId: loggedIn ? 'dev_me_42' : null,
      account: loggedIn ? { accountId: 'acc_lin', displayName: '林晚', name: 'linwan', avatarUrl: 'casdoor:linwan' } : null,
      notificationPermissionGranted: !firstLaunch,
      notifPermissionPrompted: !firstLaunch,
      installedAppsPermGranted: !firstLaunch,
      usageStatsPermGranted: !firstLaunch,
      usageStatsPromptDismissed: false,

      // Local setup prerequisites
      accessibilityEnabled,
      batteryOptIgnored,
      backgroundRestricted,
      privacyAdConsentAccepted: !isColdStart,

      // Pairing disclosure & code state
      sharingScopeConfirmedVersion: loggedIn ? 1 : 0,
      sharingScopeLatestVersion: 1,
      activePairingCode: null, // { code, expiresInMin, expired }
      pairSubmitError: null,
      pairRateLimitSeconds: 0,
      incomingPairRequest: null, // { requestId, displayName, name, avatar }

      // Dual-role relationships
      mySupervisors,
      supervisedPeople,

      // Local rules & heartbeat baseline
      apps,
      groups,
      nextGroupCodeChar: 'D',
      simulatedNightWindow: false,
      simulatedOutsideAllow: false,
      lastReportedBaseline: deepClone(baseline),
      lastIntervention: {
        at: formatIsoOffset(nowMs - 22 * 60 * 1000),
        result: 'success',
        error: null
      },
      lastHeartbeatUploadError: null,
      pendingAdGrantsToReport: [],
      mySentHeartbeats: [],
      heartbeatSeq: 103,
      changeSeq: 37,
      grantSeq: 18,

      notifications: loggedIn
        ? [
            {
              id: 'ntf_1',
              type: 'rule_change',
              pairId: 'pair_me_sup_1',
              heartbeatId: 'hb_209',
              title: '小鱼修改了 3 项自律规则',
              body: '抖音每日额度 30 → 90 分钟；小红书移出分组 A；微信禁用时段调整',
              time: '18 分钟前',
              unread: true
            },
            {
              id: 'ntf_2',
              type: 'ad_grant',
              pairId: 'pair_me_sup_1',
              heartbeatId: 'hb_209',
              title: '小鱼使用了 1 次广告放行',
              body: '抖音放行 2 分钟（第 3 次）',
              time: '18 分钟前',
              unread: true
            }
          ]
        : [],

      myTempAccess: {
        pendingRequestByApp: {},
        expiredRequestByApp: {},
        pendingApprovalByApp: {},
        obsoleteApprovalByApp: {},
        activeGrantByApp: {},
        unclaimedAdByApp: {},
        todayDateKey: '2027-01-01',
        todayAdCount: 0,
        todayAdTotalSeconds: 0,
        receiptByApp: {},
        crossMidnightDemoNote: null
      },

      phone: {
        selectedAvatarId: isAndroid13 ? 'pair_me_sup_1' : 'ME',
        ruleTab: 'apps',
        focusHeartbeatId: null,
        subView: null,
        subViewParams: {},
        formError: null,
        appSearchQuery: '',
        systemPermDialog: null, // null | 'post_notifications' | 'get_installed_apps' | 'usage_stats'
        foregroundTargetAppId: null,
        overlay: {
          visible: false,
          step: 'caught',
          triggerMode: 'open',
          triggerReasons: [],
          caughtMeme: null,
          brokenMemeFallback: false,
          mutedVolumeDemo: false,
          retrySimBanner: null, // shows 1/3 -> 2/3 -> 3/3 retry status when testing overlay retry/fail
          requestSubmitError: null,
          adConfirmMeme: null,
          adConfirmCopy: '',
          adConfirmNotice: '',
          adRetryCountdown: 0,
          adOutcomeSim: 'server_confirm',
          lateOnRewardAvailable: false,
          wheelSpinning: false,
          wheelAngle: 0,
          wheelResultSeconds: null,
          soundVolume: 0.7,
          lastSoundPlayed: null
        },
        systemCall: {
          state: 'idle',
          caller: '妈妈（138****8820）'
        },
        systemNotification: null
      },

      eventLog: [{ time: formatClock(nowMs), text: `初始化场景：${profile}` }]
    };
  }

  function addLog(state, text) {
    state.eventLog.unshift({ time: formatClock(Date.now()), text });
    if (state.eventLog.length > 50) state.eventLog.length = 50;
  }

  function buildPendingHeartbeatPayload(state) {
    const currentSnap = snapshotRules(state.apps, state.groups);
    const ruleChanges = computeRuleChanges(state.lastReportedBaseline, currentSnap, state.changeSeq);
    return {
      schema_version: 1,
      heartbeat_id: `hb_${state.heartbeatSeq}`,
      device_id: state.deviceId || 'unregistered_local_only',
      sent_at: formatIsoOffset(Date.now()),
      accessibility_enabled: state.accessibilityEnabled,
      battery_optimization_ignored: state.batteryOptIgnored,
      background_restricted: state.backgroundRestricted,
      last_intervention_at: state.lastIntervention.at,
      last_intervention_result: state.lastIntervention.result,
      last_intervention_error: state.lastIntervention.error,
      rule_changes: ruleChanges,
      ad_grants: deepClone(state.pendingAdGrantsToReport)
    };
  }

  function sendMyHeartbeat(state) {
    if (!state.deviceOnline) {
      state.lastHeartbeatUploadError = '当前无网络，心跳未送达（已保留待报广告记录与原基线，联网后自动补报）';
      addLog(state, '心跳上报失败（设备断网）：保留上次基线与待报记录，等待联网补报');
      return null;
    }
    const payload = buildPendingHeartbeatPayload(state);
    state.lastHeartbeatUploadError = null;
    state.mySentHeartbeats.unshift(payload);
    if (state.mySentHeartbeats.length > 50) state.mySentHeartbeats.length = 50;
    state.lastReportedBaseline = snapshotRules(state.apps, state.groups);
    state.changeSeq += payload.rule_changes.length;
    state.pendingAdGrantsToReport = [];
    state.heartbeatSeq += 1;
    addLog(state, `已上报心跳 ${payload.heartbeat_id}（规则变更 ${payload.rule_changes.length} 项，广告放行 ${payload.ad_grants.length} 条）`);
    return payload;
  }

  function setAppDailyQuota(state, appId, newMinutes) {
    const app = state.apps[appId];
    if (!app) return;
    const oldSaved = app.dailyQuota.minutes;
    const isNewRule = !app.dailyQuota.enabled;
    const isLoosening = !isNewRule && newMinutes > app.dailyQuota.effectiveMinutes;
    app.dailyQuota.enabled = true;
    app.dailyQuota.minutes = newMinutes;
    if (isLoosening) {
      app.dailyQuota.pendingMidnightMinutes = newMinutes;
      addLog(state, `修改「${app.name}」额度 ${oldSaved} → ${newMinutes} 分（放宽修改：次日 00:00 生效）`);
    } else {
      app.dailyQuota.effectiveMinutes = newMinutes;
      app.dailyQuota.pendingMidnightMinutes = null;
      addLog(state, `${isNewRule ? '新增' : '收紧'}「${app.name}」额度为 ${newMinutes} 分（立即生效）`);
    }
  }

  function formatWeekdays(days) {
    if (!days || !days.length || days.length === 7) return '每天';
    if (days.join(',') === '1,2,3,4,5') return '工作日';
    if (days.join(',') === '6,7') return '周末';
    const map = ['', '一', '二', '三', '四', '五', '六', '日'];
    return '周' + days.map((d) => map[d] || '').join('、');
  }

  function formatRuleChangeSummary(rc) {
    const appIco = (obj) => (obj && obj.icon ? `${obj.icon} ` : '📱 ');
    const targetName = rc.target.app
      ? `${appIco(rc.target.app)}${rc.target.app.name}`
      : `分组 ${rc.target.group_code}（${rc.target.member_count} 个应用）`;

    const fmtSched = (s) => {
      if (!s || !s.enabled || !s.windows || !s.windows.length) return '停用';
      const w = s.windows[0];
      if (w.mode === 'all_day_blocked') return `${formatWeekdays(w.weekdays)}全天禁用`;
      return `${formatWeekdays(w.weekdays)}${s.mode === 'allow' ? '可用' : '禁用'} ${w.start}–${w.next_day ? '次日 ' : ''}${w.end}`;
    };

    if (rc.kind === 'daily_quota') {
      const label = rc.target.app ? '每日额度' : '每日共享额度';
      if (!rc.before && rc.after) return `${targetName} 新增${label} ${rc.after.minutes} 分钟`;
      if (rc.before && !rc.after) return `${targetName} 删除${label}（原 ${rc.before.minutes} 分钟）`;
      if (rc.before.enabled && !rc.after.enabled) return `${targetName} 停用${label}（原 ${rc.before.minutes} 分钟）`;
      if (!rc.before.enabled && rc.after.enabled) return `${targetName} 启用${label} ${rc.after.minutes} 分钟`;
      return `${targetName} ${label} ${rc.before.minutes} → ${rc.after.minutes} 分钟`;
    }
    if (rc.kind === 'membership') {
      return rc.after
        ? `${appIco(rc.member)}${rc.member.name} 加入 ${targetName}`
        : `${appIco(rc.member)}${rc.member.name} 移出 ${targetName}`;
    }
    if (rc.kind === 'schedule') {
      if (!rc.before && rc.after) return `${targetName} 新增 ${fmtSched(rc.after)}`;
      if (rc.before && !rc.after) return `${targetName} 删除时段（原 ${fmtSched(rc.before)}）`;
      return `${targetName} 时段 ${fmtSched(rc.before)} → ${fmtSched(rc.after)}`;
    }
    if (rc.kind === 'group') {
      const fmtRules = (obj) =>
        (obj && obj.rules ? obj.rules : [])
          .map((r) => (r.kind === 'daily_quota' ? `共享额度 ${r.value.minutes} 分钟` : fmtSched(r.value)))
          .join('、');
      if (!rc.after) return `${targetName} 已删除（原${fmtRules(rc.before)}）`;
      return `新增 ${targetName}（${fmtRules(rc.after)}）`;
    }
    return `${targetName} 规则变更`;
  }

  function evaluateSupervisorAttention(person) {
    if (!person.heartbeats || person.heartbeats.length === 0) {
      return { status: 'not_started', label: '监督尚未开始', anomalies: [] };
    }
    const latest = person.heartbeats[0];
    const anomalies = [];
    if (person.offlineHoursSimulated >= 3) {
      anomalies.push(`已连续 ${person.offlineHoursSimulated.toFixed(1)} 小时未收到新心跳（失联）`);
    }
    if (!latest.accessibility_enabled) anomalies.push('无障碍服务已关闭');
    if (!latest.battery_optimization_ignored) anomalies.push('电池优化未放行');
    if (latest.background_restricted) anomalies.push('后台运行受限');
    if (latest.last_intervention_result === 'failed') {
      anomalies.push(`最近一次遮罩 3 次尝试均失败（${latest.last_intervention_error || 'overlay_attach_failed'}）`);
    }
    return anomalies.length > 0
      ? { status: 'anomaly', label: '异常 · 需关注', anomalies }
      : { status: 'healthy', label: '运行正常', anomalies: [] };
  }

  global.StopPlayingEngine = {
    WHEEL_TIERS,
    TRIGGER_REASON_LABELS,
    INSTALLED_APP_CATALOG,
    deepClone,
    formatDuration,
    formatClock,
    formatIsoOffset,
    drawWheelTier,
    getTierMidAngle,
    createState,
    addLog,
    snapshotRules,
    computeRuleChanges,
    evaluateAppTriggers,
    buildPendingHeartbeatPayload,
    sendMyHeartbeat,
    setAppDailyQuota,
    formatRuleChangeSummary,
    evaluateSupervisorAttention
  };
})(window);
