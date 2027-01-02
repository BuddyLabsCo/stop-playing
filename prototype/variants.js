// THROWAWAY PROTOTYPE v4 — Deepened Variant B + Complete Cold-Launch, Setup & Error Coverage

(function (global) {
  'use strict';

  const E = global.StopPlayingEngine;

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Casdoor display name fallback (display name -> name)
  function userDisplayName(u) {
    if (!u) return '未登录';
    return (u.displayName && u.displayName.trim()) ? u.displayName : (u.name || '用户');
  }

  // Casdoor avatar renderer: shows Casdoor avatar image when present, falls back to clean default avatar when missing
  function makeSvgAvatar(bg, fg, svgBody) {
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="${bg}"/>${svgBody.replace(/FG/g, fg)}</svg>`
    );
  }

  const CASDOOR_AVATARS = {
    'casdoor:linwan': makeSvgAvatar('#FFE0C2', '#5A3722', '<circle cx="40" cy="31" r="15" fill="#FFF7EE"/><path d="M25 27 Q40 12 55 27 Q54 17 40 16 Q26 17 25 27Z" fill="FG"/><circle cx="34" cy="31" r="2.2" fill="FG"/><circle cx="46" cy="31" r="2.2" fill="FG"/><path d="M36 37 Q40 40 44 37" stroke="FG" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M18 76 Q18 52 40 52 Q62 52 62 76Z" fill="#FF7A2F"/>'),
    'casdoor:xiaoyu': makeSvgAvatar('#D9EEFF', '#1F4B7A', '<circle cx="40" cy="31" r="15" fill="#FFF9F2"/><path d="M24 28 Q40 10 56 28 Q50 18 40 18 Q30 18 24 28Z" fill="FG"/><circle cx="34" cy="31" r="2.2" fill="FG"/><circle cx="46" cy="31" r="2.2" fill="FG"/><path d="M36 38 Q40 41 44 38" stroke="FG" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M18 76 Q18 52 40 52 Q62 52 62 76Z" fill="#4D9DE0"/>'),
    'casdoor:azhe': makeSvgAvatar('#DCF7E8', '#1F5C41', '<circle cx="40" cy="31" r="15" fill="#FFF9F2"/><path d="M25 26 L40 14 L55 26 Q48 21 40 21 Q32 21 25 26Z" fill="FG"/><circle cx="34" cy="31" r="2.2" fill="FG"/><circle cx="46" cy="31" r="2.2" fill="FG"/><path d="M36 38 Q40 40 44 38" stroke="FG" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M18 76 Q18 52 40 52 Q62 52 62 76Z" fill="#3BB273"/>'),
    'casdoor:xiaochen': makeSvgAvatar('#F3E5FF', '#4D2C7A', '<circle cx="40" cy="31" r="15" fill="#FFF9F2"/><path d="M25 28 Q40 13 55 28 Q49 20 40 20 Q31 20 25 28Z" fill="FG"/><circle cx="34" cy="31" r="2.2" fill="FG"/><circle cx="46" cy="31" r="2.2" fill="FG"/><path d="M36 37 Q40 40 44 37" stroke="FG" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M18 76 Q18 52 40 52 Q62 52 62 76Z" fill="#9B5DE5"/>'),
    default: makeSvgAvatar('#EFE6D8', '#8C7B6B', '<circle cx="40" cy="30" r="13" fill="FG" opacity="0.72"/><path d="M18 74 Q18 50 40 50 Q62 50 62 74Z" fill="FG" opacity="0.58"/>')
  };

  function pickDefaultCatAvatar(u) {
    const pool = (global.PROTOTYPE_ASSETS && global.PROTOTYPE_ASSETS.defaultAvatars) || [];
    if (!pool.length) return CASDOOR_AVATARS.default;
    if (u && typeof u.defaultAvatarIdx === 'number') {
      return pool[((u.defaultAvatarIdx % pool.length) + pool.length) % pool.length].src;
    }
    const seedStr = (u && (u.accountId || u.pairId || u.name || u.displayName)) || 'guest';
    let h = 0;
    for (let i = 0; i < seedStr.length; i++) h = (h * 31 + seedStr.charCodeAt(i)) >>> 0;
    return pool[h % pool.length].src;
  }

  function avatarSrc(u) {
    const avatarUrl = u && u.avatarUrl;
    if (avatarUrl && CASDOOR_AVATARS[avatarUrl]) return CASDOOR_AVATARS[avatarUrl];
    if (avatarUrl && (avatarUrl.startsWith('http') || avatarUrl.startsWith('data:'))) return avatarUrl;
    return pickDefaultCatAvatar(u);
  }

  function renderAvatarImg(u, cls) {
    const src = avatarSrc(u);
    const alt = esc(userDisplayName(u));
    return `<img src="${src}" alt="${alt}" class="avatar-img ${cls || ''}">`;
  }

  function getActiveSupervisors(state) {
    return state.mySupervisors.filter((s) => s.status === 'active');
  }

  function getActiveSupervised(state) {
    return state.supervisedPeople.filter((p) => p.status === 'active');
  }

  function formatWeekdaysShort(days) {
    if (!days || !days.length || days.length === 7) return '每天';
    if (days.join(',') === '1,2,3,4,5') return '工作日';
    if (days.join(',') === '6,7') return '周末';
    return '按周';
  }

  function appRuleBrief(state, app) {
    const parts = [];
    if (app.dailyQuota.enabled) {
      parts.push(`每天 ${app.dailyQuota.effectiveMinutes} 分钟`);
    }
    if (app.schedule.enabled && app.schedule.windows.length) {
      const w = app.schedule.windows[0];
      const wd = formatWeekdaysShort(w.weekdays);
      if (w.mode === 'all_day_blocked') parts.push(`${wd === '每天' ? '' : wd}全天禁用`);
      else if (app.schedule.mode === 'allow') {
        const range = app.schedule.windows.map((x) => `${x.start}-${x.end}`).join('、');
        parts.push(`仅 ${wd === '每天' ? '' : wd + ' '}${range} 可用`);
      } else {
        parts.push(`${wd} ${w.start}-${w.next_day ? '次日' : ''}${w.end} 禁玩`);
      }
    }
    if (!parts.length) {
      const grps = Object.values(state.groups).filter((g) => g.members.includes(app.id));
      if (grps.length) return `分组：${grps.map((g) => g.localName).join('、')}`;
    }
    return parts.join(' · ') || '未设限';
  }

  function groupRuleBrief(g) {
    const parts = [];
    if (g.dailyQuota.enabled) parts.push(`共享 ${g.usedMinutesToday}/${g.dailyQuota.effectiveMinutes} 分钟`);
    if (g.schedule.enabled && g.schedule.windows.length) {
      const w = g.schedule.windows[0];
      const wd = formatWeekdaysShort(w.weekdays);
      if (w.mode === 'all_day_blocked') parts.push(`${wd}全天禁用`);
      else if (g.schedule.mode === 'allow') parts.push(`${wd}仅 ${w.start}-${w.end} 可用`);
      else parts.push(`${wd} ${w.start}-${w.next_day ? '次日' : ''}${w.end} 禁玩`);
    }
    return parts.join(' · ');
  }

  // =========================================================================
  // COLD LAUNCH & ONBOARDING FLOW (Step 0: From very first launch!)
  // =========================================================================
  function renderOnboarding(state) {
    const step = state.onboardingStep;
    if (!step) return '';

    if (step === 'privacy_intro') {
      return `
        <div class="onboard-screen align-top">
          <img src="${global.PROTOTYPE_ASSETS.appIcon}" alt="别玩了" class="mini-logo lg">
          <div class="b-lg mt-10">欢迎来到「别玩了」</div>
          <div class="toy-card mt-10 full-w text-left">
            <div class="b-sm">隐私政策与服务条款</div>
            <ul class="clean-bullets mt-6">
              <li>无障碍权限仅用于识别前台应用与显示遮罩，不读取聊天、密码或页面内容；</li>
              <li>激励广告接入 uni-ad SDK，仅在你主动点击看广告时请求，不共享应用列表和留言。</li>
            </ul>
          </div>
          <button class="toy-btn primary big full-w mt-12" data-action="privacy-accept-all">同意并继续</button>
          <button class="toy-btn ghost full-w mt-8" data-action="privacy-exit-app">不同意并退出</button>
        </div>
      `;
    }

    if (step === 'privacy_exited') {
      return `
        <div class="onboard-screen">
          <div style="font-size:42px">👋</div>
          <div class="b-lg mt-10">已退出「别玩了」</div>
          <button class="toy-btn primary mt-14" data-action="reopen-privacy">重新查看协议</button>
        </div>
      `;
    }

    if (step === 'splash_check') {
      return `
        <div class="onboard-screen">
          <img src="${global.PROTOTYPE_ASSETS.loadingGif}" alt="别玩了加载中" class="onboard-logo">
          <div class="b-xl mt-12">别玩了</div>
          <div class="loading-dots mt-6">正在验证官方应用身份…</div>
        </div>
      `;
    }

    if (step === 'attest_net_error') {
      return `
        <div class="onboard-screen align-top">
          <div style="font-size:42px">📡</div>
          <div class="b-lg mt-10">网络连接失败</div>
          <div class="hint-xs mt-6">无法验证应用身份，请检查网络后重试</div>
          <button class="toy-btn primary big full-w mt-16" data-action="retry-cold-attest">重新检测</button>
          ${
            state.localSelfDisciplineSupported
              ? `<button class="toy-btn ghost full-w mt-8" data-action="enter-offline-local">先本地使用</button>`
              : ''
          }
        </div>
      `;
    }

    if (step === 'a13_unsupported') {
      return `
        <div class="onboard-screen">
          <div style="font-size:42px">🚫</div>
          <div class="b-lg mt-10">当前设备暂不支持</div>
          <div class="hint-xs mt-6">当前系统版本不支持本机自律，且设备无法通过官方应用身份验证</div>
        </div>
      `;
    }

    if (step === 'casdoor_login') {
      return `
        <div class="onboard-screen align-top">
          <img src="${global.PROTOTYPE_ASSETS.appIcon}" alt="别玩了" class="mini-logo lg">
          <div class="b-lg mt-10">登录账号</div>
          ${
            !state.localSelfDisciplineSupported
              ? `<div class="hint-xs mt-4">当前系统仅支持监督他人</div>`
              : ''
          }
          ${
            state.loginError
              ? `<div class="toy-card danger-card mt-10 full-w text-left"><div class="b-sm" style="color:var(--danger)">⚠️ ${esc(state.loginError)}</div></div>`
              : ''
          }
          <div class="clean-stack full-w mt-16">
            <button class="toy-btn primary big full-w" data-action="casdoor-result" data-res="ok">使用 Casdoor 登录</button>
          </div>
        </div>
      `;
    }

    if (step === 'logging_in') {
      return `
        <div class="onboard-screen">
          <img src="${global.PROTOTYPE_ASSETS.loadingGif}" alt="登录中" class="onboard-logo">
          <div class="b-lg mt-12">正在登录并绑定设备…</div>
        </div>
      `;
    }

    if (step === 'setup_perms') {
      return `
        <div class="onboard-screen align-top text-left">
          <div class="row-between full-w">
            <div class="b-lg">权限与后台保活</div>
            <span class="chip soft">1 / 2</span>
          </div>
          <div class="hint-xs mt-4">进入首页前，请先完成以下基础权限与系统保活设置</div>

          ${
            state.serviceFeaturesVisible
              ? `
            <div class="toy-card mt-10 full-w">
              <div class="row-between">
                <div class="b-sm">通知权限</div>
                <button class="pill ${state.notificationPermissionGranted ? 'good' : 'primary'}" data-action="request-notif-perm">${state.notificationPermissionGranted ? '已允许' : '去开启'}</button>
              </div>
              <div class="hint-xs mt-4">接收好友放行申请、审批结果与异常提醒</div>
            </div>
          `
              : ''
          }

          <div class="toy-card mt-8 full-w">
            <div class="row-between">
              <div class="b-sm">忽略电池优化</div>
              <button class="pill ${state.batteryOptIgnored ? 'good' : 'primary'}" data-action="request-battery-opt">${state.batteryOptIgnored ? '已放行' : '去开启'}</button>
            </div>
            <div class="hint-xs mt-4">设为电池无限制，防止锁屏后被系统停止</div>
          </div>

          <div class="toy-card mt-8 full-w">
            <div class="row-between">
              <div class="b-sm">系统应用设置</div>
              <button class="pill primary" data-action="open-system-app-info">前往设置</button>
            </div>
            <div class="clean-row mt-8">
              <div>
                <div class="b-sm">允许后台运行</div>
                <div class="hint-xs">电池 / 耗电管理 → 允许后台运行</div>
              </div>
            </div>
            <div class="clean-row">
              <div>
                <div class="b-sm">允许自启动</div>
                <div class="hint-xs">应用启动管理 / 权限管理 → 开启自启动</div>
              </div>
            </div>
            <div class="clean-row">
              <div>
                <div class="b-sm">读取已安装应用列表</div>
                <div class="hint-xs">权限管理 → 获取应用列表 → 允许</div>
              </div>
            </div>
          </div>

          <div class="toy-card mt-8 full-w">
            <div class="b-sm">锁定后台卡片</div>
            <div class="hint-xs mt-4">打开手机「最近任务」，下拉或长按「别玩了」卡片点击锁头图标，避免一键清理时误杀。</div>
          </div>

          <button class="toy-btn primary big full-w mt-12" data-action="onboard-next-accessibility">下一步：无障碍设置</button>
          <div class="text-center full-w mt-8">
            <button class="link-muted" data-action="finish-setup-to-home">稍后在设置中完成，先进入首页</button>
          </div>
        </div>
      `;
    }

    if (step === 'setup_accessibility') {
      return `
        <div class="onboard-screen align-top text-left">
          <div class="row-between full-w">
            <div class="b-lg">开启无障碍服务</div>
            <span class="chip soft">2 / 2</span>
          </div>

          <div class="toy-card mt-10 full-w">
            <div class="row-between">
              <div class="b-sm">无障碍服务</div>
              <button class="pill ${state.accessibilityEnabled ? 'good' : 'primary'}" data-action="toggle-accessibility">${state.accessibilityEnabled ? '已开启' : '去开启'}</button>
            </div>
            <div class="hint-xs mt-6">仅用于识别当前打开的应用与窗口位置，并在达到限制时显示遮罩。不读取聊天记录、密码、页面文字或通话内容，也不代替你操作手机。</div>
          </div>

          <div class="toy-card mt-8 full-w">
            <div class="b-sm">开启步骤</div>
            <ol class="clean-bullets mt-6">
              <li>点上方「去开启」进入 <strong>系统设置 → 无障碍 → 已下载的应用 → 别玩了</strong>，打开服务开关。</li>
              <li><strong>如果开关变灰无法点击</strong>：先打开 <strong>应用信息 → 右上角 ⋮ 更多 → 允许受限制的设置</strong>，验证锁屏密码或指纹后再返回开启。</li>
            </ol>
            <div class="clean-row mt-8">
              <span class="hint-xs">需要调整受限制的设置？</span>
              <button class="pill ghost" data-action="open-system-app-info">打开应用信息</button>
            </div>
          </div>

          <button class="toy-btn primary big full-w mt-16" data-action="finish-setup-to-home">完成设置，进入首页</button>
          <div class="text-center full-w mt-8">
            <button class="link-muted" data-action="onboard-back-perms">返回上一步</button>
          </div>
        </div>
      `;
    }

    if (step === 'reinstall_notice') {
      return `
        <div class="onboard-screen align-top">
          <div style="font-size:42px">🔄</div>
          <div class="b-lg mt-8">请重新登录并配对</div>
          <div class="hint-xs mt-6">当前为新安装设备，原配对关系不会自动恢复</div>
          <button class="toy-btn primary big full-w mt-14" data-action="go-casdoor-login">重新登录</button>
        </div>
      `;
    }

    return '';
  }

  // =========================================================================
  // ON-DEMAND ALERTS & STATUS STRIPS (ZERO CLUTTER WHEN EVERYTHING IS OK!)
  // =========================================================================
  function renderOnDemandAlerts(state, viewingMe) {
    const blocks = [];

    // 1. First-launch attestation temporary network failure
    if (state.attestationStatus === 'network_error') {
      blocks.push(`
        <div class="strip warn">
          <span>📡 网络连接失败</span>
          <button class="strip-btn" data-action="retry-attestation">重试</button>
        </div>
      `);
    }

    // 2. Registered device ordinary offline
    if (state.serviceFeaturesVisible && state.loggedIn && !state.deviceOnline) {
      blocks.push(`
        <div class="strip warn">
          <span>✈️ 当前无网络</span>
          <button class="strip-btn" data-action="restore-network">重试</button>
        </div>
      `);
    }

    // 3. Android 13 supervisor-only notice
    if (!state.localSelfDisciplineSupported) {
      blocks.push(`
        <div class="strip soft">
          <span>👀 当前系统仅支持监督他人</span>
        </div>
      `);
    }

    // 4. Notification permission denied
    if (state.serviceFeaturesVisible && state.loggedIn && !state.notificationPermissionGranted) {
      blocks.push(`
        <div class="strip warn">
          <span>🔕 未开启通知权限</span>
          <button class="strip-btn" data-action="grant-notif-perm">去开启</button>
        </div>
      `);
    }

    // 5. Incoming pair request (ONLY display name + avatar!)
    if (state.incomingPairRequest) {
      const r = state.incomingPairRequest;
      blocks.push(`
        <div class="pair-pop">
          <div class="row-gap">
            <div class="face sm">${renderAvatarImg(r)}</div>
            <div class="b-sm">${esc(userDisplayName(r))} 申请监督你</div>
          </div>
          <div class="row-gap">
            <button class="pill ghost" data-action="reject-pair-request">拒绝</button>
            <button class="pill primary" data-action="accept-pair-request">接受</button>
          </div>
        </div>
      `);
    }

    // 6. Missing local prerequisites (ONLY when missing!)
    if (viewingMe && state.localSelfDisciplineSupported) {
      if (!state.accessibilityEnabled) {
        blocks.push(`
          <div class="alert-banner">
            <div class="row-between">
              <div class="b-sm">⚠️ 未开启无障碍权限</div>
              <button class="pill primary" data-action="open-subview" data-subview="accessibility_guide">去开启</button>
            </div>
          </div>
        `);
      } else if (!state.batteryOptIgnored || state.backgroundRestricted) {
        const missing = [!state.batteryOptIgnored && '电池优化未放行', state.backgroundRestricted && '后台运行受限'].filter(Boolean).join('、');
        blocks.push(`
          <div class="strip warn">
            <span>🔋 ${esc(missing)}</span>
            <button class="strip-btn" data-action="open-subview" data-subview="permissions_guide">去设置</button>
          </div>
        `);
      }
    }

    // 7. Active temp access / approvals / expired requests
    if (viewingMe) {
      for (const [appId, apr] of Object.entries(state.myTempAccess.pendingApprovalByApp)) {
        const a = state.apps[appId];
        blocks.push(`
          <button class="strip good clickable" data-action="open-subview" data-subview="my_requests">
            <span>🎉 ${esc(apr.supervisorName)}已批准${esc(a.name)} ${apr.minutes} 分钟</span>
            <span>查看 ›</span>
          </button>
        `);
      }
      for (const [appId, req] of Object.entries(state.myTempAccess.pendingRequestByApp)) {
        const a = state.apps[appId];
        blocks.push(`
          <button class="strip warn clickable" data-action="open-subview" data-subview="my_requests">
            <span>⏳ ${esc(a.name)} · 等待审批</span>
            <span>查看 ›</span>
          </button>
        `);
      }
      for (const [appId, exp] of Object.entries(state.myTempAccess.expiredRequestByApp)) {
        const a = state.apps[appId];
        blocks.push(`
          <div class="strip soft">
            <span>⌛ ${esc(a.name)} · 放行申请已过期</span>
            <button class="strip-btn ghost" data-action="dismiss-expired-req" data-app-id="${appId}">关闭</button>
          </div>
        `);
      }
      for (const [appId, gr] of Object.entries(state.myTempAccess.activeGrantByApp)) {
        const a = state.apps[appId];
        blocks.push(`
          <button class="strip good clickable" data-action="launch-target-app" data-app-id="${appId}" data-mode="open">
            <span>⏱️ ${esc(a.name)}放行中 · 剩 ${E.formatDuration(gr.secondsLeft)}</span>
            <span>进入 ›</span>
          </button>
        `);
      }
      for (const [appId, unc] of Object.entries(state.myTempAccess.unclaimedAdByApp)) {
        const a = state.apps[appId];
        blocks.push(`
          <button class="strip good clickable" data-action="launch-target-app" data-app-id="${appId}" data-mode="open">
            <span>🎡 ${esc(a.name)} · ${E.formatDuration(unc.seconds)} 待认领</span>
            <span>认领 ›</span>
          </button>
        `);
      }
      for (const [appId, obs] of Object.entries(state.myTempAccess.obsoleteApprovalByApp)) {
        const a = state.apps[appId];
        blocks.push(`
          <div class="strip soft">
            <span>💨 ${esc(a.name)} · 批准已失效</span>
            <button class="strip-btn ghost" data-action="dismiss-obsolete" data-app-id="${appId}">关闭</button>
          </div>
        `);
      }
    }

    return blocks.join('');
  }

  // =========================================================================
  // MY HOME (ZERO REDUNDANT STATUS CARD!)
  // =========================================================================
  function renderMyHome(state) {
    const ruleTab = state.phone.ruleTab || 'apps';
    const appValues = Object.values(state.apps);
    const groupValues = Object.values(state.groups);

    const rulesContent =
      ruleTab === 'apps'
        ? appValues.length
          ? `
            <div class="sticker-grid">
              ${appValues
                .map((app) => {
                  const triggers = E.evaluateAppTriggers(state, app.id);
                  const hit = triggers.length > 0;
                  const pct = app.dailyQuota.enabled
                    ? Math.min(100, Math.round((app.usedMinutesToday / Math.max(1, app.dailyQuota.effectiveMinutes)) * 100))
                    : 0;
                  let topTag = '';
                  if (triggers.includes('all_day_blocked')) {
                    topTag = '<span class="chip red">全天禁用</span>';
                  } else if (triggers.includes('app_quota')) {
                    topTag = '<span class="chip red">额度用尽</span>';
                  } else if (triggers.includes('group_quota')) {
                    topTag = '<span class="chip red">分组到点</span>';
                  } else if (triggers.includes('blocked_window')) {
                    topTag = '<span class="chip red">禁玩时段</span>';
                  } else if (triggers.includes('outside_allowed_window')) {
                    topTag = '<span class="chip red">非可用时段</span>';
                  } else if (app.dailyQuota.enabled) {
                    topTag = `<span class="hint-xs">${app.usedMinutesToday}/${app.dailyQuota.effectiveMinutes}分</span>`;
                  } else if (app.schedule.enabled && app.schedule.mode === 'allow') {
                    topTag = '<span class="chip good">可用时段</span>';
                  } else {
                    topTag = '<span class="hint-xs">时段</span>';
                  }
                  return `
                    <button class="sticker-tile ${hit ? 'hit' : ''}" data-action="open-subview" data-subview="rule_editor" data-app-id="${app.id}">
                      <div class="row-between">
                        <span class="tile-emoji">${app.icon}</span>
                        ${topTag}
                      </div>
                      <div class="b-md mt-8 text-left">${esc(app.name)}</div>
                      <div class="hint-xs text-left mt-2">${esc(appRuleBrief(state, app))}</div>
                      ${
                        app.dailyQuota.enabled
                          ? `<div class="mini-bar mt-8"><i style="width:${pct}%"></i></div>`
                          : ''
                      }
                    </button>
                  `;
                })
                .join('')}
              <button class="sticker-tile add-tile" data-action="open-subview" data-subview="add_app">
                <div style="font-size:24px;color:var(--accent)">＋</div>
                <div class="b-sm mt-6" style="color:var(--accent-dark)">添加应用</div>
              </button>
            </div>
          `
          : `
            <div class="toy-card text-center py-24">
              <div style="font-size:34px">📱</div>
              <div class="b-md mt-6">暂无受限应用</div>
              <button class="toy-btn primary mt-10" data-action="open-subview" data-subview="add_app">＋ 添加应用</button>
            </div>
          `
        : `
          <div class="clean-stack">
            ${groupValues
              .map((g) => {
                const memberIcons = g.members.map((id) => (state.apps[id] ? `${state.apps[id].icon} ${state.apps[id].name}` : id)).join(' · ');
                const pct = Math.min(100, Math.round((g.usedMinutesToday / Math.max(1, g.dailyQuota.effectiveMinutes)) * 100));
                return `
                  <button class="group-tile" data-action="open-subview" data-subview="group_editor" data-group-id="${g.id}">
                    <div class="row-between">
                      <div class="row-gap">
                        <span class="grp-badge">${esc(g.groupCode)}</span>
                        <div class="text-left">
                          <div class="b-md">${esc(g.localName)}</div>
                          <div class="hint-xs">${esc(groupRuleBrief(g))} · ${g.members.length} 个应用</div>
                        </div>
                      </div>
                      <span class="chev">›</span>
                    </div>
                    <div class="hint-xs text-left mt-6">${esc(memberIcons || '暂无成员')}</div>
                    ${g.dailyQuota.enabled ? `<div class="mini-bar mt-6"><i style="width:${pct}%"></i></div>` : ''}
                  </button>
                `;
              })
              .join('')}
            <button class="toy-btn ghost full-w" data-action="open-subview" data-subview="create_group">＋ 新建分组</button>
          </div>
        `;

    return `
      ${renderOnDemandAlerts(state, true)}
      <div class="row-between px-2">
        <div class="sec-h">管住这些 App</div>
        <div class="seg">
          <button class="${ruleTab === 'apps' ? 'active' : ''}" data-action="switch-rule-tab" data-rule-tab="apps">单应用</button>
          <button class="${ruleTab === 'groups' ? 'active' : ''}" data-action="switch-rule-tab" data-rule-tab="groups">分组 (${groupValues.length})</button>
        </div>
      </div>
      ${rulesContent}
    `;
  }

  // =========================================================================
  // FRIEND HOME (INLINE APPROVAL + HEALTH + 50-HEARTBEAT TIMELINE)
  // =========================================================================
  function renderBuddyHome(state, person) {
    const attn = E.evaluateSupervisorAttention(person);
    const req = person.pendingRequest;

    let pleaHtml = '';
    if (req && req.status === 'pending') {
      pleaHtml = `
        <div class="plea-card">
          <div class="row-between">
            <div class="b-md">🙏 求放行 ${req.appIcon} ${esc(req.appName)}</div>
            <span class="hint-xs">${esc(req.requestedAt)}</span>
          </div>
          <div class="speech">“${esc(req.message)}”</div>
          <div class="hint-xs mt-6">
            触发：${req.triggerReasons.map((r) => E.TRIGGER_REASON_LABELS[r]).join('、')} · 今日已看 ${req.todayAdCount} 次广告（${E.formatDuration(req.todayAdTotalSeconds)}）
          </div>
          <div class="quick-mins mt-10">
            ${[5, 15, 30]
              .map((m) => `<button class="min-btn" data-action="quick-approve" data-pair-id="${person.pairId}" data-minutes="${m}">批 ${m} 分</button>`)
              .join('')}
            <button class="min-btn ghost" data-action="open-subview" data-subview="approval_inbox" data-pair-id="${person.pairId}">自定</button>
          </div>
          <div class="text-center mt-8">
            <button class="link-muted" data-action="ignore-request" data-pair-id="${person.pairId}">装没看见（忽略）</button>
          </div>
        </div>
      `;
    } else if (req && req.status === 'handled_by_other') {
      pleaHtml = `
        <div class="strip soft">
          <span>✅ 「${esc(req.appName)}」申请已由 ${esc(req.handledByOther)} 处理</span>
        </div>
      `;
    }

    const pName = userDisplayName(person);
    const statusHtml =
      attn.status === 'not_started'
        ? `
          <div class="toy-card text-center py-18">
            <div style="font-size:32px">🌱</div>
            <div class="b-md mt-6">${esc(pName)} 尚未开始报到</div>
          </div>
        `
        : attn.status === 'anomaly'
        ? `
          <div class="toy-card danger-card">
            <div class="row-between">
              <div class="b-md" style="color:var(--danger)">🚨 报告！有人偷懒！</div>
              <button class="link-txt" data-action="poll-supervisor-now">刷新</button>
            </div>
            <div class="hint-xs mt-4" style="color:#8f2424">${esc(attn.anomalies.join('；'))}</div>
          </div>
        `
        : `
          <div class="buddy-ok-strip">
            <span>🟢 ${esc(pName)}运行正常 · ${person.heartbeats[0].received_at.slice(11, 16)}</span>
            <button class="link-txt" data-action="poll-supervisor-now">刷新</button>
          </div>
        `;

    const timelineHtml = person.heartbeats.length
      ? `
        <div class="row-between px-2 mt-2">
          <div class="sec-h">报到记录</div>
          <span class="hint-xs">${person.heartbeats.length} 条</span>
        </div>
        <div class="clean-stack">
          ${person.heartbeats
            .map((hb) => {
              const badFields = [
                !hb.accessibility_enabled && '无障碍已关闭',
                !hb.battery_optimization_ignored && '电池优化未放行',
                hb.background_restricted && '后台运行受限',
                hb.last_intervention_result === 'failed' && `遮罩失败（${hb.last_intervention_error === 'overlay_display_failed' ? '展示失败' : '挂载失败'}）`
              ].filter(Boolean);
              const isFocus = state.phone.focusHeartbeatId === hb.heartbeat_id;
              const intervLine = hb.last_intervention_at
                ? `最近干扰 ${hb.last_intervention_at.slice(11, 16)} ${hb.last_intervention_result === 'failed' ? '失败' : '成功'}`
                : '尚无干扰记录';

              return `
                <div class="toy-card hb-card ${isFocus ? 'focus-ring' : ''}">
                  <div class="row-between">
                    <span class="b-sm">${esc(hb.received_at.slice(11, 16))}</span>
                    <span class="chip ${hb.after_current_pairing ? 'good' : 'soft'}">${hb.after_current_pairing ? '配对后' : '配对前'}</span>
                  </div>
                  <div class="hint-xs mt-4">
                    ${badFields.length ? `<span style="color:var(--danger);font-weight:700">⚠️ ${esc(badFields.join(' · '))}</span>` : '✅ 无障碍 / 电池 / 后台正常'} · ${esc(intervLine)}
                  </div>
                  ${
                    hb.rule_changes.length
                      ? `<div class="hb-tags mt-6">${hb.rule_changes.map((rc) => `<div class="hb-pill amber">📝 ${esc(E.formatRuleChangeSummary(rc))}</div>`).join('')}</div>`
                      : ''
                  }
                  ${
                    hb.ad_grants.length
                      ? `<div class="hb-tags mt-6">${hb.ad_grants.map((g) => `<div class="hb-pill blue">🎬 ${g.app.icon ? g.app.icon + ' ' : '📱 '}${esc(g.app.name)} 广告放行 ${E.formatDuration(g.duration_seconds)} · 第 ${g.daily_count} 次 · ${g.trigger_reasons.map((r) => E.TRIGGER_REASON_LABELS[r]).join('、')}</div>`).join('')}</div>`
                      : ''
                  }
                </div>
              `;
            })
            .join('')}
        </div>
      `
      : '';

    return `
      ${renderOnDemandAlerts(state, false)}
      ${pleaHtml}
      ${statusHtml}
      ${timelineHtml}
      <div class="text-center mt-6">
        <button class="link-danger" data-action="ask-revoke-pair" data-pair-id="${person.pairId}">解除配对</button>
      </div>
    `;
  }

  function renderMain(state) {
    if (state.onboardingStep) {
      return renderOnboarding(state);
    }

    const buddies = getActiveSupervised(state);
    const canSeeService = state.serviceFeaturesVisible;

    let selectedId = state.phone.selectedAvatarId || 'ME';
    if (!canSeeService) {
      selectedId = 'ME';
    } else if (!state.localSelfDisciplineSupported) {
      if (selectedId === 'ME' || (!buddies.some((b) => b.pairId === selectedId) && selectedId !== 'LOGIN')) {
        selectedId = state.loggedIn ? (buddies[0] ? buddies[0].pairId : 'EMPTY_BUDDIES') : 'LOGIN';
      }
    } else if (selectedId !== 'ME' && selectedId !== 'LOGIN' && !buddies.some((b) => b.pairId === selectedId)) {
      selectedId = 'ME';
    }

    const avatarRail = canSeeService
      ? `
        <div class="avatar-rail" role="tablist" aria-label="人物视角切换">
          ${
            state.localSelfDisciplineSupported
              ? `
            <button class="rail-item ${selectedId === 'ME' ? 'active' : ''}" data-action="select-avatar" data-avatar-id="ME">
              <span class="rail-face">${renderAvatarImg(state.account)}</span>
              <span>我</span>
            </button>
          `
              : ''
          }
          ${
            state.loggedIn
              ? buddies
                  .map((p) => {
                    const attn = E.evaluateSupervisorAttention(p);
                    const hasPending = p.pendingRequest && p.pendingRequest.status === 'pending';
                    const hasDot = attn.status === 'anomaly' || hasPending;
                    return `
                      <button class="rail-item ${selectedId === p.pairId ? 'active' : ''}" data-action="select-avatar" data-avatar-id="${p.pairId}">
                        <span class="rail-face">${renderAvatarImg(p)}${hasDot ? '<i class="rail-dot"></i>' : ''}</span>
                        <span>${esc(userDisplayName(p))}</span>
                      </button>
                    `;
                  })
                  .join('')
              : `
            <button class="rail-item ${selectedId === 'LOGIN' ? 'active' : ''}" data-action="select-avatar" data-avatar-id="LOGIN">
              <span class="rail-face">🔑</span>
              <span>盯好友</span>
            </button>
          `
          }
          ${
            state.loggedIn
              ? `<button class="rail-item add" data-action="open-subview" data-subview="pairing_center"><span class="rail-face">＋</span><span>配对</span></button>`
              : ''
          }
        </div>
      `
      : '';

    let body = '';
    if (selectedId === 'ME') {
      body = renderMyHome(state);
    } else if (selectedId === 'LOGIN') {
      body = `
        ${renderOnDemandAlerts(state, false)}
        <div class="toy-card text-center py-24">
          <div style="font-size:40px">🤝</div>
          <div class="b-lg mt-8">登录并配对好友</div>
          <button class="toy-btn primary mt-14" data-action="go-casdoor-login">使用 Casdoor 登录</button>
        </div>
      `;
    } else if (selectedId === 'EMPTY_BUDDIES') {
      body = `
        ${renderOnDemandAlerts(state, false)}
        <div class="toy-card text-center py-24">
          <div style="font-size:36px">👀</div>
          <div class="b-md mt-8">暂无监督对象</div>
          <button class="toy-btn primary mt-12" data-action="open-subview" data-subview="pairing_center">输入配对码</button>
        </div>
      `;
    } else {
      const person = buddies.find((b) => b.pairId === selectedId);
      body = person ? renderBuddyHome(state, person) : renderMyHome(state);
    }

    const unreadNotifs = state.serviceFeaturesVisible && state.loggedIn
      ? state.notifications.filter((n) => n.unread).length
      : 0;

    return `
      <div class="toy-shell">
        <header class="toy-header">
          <div class="row-gap">
            <img src="${global.PROTOTYPE_ASSETS.appIcon}" alt="别玩了" class="mini-logo">
            <span class="app-wordmark">别玩了</span>
          </div>
          <div class="row-gap">
            ${
              state.serviceFeaturesVisible && state.loggedIn
                ? `<button class="round-ico-btn" data-action="open-subview" data-subview="notifications_inbox" title="提醒">${unreadNotifs ? `<i class="ico-dot">${unreadNotifs}</i>` : ''}🔔</button>`
                : ''
            }
            <button class="round-ico-btn" data-action="open-subview" data-subview="settings_drawer" title="设置">⚙️</button>
          </div>
        </header>
        ${avatarRail}
        <div class="toy-scroll">${body}</div>
      </div>
    `;
  }

  global.StopPlayingVariants = {
    renderMain,
    userDisplayName,
    renderAvatarImg,
    esc
  };
})(window);
