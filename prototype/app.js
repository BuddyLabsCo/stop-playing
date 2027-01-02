// THROWAWAY PROTOTYPE v4 — Full-Coverage Controller (36 End-to-End Scenarios & Error States)

(function (global) {
  'use strict';

  const E = global.StopPlayingEngine;
  const V = global.StopPlayingVariants;
  const ASSETS = global.PROTOTYPE_ASSETS;
  const esc = V.esc;

  let state = E.createState('cold_launch_a14');
  let activeScenarioId = 'sc_cold_a14';
  let activeAudio = null;
  let retryTimerId = null;
  let rateLimitTimerId = null;
  let grantTickerId = null;
  let midUseTimerId = null;
  let queryTimerId = null;
  let adCountdownId = null;
  let adAutoFinishId = null;
  let splashTimerId = null;
  let toastMessage = '';
  let toastTimerId = null;

  function showToast(msg) {
    toastMessage = msg;
    if (toastTimerId) clearTimeout(toastTimerId);
    toastTimerId = setTimeout(() => {
      toastMessage = '';
      render();
    }, 3200);
    render();
  }

  function pickMeme(groupId) {
    const grp = ASSETS.captions.groups.find((g) => g.id === groupId);
    if (!grp || !grp.items.length) return { image: '', fallback: '', caption: '停手吧，别刷了' };
    const item = grp.items[Math.floor(Math.random() * grp.items.length)];
    return {
      id: item.id,
      groupId,
      image: '../assets/' + item.image,
      fallback: item.fallback || '',
      caption: item.caption
    };
  }

  function renderMemeImg(meme, alt, extraClass) {
    const cls = extraClass ? `meme-pic ${extraClass}` : 'meme-pic';
    const src = meme && meme.image ? meme.image : (meme && meme.fallback ? meme.fallback : '');
    const fb = meme && meme.fallback ? meme.fallback : '';
    return `<img src="${esc(src)}" data-fb="${esc(fb)}" alt="${esc(alt || '表情包')}" class="${cls}" onerror="this.onerror=null;if(this.dataset.fb)this.src=this.dataset.fb;">`;
  }

  function playSound(kind) {
    if (activeAudio) {
      try { activeAudio.pause(); activeAudio.currentTime = 0; } catch (_) {}
      activeAudio = null;
    }
    const vol = state.phone.overlay.mutedVolumeDemo ? 0 : state.phone.overlay.soundVolume;
    const src = kind === 'capped' ? ASSETS.audio.capped : ASSETS.audio.caught;
    state.phone.overlay.lastSoundPlayed = `${kind === 'capped' ? '已封顶' : '被抓到'}（音量 ${Math.round(vol * 100)}%）`;
    if (vol <= 0) return;
    try {
      const audio = new Audio(src);
      audio.volume = vol;
      activeAudio = audio;
      audio.play().catch(() => {});
    } catch (_) {}
  }

  function clearTransientTimers() {
    if (midUseTimerId) { clearTimeout(midUseTimerId); midUseTimerId = null; }
    if (queryTimerId) { clearTimeout(queryTimerId); queryTimerId = null; }
    if (adCountdownId) { clearInterval(adCountdownId); adCountdownId = null; }
    if (adAutoFinishId) { clearTimeout(adAutoFinishId); adAutoFinishId = null; }
    if (splashTimerId) { clearTimeout(splashTimerId); splashTimerId = null; }
  }

  function startGrantTicker() {
    if (grantTickerId) return;
    grantTickerId = setInterval(() => {
      let changed = false;
      for (const [appId, gr] of Object.entries(state.myTempAccess.activeGrantByApp)) {
        gr.secondsLeft -= 1;
        changed = true;
        if (gr.secondsLeft <= 0) expireActiveGrant(appId);
      }
      if (changed) render();
    }, 1000);
  }

  function expireActiveGrant(appId) {
    const gr = state.myTempAccess.activeGrantByApp[appId];
    if (!gr) return;
    delete state.myTempAccess.activeGrantByApp[appId];
    const app = state.apps[appId];
    E.addLog(state, `「${app.name}」的临时放行已到期，重新判断限制`);

    if (gr.source === 'ad') {
      state.myTempAccess.receiptByApp[appId] = {
        count: state.myTempAccess.todayAdCount,
        totalSeconds: state.myTempAccess.todayAdTotalSeconds
      };
    }

    if (state.phone.foregroundTargetAppId === appId) {
      const reasons = E.evaluateAppTriggers(state, appId);
      if (reasons.length > 0 && state.accessibilityEnabled) {
        triggerOverlay(appId, reasons, 'open');
      } else {
        showToast(`「${app.name}」放行到期，当前未命中限制，无提示继续使用`);
      }
    }
  }

  function triggerOverlay(appId, reasons, mode) {
    const ov = state.phone.overlay;
    ov.visible = true;
    ov.triggerMode = mode || 'open';
    ov.triggerReasons = reasons;
    ov.retrySimBanner = null;
    state.lastIntervention = { at: E.formatIsoOffset(Date.now()), result: 'success', error: null };

    const unclaimed = state.myTempAccess.unclaimedAdByApp[appId];
    if (unclaimed && unclaimed.dateKey === state.myTempAccess.todayDateKey) {
      ov.step = 'claim';
      ov.wheelResultSeconds = unclaimed.seconds;
      E.addLog(state, `恢复「${state.apps[appId].name}」当天未认领的广告放行（${E.formatDuration(unclaimed.seconds)}）`);
      render();
      return;
    }

    ov.step = 'caught';
    ov.caughtMeme = pickMeme('01-被抓到了');
    playSound('caught');
    E.addLog(state, `触发「${state.apps[appId].name}」窗口级遮罩（${mode === 'mid_use' ? '使用中达限' : '打开受限应用'}）`);
    render();
  }

  function enterTargetApp(appId, mode) {
    clearTransientTimers();
    const app = state.apps[appId];
    if (!app) return;
    state.phone.foregroundTargetAppId = appId;
    state.phone.overlay.visible = false;

    if (!state.localSelfDisciplineSupported || !state.accessibilityEnabled) {
      E.addLog(state, `打开「${app.name}」（无障碍未开启或不支持本机自律）`);
      render();
      return;
    }

    if (state.myTempAccess.activeGrantByApp[appId]) {
      render();
      return;
    }

    if (mode === 'mid_use') {
      app.usedMinutesToday = Math.max(0, app.dailyQuota.effectiveMinutes - 1);
      E.addLog(state, `打开「${app.name}」（模拟持续使用达到每日额度…）`);
      render();
      midUseTimerId = setTimeout(() => {
        if (state.phone.foregroundTargetAppId !== appId) return;
        app.usedMinutesToday = app.dailyQuota.effectiveMinutes;
        const reasons = E.evaluateAppTriggers(state, appId);
        if (reasons.length) triggerOverlay(appId, reasons, 'mid_use');
      }, 2000);
      return;
    }

    const reasons = E.evaluateAppTriggers(state, appId);
    if (!reasons.length) {
      render();
      return;
    }

    const pendingApr = state.myTempAccess.pendingApprovalByApp[appId];
    if (pendingApr) {
      delete state.myTempAccess.pendingApprovalByApp[appId];
      const secs = pendingApr.minutes * 60;
      state.myTempAccess.activeGrantByApp[appId] = {
        source: 'supervisor',
        appId,
        secondsTotal: secs,
        secondsLeft: secs,
        startedAt: E.formatIsoOffset(Date.now()),
        endsAt: E.formatIsoOffset(Date.now() + secs * 1000)
      };
      startGrantTicker();
      showToast(`已自动开始 ${pendingApr.supervisorName} 批准的 ${pendingApr.minutes} 分钟放行`);
      render();
      return;
    }

    triggerOverlay(appId, reasons, 'open');
  }

  function leaveTargetApp() {
    clearTransientTimers();
    const prev = state.phone.foregroundTargetAppId;
    state.phone.foregroundTargetAppId = null;
    state.phone.overlay.visible = false;
    state.phone.overlay.retrySimBanner = null;
    if (prev) E.addLog(state, `通过系统导航离开「${state.apps[prev].name}」，撤除窗口级遮罩`);
    render();
  }

  function startRetry10sCountdown() {
    if (retryTimerId) clearInterval(retryTimerId);
    state.phone.overlay.adRetryCountdown = 10;
    retryTimerId = setInterval(() => {
      state.phone.overlay.adRetryCountdown -= 1;
      if (state.phone.overlay.adRetryCountdown <= 0) {
        state.phone.overlay.adRetryCountdown = 0;
        clearInterval(retryTimerId);
        retryTimerId = null;
      }
      render();
    }, 1000);
  }

  function startPairRateLimit() {
    if (rateLimitTimerId) clearInterval(rateLimitTimerId);
    state.pairRateLimitSeconds = 60;
    rateLimitTimerId = setInterval(() => {
      state.pairRateLimitSeconds -= 1;
      if (state.pairRateLimitSeconds <= 0) {
        state.pairRateLimitSeconds = 0;
        clearInterval(rateLimitTimerId);
        rateLimitTimerId = null;
      }
      render();
    }, 1000);
  }

  function openAdConfirmStep() {
    const ov = state.phone.overlay;
    if (state.myTempAccess.todayAdCount >= 10) {
      ov.step = 'capped';
      ov.adConfirmMeme = pickMeme('03-自控力耗尽');
      playSound('capped');
      E.addLog(state, '今日 10 次广告放行已封顶，展示第三套蔑视表情包并播放已封顶音效');
      render();
      return;
    }
    ov.step = 'ad_confirm';
    ov.adConfirmNotice = !state.deviceOnline ? '当前无网络：观看激励广告需要联网，请恢复网络后再试。' : '';
    ov.lateOnRewardAvailable = false;
    const m = pickMeme('02-又想放行');
    ov.adConfirmMeme = m;
    ov.adConfirmCopy = m.caption;
    render();
  }

  function confirmWatchAd() {
    const ov = state.phone.overlay;
    const appId = state.phone.foregroundTargetAppId;
    if (ov.adRetryCountdown > 0) return;

    if (!state.deviceOnline) {
      ov.adConfirmNotice = '当前无网络：观看激励广告需要联网，请恢复网络后重试。';
      render();
      return;
    }

    if (state.myTempAccess.pendingRequestByApp[appId]) {
      delete state.myTempAccess.pendingRequestByApp[appId];
      E.addLog(state, `点击确定看广告：先自动撤销了「${state.apps[appId].name}」的待审批申请`);
    }

    if (ov.adOutcomeSim === 'load_fail') {
      ov.step = 'ad_confirm';
      ov.adConfirmNotice = '广告加载失败（原待审批申请保持已撤销），请 10 秒后重试或改找监督人。';
      startRetry10sCountdown();
      render();
      return;
    }

    clearTransientTimers();
    ov.step = 'ad_playing';
    ov.adCountdown = 3;
    ov.adRewardEarned = false;
    render();

    adCountdownId = setInterval(() => {
      if (state.phone.overlay.step !== 'ad_playing') {
        clearInterval(adCountdownId);
        adCountdownId = null;
        return;
      }
      ov.adCountdown = Math.max(0, (ov.adCountdown || 0) - 1);
      if (ov.adCountdown <= 0) {
        clearInterval(adCountdownId);
        adCountdownId = null;
        ov.adRewardEarned = true;
        render();
        const autoOutcome = ov.adOutcomeSim === 'load_fail' ? 'server_confirm' : ov.adOutcomeSim;
        adAutoFinishId = setTimeout(() => {
          adAutoFinishId = null;
          if (state.phone.overlay.step === 'ad_playing') {
            finishAdWatch(autoOutcome);
          }
        }, 650);
        return;
      }
      render();
    }, 1000);
  }

  function finishAdWatch(outcome) {
    clearTransientTimers();
    const ov = state.phone.overlay;
    const appId = state.phone.foregroundTargetAppId;

    if (outcome === 'user_cancel') {
      ov.step = 'ad_confirm';
      ov.adConfirmNotice = '你提前退出了广告（未获奖励），不计次数，可立即重试。';
      render();
      return;
    }
    if (outcome === 'no_on_reward') {
      ov.step = 'ad_confirm';
      ov.adConfirmNotice = '广告已关闭，但本机尚未收到奖励事件（onReward），暂不计次、不触发 3 秒超时确认。';
      ov.lateOnRewardAvailable = true;
      render();
      return;
    }

    ov.step = 'ad_querying';
    ov.lateOnRewardAvailable = false;
    render();

    const waitMs = outcome === 'timeout_3s' ? 3000 : 700;
    queryTimerId = setTimeout(() => {
      if (outcome === 'server_reject') {
        ov.step = 'ad_confirm';
        ov.adConfirmNotice = '服务端明确拒绝本次奖励校验，不计次数，可立即重试。';
        render();
        return;
      }

      const tier = E.drawWheelTier();
      state.myTempAccess.todayAdCount += 1;
      state.myTempAccess.todayAdTotalSeconds += tier.seconds;
      state.myTempAccess.unclaimedAdByApp[appId] = {
        watchId: `watch_${Date.now()}`,
        appId,
        seconds: tier.seconds,
        dateKey: state.myTempAccess.todayDateKey,
        dailyCount: state.myTempAccess.todayAdCount,
        triggerReasons: [...ov.triggerReasons]
      };
      ov.wheelResultSeconds = tier.seconds;
      ov.step = 'wheel';
      ov.wheelSpinning = true;
      ov.wheelAngle = 0;
      const targetAngle = 360 * 7 + (360 - E.getTierMidAngle(tier.seconds));

      E.addLog(
        state,
        `${outcome === 'timeout_3s' ? '等满 3 秒无结果默认确认' : '服务端确认奖励'}：计第 ${state.myTempAccess.todayAdCount}/10 次，抽中 ${E.formatDuration(tier.seconds)}`
      );
      render();

      // Trigger smooth 5-second CSS spin on the next animation frame after wheel mounts at 0deg
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (state.phone.overlay.step !== 'wheel') return;
          ov.wheelAngle = targetAngle;
          const svg = document.querySelector('.wheel-svg');
          if (svg) svg.style.transform = `rotate(${targetAngle}deg)`;
        });
      });

      queryTimerId = setTimeout(() => {
        if (state.phone.overlay.step === 'wheel') {
          state.phone.overlay.wheelSpinning = false;
          state.phone.overlay.step = 'claim';
          render();
        }
      }, 5000);
    }, waitMs);
  }

  function claimAdReward() {
    const appId = state.phone.foregroundTargetAppId;
    const unclaimed = state.myTempAccess.unclaimedAdByApp[appId];
    if (!unclaimed) return;

    state.phone.overlay.step = 'exiting';
    render();

    setTimeout(() => {
      const still = state.myTempAccess.unclaimedAdByApp[appId];
      if (!still) return;
      delete state.myTempAccess.unclaimedAdByApp[appId];
      const now = Date.now();
      const grantId = `grant_${state.grantSeq++}`;
      state.myTempAccess.activeGrantByApp[appId] = {
        source: 'ad',
        grantId,
        appId,
        secondsTotal: still.seconds,
        secondsLeft: still.seconds,
        startedAt: E.formatIsoOffset(now),
        endsAt: E.formatIsoOffset(now + still.seconds * 1000)
      };

      const hasSups = state.mySupervisors.some((s) => s.status === 'active');
      if (hasSups) {
        state.pendingAdGrantsToReport.push({
          grant_id: grantId,
          app: { name: state.apps[appId].name, icon_png_base64: null },
          started_at: E.formatIsoOffset(now),
          duration_seconds: still.seconds,
          trigger_reasons: still.triggerReasons,
          daily_count: still.dailyCount
        });
      }

      state.phone.overlay.visible = false;
      state.phone.overlay.step = 'caught';
      startGrantTicker();
      E.addLog(state, `遮罩已完全消失，正式开始 ${E.formatDuration(still.seconds)} 自然时间倒计时`);
      render();
    }, 450);
  }

  function formatUsageHours(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return `${m} 分钟`;
    if (m === 0) return `${h} 小时`;
    return `${h} 小时 ${m} 分`;
  }

  function renderSystemPermDialog() {
    const kind = state.phone.systemPermDialog;
    if (!kind) return '';

    if (kind === 'post_notifications') {
      return `
        <div class="sys-perm-backdrop">
          <div class="sys-perm-dialog">
            <div class="sys-perm-ico">🔔</div>
            <div class="sys-perm-title">允许「别玩了」向您发送通知吗？</div>
            <div class="sys-perm-actions">
              <button class="sys-perm-btn primary" data-action="perm-answer" data-kind="post_notifications" data-allow="1">允许</button>
              <button class="sys-perm-btn" data-action="perm-answer" data-kind="post_notifications" data-allow="0">不允许</button>
            </div>
          </div>
        </div>
      `;
    }

    if (kind === 'usage_stats') {
      return `
        <div class="sys-perm-backdrop">
          <div class="sys-perm-dialog">
            <div class="sys-perm-ico">📊</div>
            <div class="sys-perm-title">开启「使用情况访问权限」以按使用时长排序？</div>
            <div class="sys-perm-actions">
              <button class="sys-perm-btn primary" data-action="perm-answer" data-kind="usage_stats" data-allow="1">前往开启</button>
              <button class="sys-perm-btn" data-action="perm-answer" data-kind="usage_stats" data-allow="0">暂不开启</button>
            </div>
          </div>
        </div>
      `;
    }

    if (kind === 'ignore_battery_opt') {
      return `
        <div class="sys-perm-backdrop">
          <div class="sys-perm-dialog">
            <div class="sys-perm-ico">🔋</div>
            <div class="sys-perm-title">停止优化电池用量？</div>
            <div class="hint-xs mt-6">系统将允许「别玩了」始终在后台运行</div>
            <div class="sys-perm-actions">
              <button class="sys-perm-btn primary" data-action="perm-answer" data-kind="ignore_battery_opt" data-allow="1">允许</button>
              <button class="sys-perm-btn" data-action="perm-answer" data-kind="ignore_battery_opt" data-allow="0">拒绝</button>
            </div>
          </div>
        </div>
      `;
    }

    return '';
  }

  function renderScheduleEditor(targetType, targetId, schedule, isDraft) {
    const schedMode = !schedule.enabled
      ? 'off'
      : schedule.windows[0] && schedule.windows[0].mode === 'all_day_blocked'
      ? 'all_day'
      : schedule.mode;
    const dAttr = `data-target-type="${targetType}" data-target-id="${targetId}" data-draft="${isDraft ? '1' : ''}"`;
    const dayLabels = ['一', '二', '三', '四', '五', '六', '日'];

    const renderWeekdayPicker = (w, idx) => {
      const ds = (w.weekdays || []).slice().sort((a, b) => a - b).join(',');
      const isAll = ds === '1,2,3,4,5,6,7';
      const isWork = ds === '1,2,3,4,5';
      const isEnd = ds === '6,7';
      return `
        <div class="wd-presets mt-8">
          <button class="wd-pre ${isAll ? 'active' : ''}" data-action="sched-preset-days" ${dAttr} data-widx="${idx}" data-preset="all">每天</button>
          <button class="wd-pre ${isWork ? 'active' : ''}" data-action="sched-preset-days" ${dAttr} data-widx="${idx}" data-preset="work">工作日</button>
          <button class="wd-pre ${isEnd ? 'active' : ''}" data-action="sched-preset-days" ${dAttr} data-widx="${idx}" data-preset="weekend">周末</button>
        </div>
        <div class="wd-circles mt-6">
          ${dayLabels
            .map((lbl, di) => {
              const dayNum = di + 1;
              const on = (w.weekdays || []).includes(dayNum);
              return `<button class="wd-dot ${on ? 'active' : ''}" data-action="sched-toggle-day" ${dAttr} data-widx="${idx}" data-day="${dayNum}">${lbl}</button>`;
            })
            .join('')}
        </div>
      `;
    };

    let bodyHtml = '';
    if (schedMode === 'all_day' && schedule.windows[0]) {
      bodyHtml = `
        <div class="sched-win mt-10">
          <div class="hint-xs">选择全天禁用的星期</div>
          ${renderWeekdayPicker(schedule.windows[0], 0)}
        </div>
      `;
    } else if ((schedMode === 'block' || schedMode === 'allow') && schedule.windows.length) {
      bodyHtml = `
        <div class="clean-stack mt-10">
          ${schedule.windows
            .map((w, idx) => {
              const isNextDay = w.end <= w.start;
              return `
                <div class="sched-win">
                  <div class="row-between">
                    <span class="b-sm">${schedMode === 'allow' ? '可用时段' : '禁用时段'} ${idx + 1}</span>
                    ${schedule.windows.length > 1 ? `<button class="link-danger" data-action="sched-del-win" ${dAttr} data-widx="${idx}">删除</button>` : ''}
                  </div>
                  <div class="time-range-row mt-8">
                    <input type="time" class="time-input" data-time-role="start" ${dAttr} data-widx="${idx}" value="${esc(w.start)}">
                    <span class="hint-xs">至</span>
                    <input type="time" class="time-input" data-time-role="end" ${dAttr} data-widx="${idx}" value="${esc(w.end)}">
                    ${isNextDay ? '<span class="chip amber">次日</span>' : ''}
                  </div>
                  ${renderWeekdayPicker(w, idx)}
                </div>
              `;
            })
            .join('')}
        </div>
        <button class="toy-btn ghost full-w mt-8" data-action="sched-add-win" ${dAttr}>＋ 添加时间段</button>
      `;
    }

    return `
      <div class="toy-card">
        <div class="b-md">时段限制</div>
        <div class="choice-pills mt-8">
          <button class="choice-pill ${schedMode === 'off' ? 'active' : ''}" data-action="sched-set-mode" ${dAttr} data-mode="off">不限</button>
          <button class="choice-pill ${schedMode === 'block' ? 'active' : ''}" data-action="sched-set-mode" ${dAttr} data-mode="block">禁用时段</button>
          <button class="choice-pill ${schedMode === 'allow' ? 'active' : ''}" data-action="sched-set-mode" ${dAttr} data-mode="allow">可用时段</button>
          <button class="choice-pill ${schedMode === 'all_day' ? 'active' : ''}" data-action="sched-set-mode" ${dAttr} data-mode="all_day">全天禁用</button>
        </div>
        ${bodyHtml}
      </div>
    `;
  }

  // =========================================================================
  // SUBVIEWS INSIDE PHONE (ALL CONFIG, ERRORS & DISCLOSURES COVERED)
  // =========================================================================
  function renderSubView() {
    const sv = state.phone.subView;
    const p = state.phone.subViewParams || {};
    if (!sv) return '';

    const wrap = (title, content) => `
      <div class="subview-sheet">
        <div class="subview-header">
          <button class="round-ico-btn" data-action="close-subview" aria-label="返回">←</button>
          <div class="b-md">${esc(title)}</div>
          <span style="width:34px"></span>
        </div>
        <div class="subview-body">${content}</div>
      </div>
    `;

    if (sv === 'add_app') {
      const forGroup = p.forGroup || null;
      const targetGrp = forGroup === '__draft__' ? state.phone.draftNewGroup : (forGroup ? state.groups[forGroup] : null);
      const pageTitle = forGroup ? '选择组内应用' : '添加应用';

      if (!state.installedAppsPermGranted) {
        return wrap(
          pageTitle,
          `
            <div class="toy-card text-center py-24">
              <div style="font-size:36px">📱</div>
              <div class="b-md mt-8">未读取到已安装应用</div>
              <div class="hint-xs mt-6">请前往手机「应用信息 → 权限管理 → 获取应用列表」设为允许后返回刷新</div>
              <button class="toy-btn primary full-w mt-14" data-action="open-system-app-info">前往应用信息</button>
              <button class="toy-btn ghost full-w mt-8" data-action="refresh-installed-apps">刷新列表</button>
            </div>
          `
        );
      }

      const q = (state.phone.appSearchQuery || '').trim().toLowerCase();
      let available = forGroup
        ? E.INSTALLED_APP_CATALOG.filter((a) => !targetGrp || !targetGrp.members.includes(a.id))
        : E.INSTALLED_APP_CATALOG.filter((a) => !state.apps[a.id]);
      if (q) {
        available = available.filter(
          (a) => a.name.toLowerCase().includes(q) || a.packageName.toLowerCase().includes(q)
        );
      }
      if (state.usageStatsPermGranted) {
        available.sort((a, b) => (b.recentUsageMinutes || 0) - (a.recentUsageMinutes || 0));
      } else {
        available.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
      }

      return wrap(
        pageTitle,
        `
          <div class="search-bar">
            <span class="search-ico">🔍</span>
            <input id="app-search-input" class="search-input" placeholder="搜索应用名称" value="${esc(state.phone.appSearchQuery || '')}">
            ${state.phone.appSearchQuery ? '<button class="search-clear" data-action="clear-app-search" aria-label="清空">✕</button>' : ''}
          </div>
          ${
            !state.usageStatsPermGranted
              ? `
            <div class="strip warn">
              <span>📊 开启使用情况权限以按时长排序</span>
              <button class="strip-btn" data-action="request-usage-stats-perm">去开启</button>
            </div>
          `
              : ''
          }
          <div id="add-app-results" class="clean-stack">
            ${
              available.length
                ? available
                    .map(
                      (a) => `
                  <div class="toy-card row-between">
                    <div class="row-gap">
                      <span style="font-size:24px">${a.icon}</span>
                      <div>
                        <div class="b-sm">${esc(a.name)}</div>
                        ${state.usageStatsPermGranted ? `<div class="hint-xs">近期使用 ${formatUsageHours(a.recentUsageMinutes)}</div>` : ''}
                      </div>
                    </div>
                    <button class="pill primary" data-action="${forGroup ? 'do-add-app-to-group' : 'do-add-app'}" data-app-id="${a.id}" data-for-group="${esc(forGroup || '')}">${forGroup ? '＋ 加入' : '＋ 添加'}</button>
                  </div>
                `
                    )
                    .join('')
                : `<div class="toy-card text-center hint-xs py-18">${q ? '未找到匹配应用' : '已全部添加'}</div>`
            }
          </div>
        `
      );
    }

    if (sv === 'create_group' || sv === 'group_editor') {
      const isDraft = sv === 'create_group';
      const g = isDraft ? state.phone.draftNewGroup : state.groups[p.groupId || 'grp_a'];
      if (!g) return '';
      const dAttr = `data-group-id="${esc(g.id)}" data-draft="${isDraft ? '1' : ''}"`;

      return wrap(
        isDraft ? '新建分组' : (g.localName || '编辑分组'),
        `
          ${state.phone.formError ? `<div class="toy-card danger-card"><div class="b-sm" style="color:var(--danger)">⚠️ ${esc(state.phone.formError)}</div></div>` : ''}
          <div class="toy-card">
            <div class="b-md">分组名称</div>
            <input id="group-name-input" class="toy-input mt-8" placeholder="例如：摸鱼三件套" value="${esc(g.localName)}" ${dAttr}>
          </div>
          <div class="toy-card">
            <div class="row-between">
              <div class="b-md">每日共享额度</div>
              <button class="pill ${g.dailyQuota.enabled ? 'primary' : 'ghost'}" data-action="toggle-group-quota-enabled" ${dAttr}>${g.dailyQuota.enabled ? '已开启' : '未开启'}</button>
            </div>
            ${
              g.dailyQuota.enabled
                ? `
              ${!isDraft ? `<div class="hint-xs mt-4">今日已用 ${g.usedMinutesToday}/${g.dailyQuota.effectiveMinutes} 分钟</div>` : ''}
              <div class="choice-pills mt-10">
                ${[30, 60, 90, 120]
                  .map((m) => `<button class="choice-pill ${g.dailyQuota.minutes === m ? 'active' : ''}" data-action="set-group-quota" ${dAttr} data-minutes="${m}">${m} 分钟</button>`)
                  .join('')}
              </div>
              <div class="row-gap mt-8">
                <input id="custom-group-quota-input" type="number" class="toy-input" placeholder="自定义分钟" value="${g.dailyQuota.minutes}">
                <button class="pill primary" data-action="save-custom-group-quota" ${dAttr}>应用</button>
              </div>
            `
                : ''
            }
          </div>
          ${renderScheduleEditor('group', g.id, g.schedule, isDraft)}
          <div class="toy-card">
            <div class="sec-h mb-6">组内应用</div>
            ${
              Object.values(state.apps).length
                ? Object.values(state.apps)
                    .map((a) => {
                      const on = g.members.includes(a.id);
                      return `
                        <div class="clean-row">
                          <span>${a.icon} ${esc(a.name)}</span>
                          <button class="pill ${on ? 'primary' : 'ghost'}" data-action="toggle-group-member" ${dAttr} data-app-id="${a.id}">${on ? '已加入' : '+ 加入'}</button>
                        </div>
                      `;
                    })
                    .join('')
                : '<div class="hint-xs py-18 text-center">暂未添加应用</div>'
            }
            <button class="toy-btn ghost full-w mt-8" data-action="open-subview" data-subview="add_app" data-for-group="${isDraft ? '__draft__' : esc(g.id)}">＋ 添加其他应用</button>
          </div>
          ${
            isDraft
              ? `<button class="toy-btn primary big full-w" data-action="do-create-group">创建分组</button>`
              : `<button class="toy-btn danger-ghost full-w" data-action="delete-group-rule" data-group-id="${esc(g.id)}">${g.pendingDeleteAtMidnight ? '撤销删除' : '删除分组'}</button>`
          }
        `
      );
    }

    if (sv === 'notifications_inbox') {
      return wrap(
        '提醒',
        `
          ${
            state.notifications.length
              ? state.notifications
                  .map(
                    (n) => `
                <button class="toy-card notif-card" data-action="open-notification" data-notif-id="${n.id}">
                  <div class="row-between">
                    <span class="chip ${n.type === 'attention' ? 'red' : n.type === 'rule_change' ? 'amber' : 'blue'}">${n.type === 'attention' ? '异常提醒' : n.type === 'rule_change' ? '规则变更' : '广告放行'}</span>
                    <span class="hint-xs">${esc(n.time)}</span>
                  </div>
                  <div class="b-sm text-left mt-6">${esc(n.title)}</div>
                  <div class="hint-xs text-left mt-2">${esc(n.body)}</div>
                </button>
              `
                  )
                  .join('')
              : '<div class="toy-card text-center hint-xs py-18">暂无提醒</div>'
          }
        `
      );
    }

    if (sv === 'revoke_confirm') {
      const person = state.supervisedPeople.find((x) => x.pairId === p.pairId);
      if (!person) return '';
      const pName = V.userDisplayName(person);
      return wrap(
        `不盯「${pName}」了？`,
        `
          <div class="toy-card danger-card">
            <div class="b-md">单方面解除这段配对</div>
            <ul class="clean-bullets mt-6">
              <li>解除后立即停止查看「${esc(pName)}」的心跳与提醒；</li>
              <li>对方<strong>不会</strong>收到“已解除配对”的通知；</li>
              <li>若你之前已批准过临时放行，对方待执行/执行中的放行仍保留原期限；</li>
              <li>恢复关系需重新生成并输入配对码。</li>
            </ul>
          </div>
          <div class="row-gap mt-6">
            <button class="toy-btn ghost flex-1" data-action="close-subview">先算了</button>
            <button class="toy-btn danger-fill flex-1" data-action="confirm-revoke-pair" data-pair-id="${person.pairId}">确认解除</button>
          </div>
        `
      );
    }

    if (sv === 'sharing_disclosure') {
      const needConfirm = p.mode === 'confirm_generate' || state.sharingScopeConfirmedVersion < state.sharingScopeLatestVersion;
      const isExpanded = state.sharingScopeConfirmedVersion > 0 && state.sharingScopeConfirmedVersion < state.sharingScopeLatestVersion;
      return wrap(
        isExpanded ? '共享范围有更新，请再确认一次' : '找人盯我前，先说清楚',
        `
          ${isExpanded ? `<div class="strip warn"><span>共享内容比上次有扩大，重新确认前仍沿用原范围。</span></div>` : ''}
          <div class="toy-card">
            <div class="b-md">👀 本机所有监督人可以看到什么？</div>
            <ul class="clean-bullets mt-6">
              <li><strong>守门状态与最近 50 次报到记录</strong>（含配对前留存的历史心跳；仅配对后新增的才会触发规则变更与广告放行提醒）；</li>
              <li><strong>自律规则变更</strong>：两次报到间有差异的设定值（单应用显示名称和图标；分组只显示「分组 A（3 个应用）」，不暴露组名和完整成员列表）；</li>
              <li><strong>广告放行记录</strong>（时间、时长、原因、当日次数、应用名称和图标）及你主动提交的放行申请。</li>
            </ul>
          </div>
          <div class="toy-card danger-card">
            <div class="b-md">⚠️ 两条铁规矩</div>
            <ul class="clean-bullets mt-6">
              <li>监督人<strong>不能</strong>远程控制手机、改你的规则，也看不到屏幕内容、包名或实际使用时长；</li>
              <li><strong>配对成功后，只有监督人可以主动解除这段配对关系</strong>，被监督人无法反向撤销。</li>
            </ul>
          </div>
          ${
            needConfirm
              ? `
            <div class="row-gap mt-6">
              <button class="toy-btn ghost flex-1" data-action="close-subview">取消</button>
              <button class="toy-btn primary flex-1" data-action="confirm-sharing-and-generate">我已了解，生成配对码</button>
            </div>
          `
              : `<button class="toy-btn ghost full-w" data-action="close-subview">知道了</button>`
          }
        `
      );
    }

    if (sv === 'pairing_center') {
      const mySups = state.mySupervisors.filter((s) => s.status === 'active');
      return wrap(
        '好友配对',
        `
          ${
            state.localSelfDisciplineSupported
              ? `
            <div class="toy-card">
              <div class="row-between">
                <div class="b-md">让好友监督我</div>
                <button class="link-txt" data-action="open-subview" data-subview="sharing_disclosure" data-mode="view" data-from="pairing_center">共享说明</button>
              </div>
              ${
                state.activePairingCode
                  ? `
                <div class="code-ticket mt-8 ${state.activePairingCode.expired ? 'expired' : ''}">
                  <div class="code-big">${esc(state.activePairingCode.code)}</div>
                  <div class="hint-xs">${state.activePairingCode.expired ? '已过期' : `${state.activePairingCode.expiresInMin} 分钟内有效`}</div>
                  ${!state.activePairingCode.expired ? `<div class="mt-8"><button class="pill ghost" data-action="cancel-pairing-code">取消</button></div>` : ''}
                </div>
              `
                  : ''
              }
              <button class="toy-btn primary full-w mt-10" data-action="start-generate-code">${state.activePairingCode ? '重新生成配对码' : '生成配对码'}</button>
            </div>
          `
              : ''
          }
          <div class="toy-card">
            <div class="b-md">我去监督好友</div>
            ${state.pairSubmitError ? `<div class="warn-bubble mt-6">⚠️ ${esc(state.pairSubmitError)}</div>` : ''}
            <div class="row-gap mt-8">
              <input id="input-pair-code" class="toy-input" placeholder="输入 6 位配对码" maxlength="8" value="849201">
              <button class="toy-btn primary" ${state.pairRateLimitSeconds > 0 ? 'disabled' : ''} data-action="submit-pair-code">${state.pairRateLimitSeconds > 0 ? `${state.pairRateLimitSeconds}s` : '申请'}</button>
            </div>
          </div>
          ${
            mySups.length
              ? `
            <div class="toy-card">
              <div class="sec-h mb-6">监督我的人</div>
              ${mySups
                .map(
                  (s) => `
                <div class="clean-row">
                  <div class="row-gap">
                    <div class="face sm">${V.renderAvatarImg(s)}</div>
                    <div><div class="b-sm">${esc(V.userDisplayName(s))}</div><div class="hint-xs">${esc(s.pairedAt)}</div></div>
                  </div>
                  <span class="chip good">监督中</span>
                </div>
              `
                )
                .join('')}
            </div>
          `
              : ''
          }
        `
      );
    }

    if (sv === 'rule_editor') {
      const isDraft = !!p.isDraft && state.phone.draftNewApp && state.phone.draftNewApp.id === p.appId;
      const app = isDraft ? state.phone.draftNewApp : state.apps[p.appId || 'douyin'];
      if (!app) return '';
      const draftGroups = isDraft ? (app.draftGroupIds || []) : [];

      return wrap(
        `${app.icon} ${app.name}`,
        `
          ${state.phone.formError ? `<div class="toy-card danger-card"><div class="b-sm" style="color:var(--danger)">⚠️ ${esc(state.phone.formError)}</div></div>` : ''}
          <div class="toy-card">
            <div class="row-between">
              <div class="b-md">每日额度</div>
              <button class="pill ${app.dailyQuota.enabled ? 'primary' : 'ghost'}" data-action="toggle-app-quota-enabled" data-app-id="${app.id}" data-draft="${isDraft ? '1' : ''}">${app.dailyQuota.enabled ? '已开启' : '未开启'}</button>
            </div>
            ${
              app.dailyQuota.enabled
                ? `
              ${!isDraft ? `<div class="hint-xs mt-4">今日已用 ${app.usedMinutesToday}/${app.dailyQuota.effectiveMinutes} 分钟</div>` : ''}
              <div class="choice-pills mt-10">
                ${[15, 30, 60, 90]
                  .map((m) => `<button class="choice-pill ${app.dailyQuota.minutes === m ? 'active' : ''}" data-action="set-app-quota" data-app-id="${app.id}" data-draft="${isDraft ? '1' : ''}" data-minutes="${m}">${m} 分钟</button>`)
                  .join('')}
              </div>
              <div class="row-gap mt-8">
                <input id="custom-quota-input" type="number" class="toy-input" placeholder="自定义分钟" value="${app.dailyQuota.minutes}">
                <button class="pill primary" data-action="save-custom-quota" data-app-id="${app.id}" data-draft="${isDraft ? '1' : ''}">应用</button>
              </div>
            `
                : ''
            }
          </div>
          ${renderScheduleEditor('app', app.id, app.schedule, isDraft)}
          <div class="toy-card">
            <div class="b-md mb-6">所属分组</div>
            ${Object.values(state.groups)
              .map((g) => {
                const on = isDraft ? draftGroups.includes(g.id) : g.members.includes(app.id);
                return `
                  <div class="clean-row">
                    <span>${esc(g.localName)}</span>
                    <button class="pill ${on ? 'primary' : 'ghost'}" data-action="toggle-app-in-group" data-app-id="${app.id}" data-group-id="${g.id}" data-draft="${isDraft ? '1' : ''}">${on ? '已加入' : '+ 加入'}</button>
                  </div>
                `;
              })
              .join('')}
          </div>
          ${
            isDraft
              ? `<button class="toy-btn primary big full-w" data-action="commit-new-app">完成添加</button>`
              : `<button class="toy-btn danger-ghost full-w" data-action="delete-app-rule" data-app-id="${app.id}">${app.pendingDeleteAtMidnight ? '撤销移出' : '移出黑名单'}</button>`
          }
        `
      );
    }

    if (sv === 'settings_drawer') {
      return wrap(
        '设置',
        `
          <div class="toy-card">
            <button class="menu-row" data-action="open-subview" data-subview="permissions_guide" data-from="settings">
              <span>权限设置指引</span>
              <span class="hint-xs">›</span>
            </button>
            ${
              state.localSelfDisciplineSupported
                ? `
              <button class="menu-row" data-action="open-subview" data-subview="accessibility_guide" data-from="settings">
                <span>无障碍设置指引</span>
                <span class="hint-xs">›</span>
              </button>
            `
                : ''
            }
            <button class="menu-row" data-action="open-subview" data-subview="privacy_settings" data-from="settings">
              <span>隐私政策与广告 SDK</span>
              <span class="hint-xs">›</span>
            </button>
          </div>
        `
      );
    }

    if (sv === 'permissions_guide') {
      const a14 = state.localSelfDisciplineSupported;
      return wrap(
        '权限设置指引',
        `
          <div class="toy-card">
            <div class="row-between">
              <div class="b-md">通知权限</div>
              <button class="pill ${state.notificationPermissionGranted ? 'good' : 'primary'}" data-action="request-notif-perm">${state.notificationPermissionGranted ? '已允许' : '去开启'}</button>
            </div>
            <div class="hint-xs mt-4">接收好友的放行申请、审批结果和异常提醒，点击直接弹出系统授权。</div>
          </div>
          ${
            a14
              ? `
            <div class="toy-card">
              <div class="row-between">
                <div class="b-md">忽略电池优化</div>
                <button class="pill ${state.batteryOptIgnored ? 'good' : 'primary'}" data-action="request-battery-opt">${state.batteryOptIgnored ? '已放行' : '去开启'}</button>
              </div>
              <div class="hint-xs mt-4">防止锁屏或切到后台后被系统停掉，点击直接弹出系统确认框设为无限制。</div>
            </div>
            <div class="toy-card">
              <div class="row-between">
                <div class="b-md">使用情况访问权限</div>
                <button class="pill ${state.usageStatsPermGranted ? 'good' : 'primary'}" data-action="request-usage-stats-perm">${state.usageStatsPermGranted ? '已开启' : '去开启'}</button>
              </div>
              <div class="hint-xs mt-4">添加黑名单时按近期使用时长排序，点击直达系统「使用情况访问权限」页开启。</div>
            </div>
            <div class="toy-card">
              <div class="row-between">
                <div class="b-md">系统应用设置</div>
                <button class="pill primary" data-action="open-system-app-info">前往设置</button>
              </div>
              <div class="hint-xs mt-4">以下设置在不同品牌手机中路径不同，请在系统「应用信息」页中核对：</div>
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
                  <div class="hint-xs">权限管理 → 获取应用列表 → 允许（若添加应用时列表为空请手动开启）</div>
                </div>
              </div>
            </div>
            <div class="toy-card">
              <div class="b-md">锁定后台卡片</div>
              <div class="hint-xs mt-4">打开手机「最近任务」，下拉或长按「别玩了」卡片点击锁头图标锁定，避免一键清理时误杀。</div>
            </div>
          `
              : ''
          }
        `
      );
    }

    if (sv === 'accessibility_guide') {
      return wrap(
        '无障碍设置指引',
        `
          <div class="toy-card">
            <div class="row-between">
              <div class="b-md">无障碍服务</div>
              <button class="pill ${state.accessibilityEnabled ? 'good' : 'primary'}" data-action="toggle-accessibility">${state.accessibilityEnabled ? '已开启' : '去开启'}</button>
            </div>
            <div class="hint-xs mt-6">仅用于识别当前打开的应用与窗口位置，并在达到限制时显示遮罩。不读取聊天记录、密码、页面文字或通话内容，也不代替你操作手机。</div>
          </div>
          <div class="toy-card">
            <div class="b-md">开启步骤</div>
            <ol class="clean-bullets mt-6">
              <li>点上方「去开启」进入 <strong>系统设置 → 无障碍 → 已下载的应用 → 别玩了</strong>，打开服务开关。</li>
              <li><strong>如果开关变灰无法点击</strong>：先打开 <strong>应用信息 → 右上角 ⋮ 更多 → 允许受限制的设置</strong>，验证锁屏密码或指纹后再返回开启。</li>
            </ol>
            <div class="clean-row mt-8">
              <span class="hint-xs">需要调整受限制的设置？</span>
              <button class="pill ghost" data-action="open-system-app-info">打开应用信息</button>
            </div>
          </div>
        `
      );
    }

    if (sv === 'privacy_settings') {
      return wrap(
        '隐私政策与广告 SDK',
        `
          <div class="toy-card">
            <div class="b-md">隐私与权限边界</div>
            <ul class="clean-bullets mt-6">
              <li>无障碍服务仅识别前台应用和窗口位置，不读取聊天记录、密码、页面文字或通话内容。</li>
              <li>已安装应用列表与近期使用时长仅在本机用于展示和排序，不会上传至服务端。</li>
            </ul>
          </div>
          <div class="toy-card">
            <div class="b-md">uni-ad 激励广告 SDK</div>
            <div class="hint-xs mt-6">仅在你主动点击观看广告放行时请求广告，不会共享你的受限应用列表、配对关系或求放行留言。</div>
          </div>
        `
      );
    }

    if (sv === 'approval_inbox') {
      const person = state.supervisedPeople.find((x) => x.pairId === p.pairId) || state.supervisedPeople[0];
      const req = person && person.pendingRequest;
      if (!req || req.status !== 'pending') {
        return wrap('放行审批', '<div class="toy-card hint-xs text-center">这条申请已经处理或过期啦。</div>');
      }
      const pName = V.userDisplayName(person);
      return wrap(
        `给「${pName}」批几分钟？`,
        `
          ${state.phone.formError ? `<div class="toy-card danger-card"><div class="b-sm" style="color:var(--danger)">⚠️ ${esc(state.phone.formError)}</div></div>` : ''}
          <div class="toy-card">
            <div class="row-gap">
              <div class="face">${V.renderAvatarImg(person)}</div>
              <div>
                <div class="b-md">${esc(pName)} 求放行 ${req.appIcon} ${esc(req.appName)}</div>
                <div class="hint-xs">${esc(req.requestedAt)} · ${req.triggerReasons.map((r) => E.TRIGGER_REASON_LABELS[r]).join('、')}</div>
              </div>
            </div>
            <div class="speech mt-10">“${esc(req.message)}”</div>
            <div class="hint-xs mt-8">他今天已看 <strong>${req.todayAdCount} 次</strong> 广告，累计 <strong>${E.formatDuration(req.todayAdTotalSeconds)}</strong></div>
          </div>
          <div class="toy-card">
            <div class="b-md">放行时长（分钟）</div>
            <div class="row-gap mt-10">
              <input id="approve-minutes-input" type="number" min="1" max="60" value="15" class="toy-input">
              <button class="toy-btn primary" data-action="approve-request-custom" data-pair-id="${person.pairId}">批准</button>
            </div>
            <button class="toy-btn ghost full-w mt-10" data-action="ignore-request" data-pair-id="${person.pairId}">忽略</button>
          </div>
        `
      );
    }

    if (sv === 'my_requests') {
      const reqs = Object.values(state.myTempAccess.pendingRequestByApp);
      const exps = Object.values(state.myTempAccess.expiredRequestByApp);
      const aprs = Object.values(state.myTempAccess.pendingApprovalByApp);
      const obs = Object.values(state.myTempAccess.obsoleteApprovalByApp);

      return wrap(
        '临时放行',
        `
          ${reqs
            .map((r) => {
              const a = state.apps[r.appId];
              return `
                <div class="toy-card warm-tint">
                  <div class="b-md">⏳ ${a.icon} ${esc(a.name)} · 等待审批</div>
                  ${r.message ? `<div class="hint-xs mt-4">“${esc(r.message)}”</div>` : ''}
                  <button class="toy-btn danger-ghost full-w mt-10" data-action="cancel-my-request" data-app-id="${r.appId}">取消申请</button>
                </div>
              `;
            })
            .join('')}
          ${exps
            .map((e) => {
              const a = state.apps[e.appId];
              return `
                <div class="toy-card">
                  <div class="b-md">⌛ ${a.icon} ${esc(a.name)} · 申请已过期</div>
                </div>
              `;
            })
            .join('')}
          ${aprs
            .map((ap) => {
              const a = state.apps[ap.appId];
              return `
                <div class="toy-card good-tint">
                  <div class="b-md">🎉 ${esc(ap.supervisorName)}已批准 ${a.icon} ${esc(a.name)} ${ap.minutes} 分钟</div>
                  <div class="hint-xs mt-4">30 分钟内重进「${esc(a.name)}」生效</div>
                  <button class="toy-btn primary full-w mt-10" data-action="launch-target-app" data-app-id="${ap.appId}" data-mode="open">打开 ${esc(a.name)}</button>
                </div>
              `;
            })
            .join('')}
          ${obs
            .map((o) => {
              const a = state.apps[o.appId];
              return `
                <div class="toy-card">
                  <div class="b-md">💨 ${a.icon} ${esc(a.name)} · 批准已失效</div>
                </div>
              `;
            })
            .join('')}
          ${!reqs.length && !exps.length && !aprs.length && !obs.length ? '<div class="toy-card hint-xs text-center">暂无放行记录</div>' : ''}
        `
      );
    }

    return '';
  }

  // =========================================================================
  // WHEEL SVG + TARGET APP + OVERLAY (WITH RETRY, BROKEN-MEME, MUTE, OFFLINE!)
  // =========================================================================
  function renderWheelSvg(angleDeg, spinning) {
    const cx = 110;
    const cy = 110;
    const r = 98;
    const colors = ['#FF6B2B', '#FFC145', '#36B37E', '#4C9AFF', '#FF4D6D', '#9B5DE5', '#FF85A1', '#00BBF9', '#FF9F1C'];
    let startDeg = -90;
    const slices = E.WHEEL_TIERS.map((t, i) => {
      const endDeg = startDeg + t.angle;
      const rad1 = (startDeg * Math.PI) / 180;
      const rad2 = (endDeg * Math.PI) / 180;
      const x1 = cx + r * Math.cos(rad1);
      const y1 = cy + r * Math.sin(rad1);
      const x2 = cx + r * Math.cos(rad2);
      const y2 = cy + r * Math.sin(rad2);
      const large = t.angle > 180 ? 1 : 0;
      const midRad = (((startDeg + endDeg) / 2) * Math.PI) / 180;
      const lx = cx + r * 0.67 * Math.cos(midRad);
      const ly = cy + r * 0.67 * Math.sin(midRad);
      const label = t.angle >= 18 ? `${t.seconds}s` : '';
      startDeg = endDeg;
      return `
        <path d="M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z" fill="${colors[i % colors.length]}" stroke="#2B2118" stroke-width="2"/>
        ${label ? `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" fill="#fff" font-size="11.5" font-weight="900" text-anchor="middle" dominant-baseline="middle" style="text-shadow:0 1px 2px rgba(0,0,0,0.45)">${label}</text>` : ''}
      `;
    }).join('');

    const bulbs = Array.from({ length: 16 }, (_, idx) => {
      const a = (idx * 360) / 16;
      return `<span class="wheel-bulb ${idx % 2 === 0 ? 'odd' : 'even'}" style="transform: rotate(${a}deg) translateY(-116px)"></span>`;
    }).join('');

    return `
      <div class="wheel-marquee">
        ${bulbs}
        <div class="wheel-wrap">
          <div class="wheel-pointer">▼</div>
          <svg viewBox="0 0 220 220" class="wheel-svg ${spinning ? 'spinning' : ''}" style="transform: rotate(${angleDeg}deg)">
            <circle cx="110" cy="110" r="105" fill="#2B2118"/>
            ${slices}
            <circle cx="110" cy="110" r="24" fill="#2B2118" stroke="#FFD166" stroke-width="3.5"/>
            <text x="110" y="111" fill="#FFD166" font-size="12" font-weight="900" text-anchor="middle" dominant-baseline="middle">命运</text>
          </svg>
        </div>
      </div>
    `;
  }

  function getClaimPrankCopy(seconds) {
    const dur = E.formatDuration(seconds);
    const wm = ASSETS.wheelMemes || {};
    if (seconds <= 60) {
      return {
        tierKey: 'laugh',
        memePath: './wheel-memes/01-laugh.jpg',
        memeFb: wm.laugh || '',
        badge: '哈哈哈哈',
        taunt: `就给 ${dur}！够刷两条视频不？😏`,
        btn: '行吧，认领！'
      };
    }
    if (seconds <= 120) {
      return {
        tierKey: 'mercy',
        memePath: './wheel-memes/02-emperor.jpg',
        memeFb: wm.mercy || '',
        badge: '大发慈悲',
        taunt: `赏你 ${dur}，赶紧看别磨蹭 😼`,
        btn: '行吧，认领！'
      };
    }
    if (seconds <= 210) {
      return {
        tierKey: 'lucky',
        memePath: './wheel-memes/03-facepalm.jpg',
        memeFb: wm.lucky || '',
        badge: '手气还行',
        taunt: `居然转到了 ${dur}，算你走运！`,
        btn: '赶紧认领！'
      };
    }
    return {
      tierKey: 'jackpot',
      memePath: './wheel-memes/04-shock.jpg',
      memeFb: wm.jackpot || '',
      badge: '欧皇附体',
      taunt: `居然抽中了 ${dur}？！今天算你赢 😱`,
      btn: '爽！立刻认领'
    };
  }

  function renderTargetAppAndOverlay() {
    const appId = state.phone.foregroundTargetAppId;
    if (!appId) return '';
    const app = state.apps[appId];
    const ov = state.phone.overlay;
    const activeGrant = state.myTempAccess.activeGrantByApp[appId];
    const hasPendingReq = !!state.myTempAccess.pendingRequestByApp[appId];
    const hasSups = state.serviceFeaturesVisible && state.loggedIn && state.mySupervisors.some((s) => s.status === 'active');
    const receipt = state.myTempAccess.receiptByApp[appId];

    let overlayContent = '';
    if (ov.visible) {
      const reasonsText = ov.triggerReasons.map((r) => E.TRIGGER_REASON_LABELS[r]).join(' · ');

      if (ov.step === 'caught') {
        const meme = ov.caughtMeme || pickMeme('01-被抓到了');
        overlayContent = `
          <div class="meme-card">
            ${
              ov.brokenMemeFallback
                ? `<div class="broken-meme-box"><div style="font-size:40px">🐱</div></div>`
                : renderMemeImg(meme, '搞怪表情包')
            }
            <div class="meme-caption">${esc(meme.caption)}</div>
            <div class="meme-reason">${app.icon} ${esc(app.name)} · ${esc(reasonsText)}</div>
            ${receipt ? `<div class="receipt-tag">🧾 今日广告放行 ${receipt.count} 次 · 累计 ${E.formatDuration(receipt.totalSeconds)}</div>` : ''}
            ${hasPendingReq ? `<div class="pending-bubble">⏳ 等待监督人审批中</div>` : ''}
            <button class="toy-btn primary big full-w mt-12" data-action="overlay-more-time">再给我一点时间</button>
          </div>
        `;
      } else if (ov.step === 'choose_method') {
        overlayContent = `
          <div class="meme-card">
            <div class="b-lg text-center">临时放行「${esc(app.name)}」</div>
            ${hasSups && !hasPendingReq ? `<button class="toy-btn primary big full-w mt-12" data-action="overlay-choose-supervisor">🙏 向监督人申请</button>` : ''}
            <button class="toy-btn ${hasSups && !hasPendingReq ? 'ghost' : 'primary'} big full-w mt-8" data-action="overlay-choose-ad">
              🎬 看广告放行
            </button>
            <div class="text-center mt-10"><button class="link-txt" data-action="overlay-back-caught">返回</button></div>
          </div>
        `;
      } else if (ov.step === 'request_form') {
        overlayContent = `
          <div class="meme-card">
            <div class="b-lg">🙏 向监督人申请</div>
            ${ov.requestSubmitError ? `<div class="warn-bubble mt-6">⚠️ ${esc(ov.requestSubmitError)}</div>` : ''}
            <textarea id="overlay-request-msg" class="toy-textarea mt-10" rows="3" placeholder="写一句理由（可选）">查一条菜谱，看完马上退！</textarea>
            <button class="toy-btn primary big full-w mt-10" data-action="submit-my-request">发送申请</button>
            <div class="text-center mt-8"><button class="link-txt" data-action="overlay-back-caught">返回</button></div>
          </div>
        `;
      } else if (ov.step === 'ad_confirm') {
        const meme = ov.adConfirmMeme || pickMeme('02-又想放行');
        const primaryLabel =
          ov.adRetryCountdown > 0
            ? `重新尝试（${ov.adRetryCountdown}s）`
            : '确定看广告';
        overlayContent = `
          <div class="meme-card scroll-y">
            ${renderMemeImg(meme, '又想放行')}
            <div class="meme-caption">${esc(ov.adConfirmCopy || meme.caption)}</div>
            ${ov.adConfirmNotice ? `<div class="warn-bubble mt-6">${esc(ov.adConfirmNotice)}</div>` : ''}
            ${hasPendingReq ? `<div class="pending-bubble mt-6">确定后将取消本应用的待审批申请</div>` : ''}
            ${hasSups ? '<div class="hint-xs text-center mt-6">放行记录将同步给监督人</div>' : ''}
            <button class="toy-btn primary big full-w mt-12" ${ov.adRetryCountdown > 0 ? 'disabled' : ''} data-action="confirm-watch-ad">${primaryLabel}</button>
            <div class="row-gap mt-8 justify-center">
              ${ov.adRetryCountdown > 0 && hasSups ? `<button class="link-txt" data-action="overlay-choose-supervisor">改找监督人</button>` : ''}
              <button class="link-txt" data-action="overlay-back-caught">取消</button>
            </div>
          </div>
        `;
      } else if (ov.step === 'ad_querying') {
        overlayContent = `
          <div class="meme-card text-center py-18">
            <img src="${ASSETS.loadingGif}" alt="确认中" class="loading-cat">
            <div class="b-md mt-10">确认中…</div>
          </div>
        `;
      } else if (ov.step === 'wheel') {
        overlayContent = `
          <div class="wheel-stage-card text-center">
            <div class="prank-top">
              <img src="${ASSETS.appIcon}" alt="耄耋偷笑" class="prank-cat">
              <div class="prank-bubble">
                <div class="prank-headline">嘿嘿，我可没说放行多久 😈</div>
                <div class="prank-sub">看你手气咯，转盘决定你的命运～</div>
              </div>
            </div>
            ${renderWheelSvg(ov.wheelAngle, ov.wheelSpinning)}
            <div class="wheel-status-pill">🎰 正在疯狂决定你的命运…</div>
          </div>
        `;
      } else if (ov.step === 'claim') {
        const prank = getClaimPrankCopy(ov.wheelResultSeconds);
        overlayContent = `
          <div class="wheel-stage-card claim-mode text-center">
            <div class="claim-badge">${esc(prank.badge)}</div>
            <img src="${esc(prank.memePath)}" data-fb="${esc(prank.memeFb)}" alt="${esc(prank.badge)}" class="claim-meme" onerror="this.onerror=null;if(this.dataset.fb)this.src=this.dataset.fb;">
            <div class="claim-num-pop">${E.formatDuration(ov.wheelResultSeconds)}</div>
            <div class="claim-taunt">${esc(prank.taunt)}</div>
            <button class="toy-btn primary big full-w mt-14" data-action="claim-ad-reward">${esc(prank.btn)}</button>
          </div>
        `;
      } else if (ov.step === 'exiting') {
        overlayContent = `<div class="meme-card text-center py-18"><img src="${ASSETS.loadingGif}" alt="退场中" class="loading-cat sm"></div>`;
      } else if (ov.step === 'capped') {
        const meme = ov.adConfirmMeme || pickMeme('03-自控力耗尽');
        overlayContent = `
          <div class="meme-card text-center">
            <span class="chip red">今日广告放行已用完</span>
            ${renderMemeImg(meme, '自控力耗尽', 'mt-8')}
            <div class="meme-caption">${esc(meme.caption)}</div>
            ${hasSups && !hasPendingReq ? `<button class="toy-btn ghost full-w mt-10" data-action="overlay-choose-supervisor">改找监督人</button>` : ''}
          </div>
        `;
      }
    }

    const fakeApp =
      appId === 'wechat'
        ? `<div class="fake-app"><div class="face lg">🦊</div><div class="b-lg mt-8" style="color:#fff">阿哲 · 微信语音通话</div></div>`
        : `<div class="fake-app">
            <div style="font-size:38px">${app.icon}</div>
            <div class="b-lg mt-6" style="color:#fff">${esc(app.name)}</div>
            ${
              activeGrant
                ? `<div class="grant-chip mt-10">⏱️ 剩 ${E.formatDuration(activeGrant.secondsLeft)}</div>`
                : ''
            }
          </div>`;

    const isFullscreenAd = ov.visible && ov.step === 'ad_playing';
    const adSecs = typeof ov.adCountdown === 'number' ? ov.adCountdown : 3;
    const adPct = ov.adRewardEarned ? 100 : Math.round(((3 - adSecs) / 3) * 100);
    const adFinishedOutcome = ov.adOutcomeSim === 'load_fail' ? 'server_confirm' : ov.adOutcomeSim;

    const fullscreenAdHtml = isFullscreenAd
      ? `
        <div class="fullscreen-ad-layer">
          <div class="ad-fs-topbar">
            <span class="ad-countdown-pill ${ov.adRewardEarned ? 'done' : ''}">
              ${ov.adRewardEarned ? '✓ 已获得奖励' : `广告 · ${adSecs}s 后领奖`}
            </span>
            <button class="ad-fs-close" data-action="finish-ad" data-outcome="${ov.adRewardEarned ? esc(adFinishedOutcome) : 'user_cancel'}" aria-label="关闭广告">
              ${ov.adRewardEarned ? '跳过' : '✕'}
            </button>
          </div>
          <div class="ad-fs-stage">
            <div class="ad-fs-poster">
              <div class="ad-fs-emoji">🎮</div>
              <div class="ad-fs-title">超解压合成大猫猫</div>
              <div class="ad-fs-sub">全屏激励视频播放中</div>
            </div>
            <div class="ad-fs-hint">${ov.adRewardEarned ? '正在返回应用并自动领取奖励…' : '完整观看后自动返回领奖'}</div>
          </div>
          <div class="ad-fs-footer">
            <div class="ad-fs-card">
              <div class="ad-fs-app-ico">🐱</div>
              <div class="flex-1">
                <div class="ad-fs-app-name">合成大猫猫 · 休闲小游戏</div>
                <div class="ad-fs-app-tag">uni-ad 全屏激励视频</div>
              </div>
              <span class="ad-fs-cta">了解详情</span>
            </div>
            <div class="ad-fs-progress"><i style="width:${adPct}%"></i></div>
          </div>
        </div>
      `
      : '';

    return `
      <div class="target-app-layer">
        ${fakeApp}
        ${ov.visible && !isFullscreenAd ? `<div class="window-overlay ${ov.step === 'exiting' ? 'fading' : ''}" data-action="overlay-backdrop-tap">${overlayContent}</div>` : ''}
        ${fullscreenAdHtml}
      </div>
    `;
  }

  function renderSystemInterrupts() {
    let html = '';
    if (state.phone.systemCall.state === 'banner') {
      html += `
        <div class="sys-call-banner">
          <div><div class="sys-call-sub">系统来电</div><div class="sys-call-name">${esc(state.phone.systemCall.caller)}</div></div>
          <div class="row-gap">
            <button class="sys-btn decline" data-action="call-decline">拒接</button>
            <button class="sys-btn answer" data-action="call-answer">接听</button>
          </div>
        </div>
      `;
    } else if (state.phone.systemCall.state === 'fullscreen') {
      html += `
        <div class="sys-call-fullscreen">
          <div class="hint-xs" style="color:#94a3b8">正在通话（系统电话）</div>
          <div class="face lg mt-12">📞</div>
          <div class="b-lg mt-10" style="color:#fff">${esc(state.phone.systemCall.caller)}</div>
          <button class="sys-btn decline lg mt-16" data-action="call-hangup">挂断并返回原应用</button>
        </div>
      `;
    }
    if (state.phone.systemNotification) {
      const n = state.phone.systemNotification;
      html += `
        <div class="sys-notif-banner" data-action="tap-system-notif">
          <div class="row-between"><strong>💬 ${esc(n.appName)} · ${esc(n.title)}</strong><span class="hint-xs">点按打开</span></div>
          <div class="hint-xs mt-2">${esc(n.body)}</div>
        </div>
      `;
    }
    return html;
  }

  // =========================================================================
  // SCENARIO-BASED PROTOTYPE NAVIGATION (9 CLEAR USER SCENARIOS)
  // =========================================================================
  let coldAttestOutcome = 'verified'; // 'verified' | 'network_error' | 'unsupported'

  function startAttestationCheck() {
    clearTransientTimers();
    state.onboardingStep = 'splash_check';
    state.attestationStatus = 'checking';
    render();
    splashTimerId = setTimeout(() => {
      splashTimerId = null;
      if (state.onboardingStep !== 'splash_check') return;
      if (coldAttestOutcome === 'network_error') {
        state.attestationStatus = 'network_error';
        state.serviceFeaturesVisible = false;
        state.deviceOnline = false;
        state.onboardingStep = 'attest_net_error';
      } else if (coldAttestOutcome === 'unsupported') {
        state.attestationStatus = 'unsupported';
        state.serviceFeaturesVisible = false;
        if (state.localSelfDisciplineSupported) {
          state.onboardingStep = 'setup_perms';
          showToast('当前设备不支持联网验证，进入本地自律设置');
        } else {
          state.onboardingStep = 'a13_unsupported';
        }
      } else {
        state.attestationStatus = 'verified';
        state.serviceFeaturesVisible = true;
        state.deviceOnline = true;
        state.onboardingStep = 'casdoor_login';
      }
      render();
    }, 900);
  }

  const SCENARIOS = [
    {
      id: 'sc_cold_a14',
      title: '1. 首次打开 (A14+)',
      desc: '隐私协议 → 验证应用身份 → Casdoor 登录 → 权限与保活引导(1/2) → 无障碍设置(2/2) → 首页',
      actions: [
        { label: '重走冷启动', action: 'select-scenario', sid: 'sc_cold_a14' },
        { label: '模拟检测断网', action: 'sc-cold-net-err' },
        { label: '模拟不支持可信证明', action: 'sc-cold-no-attest' }
      ]
    },
    {
      id: 'sc_cold_a13',
      title: '2. 首次打开 (A13 仅监督)',
      desc: '隐私协议 → 验证官方应用身份 → Casdoor 登录 → 监督主页（无本机自律）',
      actions: [
        { label: '重走 A13 冷启动', action: 'select-scenario', sid: 'sc_cold_a13' },
        { label: '模拟不支持可信证明', action: 'sc-cold-no-attest' }
      ]
    },
    {
      id: 'sc_home_rules',
      title: '3. 首页与规则管理',
      desc: '浏览 6 种单应用规则与 3 种分组规则；点「＋ 添加应用」测按需授权与搜索，点卡片可编辑规则',
      actions: [
        { label: '打开抖音测遮罩', action: 'launch-target-app', appId: 'douyin', mode: 'open' }
      ]
    },
    {
      id: 'sc_pairing',
      title: '4. 好友配对',
      desc: '生成配对码（首次确认共享范围）、输入好友配对码、或处理好友发来的监督申请',
      actions: [
        { label: '模拟首次生成配对码', action: 'sc-pair-first-code' },
        { label: '模拟收到好友申请', action: 'sc-pair-incoming' }
      ]
    },
    {
      id: 'sc_supervise',
      title: '5. 监督好友与心跳',
      desc: '查看「小鱼」的待审批求放行与 7 种心跳报到记录；切到「laozhou」看未开始监督与默认猫猫头像',
      actions: [
        { label: '模拟小鱼 3 小时失联', action: 'sc-sup-offline-3h' },
        { label: '打开提醒中心', action: 'open-subview', subview: 'notifications_inbox' }
      ]
    },
    {
      id: 'sc_overlay_sup',
      title: '6. 遮罩 → 找监督人',
      desc: '打开已达限的抖音触发搞怪遮罩 → 选「找监督人」提交留言 → 审批通过后重新打开自动放行',
      actions: [
        { label: '重新打开抖音', action: 'launch-target-app', appId: 'douyin', mode: 'open' },
        { label: '模拟监督人已批准', action: 'sc-sim-sup-approved' }
      ]
    },
    {
      id: 'sc_overlay_ad',
      title: '7. 遮罩 → 看广告转盘',
      desc: '遮罩点「看广告放行」→ 确认页(不剧透转盘) → 全屏激励视频 → 5 秒恶搞转盘 → 4 档真耄耋认领',
      actions: [
        { label: '重新打开抖音', action: 'launch-target-app', appId: 'douyin', mode: 'open' },
        { label: '模拟 10 次已封顶', action: 'sc-ad-capped' },
        { label: '看 50s', action: 'preview-claim-tier', seconds: '50' },
        { label: '看 90s', action: 'preview-claim-tier', seconds: '90' },
        { label: '看 180s', action: 'preview-claim-tier', seconds: '180' },
        { label: '看 300s', action: 'preview-claim-tier', seconds: '300' }
      ]
    },
    {
      id: 'sc_call_interrupt',
      title: '8. 遮罩期间来电与微信',
      desc: '遮罩下系统来电可直接接听/挂断并恢复未认领结果；点微信通知进入语音通话按规则受限',
      actions: [
        { label: '模拟系统来电', action: 'trigger-sys-call' },
        { label: '模拟微信语音通知', action: 'trigger-wechat-notif' }
      ]
    },
    {
      id: 'sc_alerts',
      title: '9. 权限缺失与断网',
      desc: '首页仅在异常时出现轻量提示条：无障碍关闭、电池优化未放行、通知未开启、已注册设备断网',
      actions: [
        { label: '切换断网/联网', action: 'toggle-online' },
        { label: '切换无障碍开关', action: 'toggle-accessibility' }
      ]
    }
  ];

  function selectScenario(id) {
    activeScenarioId = id;
    clearTransientTimers();
    switch (id) {
      case 'sc_cold_a14':
        coldAttestOutcome = 'verified';
        state = E.createState('cold_launch_a14');
        state.apps = {};
        state.groups = {};
        state.onboardingStep = 'privacy_intro';
        break;
      case 'sc_cold_a13':
        coldAttestOutcome = 'verified';
        state = E.createState('android13_supervisor_only');
        state.loggedIn = false;
        state.supervisedPeople = [];
        state.notificationPermissionGranted = false;
        state.notifPermissionPrompted = false;
        state.attestationStatus = 'checking';
        state.serviceFeaturesVisible = false;
        state.onboardingStep = 'privacy_intro';
        break;
      case 'sc_home_rules':
        state = E.createState('dual_active');
        break;
      case 'sc_pairing':
        state = E.createState('dual_active');
        state.phone.subView = 'pairing_center';
        break;
      case 'sc_supervise':
        state = E.createState('dual_active');
        state.phone.selectedAvatarId = 'pair_me_sup_1';
        break;
      case 'sc_overlay_sup':
        state = E.createState('dual_active');
        enterTargetApp('douyin', 'open');
        return;
      case 'sc_overlay_ad':
        state = E.createState('dual_active');
        enterTargetApp('douyin', 'open');
        return;
      case 'sc_call_interrupt':
        state = E.createState('dual_active');
        state.myTempAccess.todayAdCount = 2;
        state.myTempAccess.todayAdTotalSeconds = 210;
        state.myTempAccess.unclaimedAdByApp.douyin = {
          watchId: 'w_call',
          appId: 'douyin',
          seconds: 120,
          dateKey: state.myTempAccess.todayDateKey,
          dailyCount: 2,
          triggerReasons: ['app_quota']
        };
        enterTargetApp('douyin', 'open');
        state.phone.systemCall.state = 'banner';
        render();
        return;
      case 'sc_alerts':
        state = E.createState('dual_active');
        state.accessibilityEnabled = false;
        state.batteryOptIgnored = false;
        state.notificationPermissionGranted = false;
        state.deviceOnline = false;
        break;
    }
    render();
  }

  // =========================================================================
  // EVENT DELEGATION
  // =========================================================================
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;

    // Onboarding actions
    if (action === 'splash-resolve') {
      const r = el.dataset.result;
      if (r === 'verified_a14') {
        state.attestationStatus = 'verified';
        state.serviceFeaturesVisible = true;
        state.androidApi = 34;
        state.localSelfDisciplineSupported = true;
        state.onboardingStep = 'privacy_intro';
      } else if (r === 'verified_a13') {
        state.attestationStatus = 'verified';
        state.serviceFeaturesVisible = true;
        state.androidApi = 33;
        state.localSelfDisciplineSupported = false;
        state.onboardingStep = 'privacy_intro';
      } else if (r === 'network_error') {
        state = E.createState('network_error_a14');
      } else if (r === 'unsupported') {
        state = E.createState('no_attestation_a14');
      }
      return render();
    }
    if (action === 'privacy-accept-all') {
      state.privacyAdConsentAccepted = true;
      return startAttestationCheck();
    }
    if (action === 'privacy-exit-app') {
      state.privacyAdConsentAccepted = false;
      state.onboardingStep = 'privacy_exited';
      return render();
    }
    if (action === 'reopen-privacy') {
      state.onboardingStep = 'privacy_intro';
      return render();
    }
    if (action === 'retry-cold-attest') {
      coldAttestOutcome = 'verified';
      return startAttestationCheck();
    }
    if (action === 'enter-offline-local') {
      state.onboardingStep = 'setup_perms';
      return render();
    }
    if (action === 'onboard-next-accessibility') {
      state.onboardingStep = 'setup_accessibility';
      return render();
    }
    if (action === 'onboard-back-perms') {
      state.onboardingStep = 'setup_perms';
      return render();
    }
    if (action === 'finish-setup-to-home') {
      state.onboardingStep = null;
      state.phone.selectedAvatarId = 'ME';
      return render();
    }
    if (action === 'go-casdoor-login') {
      state.onboardingStep = 'casdoor_login';
      state.loginError = null;
      return render();
    }
    if (action === 'casdoor-result') {
      const res = el.dataset.res;
      if (res === 'cancel') {
        state.loginError = '你取消了 Casdoor 登录，未完成设备绑定。';
        return render();
      }
      if (res === 'bind_fail') {
        state.loginError = '设备公钥绑定超时失败，请检查网络后重试。';
        return render();
      }
      state.onboardingStep = 'logging_in';
      state.loginError = null;
      render();
      clearTransientTimers();
      splashTimerId = setTimeout(() => {
        splashTimerId = null;
        if (state.onboardingStep !== 'logging_in') return;
        state.loggedIn = true;
        state.deviceId = 'dev_me_99';
        state.account = { accountId: 'acc_lin', displayName: '林晚', name: 'linwan', avatarUrl: 'casdoor:linwan' };
        if (state.localSelfDisciplineSupported) {
          state.onboardingStep = 'setup_perms';
        } else {
          state.onboardingStep = null;
          state.phone.selectedAvatarId = 'EMPTY_BUDDIES';
          if (!state.notifPermissionPrompted && !state.notificationPermissionGranted) {
            state.phone.systemPermDialog = 'post_notifications';
          }
        }
        showToast('登录并绑定设备成功');
      }, 650);
      return;
    }
    if (action === 'perm-answer') {
      const kind = el.dataset.kind;
      const allow = el.dataset.allow === '1';
      state.phone.systemPermDialog = null;
      if (kind === 'post_notifications') {
        state.notifPermissionPrompted = true;
        state.notificationPermissionGranted = allow;
        E.addLog(state, allow ? '用户允许通知权限' : '用户拒绝通知权限');
      } else if (kind === 'get_installed_apps') {
        state.installedAppsPermGranted = allow;
        E.addLog(state, allow ? '用户允许读取已安装应用列表' : '用户拒绝读取已安装应用列表');
        if (allow && !state.usageStatsPermGranted && !state.usageStatsPromptDismissed) {
          state.phone.systemPermDialog = 'usage_stats';
        }
      } else if (kind === 'usage_stats') {
        state.usageStatsPermGranted = allow;
        if (!allow) state.usageStatsPromptDismissed = true;
        E.addLog(state, allow ? '用户开启使用情况访问权限：列表按近期使用时长排序' : '用户暂不开启使用情况访问权限：列表按名称排序');
      } else if (kind === 'ignore_battery_opt') {
        state.batteryOptIgnored = allow;
        E.addLog(state, allow ? '用户允许忽略电池优化' : '用户拒绝忽略电池优化');
      }
      return render();
    }
    if (action === 'request-notif-perm') {
      state.phone.systemPermDialog = 'post_notifications';
      return render();
    }
    if (action === 'request-battery-opt') {
      state.phone.systemPermDialog = 'ignore_battery_opt';
      return render();
    }
    if (action === 'open-system-app-info') {
      showToast('将跳转至手机系统「应用信息」页面');
      return;
    }
    if (action === 'refresh-installed-apps') {
      state.installedAppsPermGranted = true;
      showToast('已刷新已安装应用列表');
      return render();
    }
    if (action === 'close-sys-dialog') {
      state.phone.systemPermDialog = null;
      return render();
    }
    if (action === 'request-usage-stats-perm') {
      state.phone.systemPermDialog = 'usage_stats';
      return render();
    }
    if (action === 'toggle-usage-stats-perm') {
      state.usageStatsPermGranted = !state.usageStatsPermGranted;
      return render();
    }
    if (action === 'clear-app-search') {
      state.phone.appSearchQuery = '';
      return render();
    }

    // Navigation & main interactions
    if (action === 'select-avatar') {
      state.phone.selectedAvatarId = el.dataset.avatarId;
      state.phone.focusHeartbeatId = null;
      state.phone.subView = null;
      return render();
    }
    if (action === 'switch-rule-tab') { state.phone.ruleTab = el.dataset.ruleTab; return render(); }
    if (action === 'open-subview') {
      state.phone.formError = null;
      state.phone.subView = el.dataset.subview;
      state.phone.subViewParams = {
        appId: el.dataset.appId,
        groupId: el.dataset.groupId,
        pairId: el.dataset.pairId,
        mode: el.dataset.mode,
        from: el.dataset.from,
        forGroup: el.dataset.forGroup
      };
      if (el.dataset.subview === 'create_group') {
        state.phone.draftNewGroup = {
          id: '__draft__',
          localName: '',
          dailyQuota: { enabled: true, minutes: 60, effectiveMinutes: 60, pendingMidnightMinutes: null },
          usedMinutesToday: 0,
          pendingDeleteAtMidnight: false,
          schedule: { enabled: false, mode: 'block', windows: [] },
          members: []
        };
      }
      if (el.dataset.subview === 'add_app') {
        state.phone.appSearchQuery = '';
        if (state.installedAppsPermGranted && !state.usageStatsPermGranted && !state.usageStatsPromptDismissed) {
          state.phone.systemPermDialog = 'usage_stats';
        }
      }
      return render();
    }
    if (action === 'close-subview') {
      const sp = state.phone.subViewParams || {};
      if (state.phone.subView === 'rule_editor' && sp.isDraft) {
        state.phone.draftNewApp = null;
        state.phone.subView = 'add_app';
        state.phone.subViewParams = {};
        state.phone.formError = null;
        return render();
      }
      if (state.phone.subView === 'add_app' && sp.forGroup) {
        if (sp.forGroup === '__draft__') {
          state.phone.subView = 'create_group';
          state.phone.subViewParams = {};
        } else {
          state.phone.subView = 'group_editor';
          state.phone.subViewParams = { groupId: sp.forGroup };
        }
        state.phone.formError = null;
        return render();
      }
      if (sp.from === 'settings') {
        state.phone.subView = 'settings_drawer';
        state.phone.subViewParams = {};
        state.phone.formError = null;
        return render();
      }
      if (sp.from === 'pairing_center') {
        state.phone.subView = 'pairing_center';
        state.phone.subViewParams = {};
        state.phone.formError = null;
        return render();
      }
      if (state.phone.subView === 'create_group') {
        state.phone.draftNewGroup = null;
      }
      state.phone.subView = null;
      state.phone.formError = null;
      return render();
    }

    if (action === 'retry-attestation') {
      state.attestationStatus = 'verified';
      state.serviceFeaturesVisible = true;
      state.deviceOnline = true;
      if (!state.loggedIn) {
        state.onboardingStep = 'casdoor_login';
        return render();
      }
      showToast('检测通过');
      return;
    }
    if (action === 'restore-network') {
      state.deviceOnline = true;
      if (state.lastHeartbeatUploadError) E.sendMyHeartbeat(state);
      showToast('网络已恢复，已补报暂存心跳');
      return;
    }
    if (action === 'grant-notif-perm' || action === 'toggle-notif-perm') {
      state.notificationPermissionGranted = !state.notificationPermissionGranted;
      return render();
    }
    if (action === 'toggle-accessibility') { state.accessibilityEnabled = !state.accessibilityEnabled; return render(); }
    if (action === 'toggle-battery') { state.batteryOptIgnored = !state.batteryOptIgnored; return render(); }
    if (action === 'toggle-bg-restrict') { state.backgroundRestricted = !state.backgroundRestricted; return render(); }
    if (action === 'agree-enable-all-prereqs') {
      state.accessibilityEnabled = true;
      state.batteryOptIgnored = true;
      state.backgroundRestricted = false;
      state.phone.subView = null;
      showToast('已开启无障碍权限与全部前提');
      return;
    }

    // Rules & Groups CRUD
    if (action === 'do-add-app') {
      const item = E.INSTALLED_APP_CATALOG.find((a) => a.id === el.dataset.appId);
      if (item) {
        state.phone.draftNewApp = {
          ...item,
          dailyQuota: { enabled: true, minutes: 30, effectiveMinutes: 30, pendingMidnightMinutes: null },
          usedMinutesToday: 0,
          pendingDeleteAtMidnight: false,
          schedule: { enabled: false, mode: 'block', windows: [] },
          draftGroupIds: []
        };
        state.phone.formError = null;
        state.phone.subView = 'rule_editor';
        state.phone.subViewParams = { appId: item.id, isDraft: true };
      }
      return render();
    }
    if (action === 'commit-new-app') {
      const draft = state.phone.draftNewApp;
      if (!draft) return;
      const hasAnyRule = draft.dailyQuota.enabled || draft.schedule.enabled || (draft.draftGroupIds && draft.draftGroupIds.length > 0);
      if (!hasAnyRule) {
        state.phone.formError = '请至少设置一项限制（每日额度、时段或分组）';
        return render();
      }
      const { draftGroupIds, ...appRecord } = draft;
      appRecord.dailyQuota.effectiveMinutes = appRecord.dailyQuota.minutes;
      state.apps[appRecord.id] = appRecord;
      for (const gId of (draftGroupIds || [])) {
        if (state.groups[gId] && !state.groups[gId].members.includes(appRecord.id)) {
          state.groups[gId].members.push(appRecord.id);
        }
      }
      state.phone.draftNewApp = null;
      state.phone.formError = null;
      state.phone.subView = null;
      showToast(`已添加「${appRecord.name}」`);
      return;
    }
    if (action === 'toggle-app-quota-enabled') {
      const isDraft = el.dataset.draft === '1' && state.phone.draftNewApp;
      const a = isDraft ? state.phone.draftNewApp : state.apps[el.dataset.appId];
      if (a) {
        a.dailyQuota.enabled = !a.dailyQuota.enabled;
        if (a.dailyQuota.enabled) a.dailyQuota.effectiveMinutes = a.dailyQuota.minutes;
      }
      return render();
    }
    if (action === 'toggle-app-in-group') {
      const isDraft = el.dataset.draft === '1' && state.phone.draftNewApp;
      const gId = el.dataset.groupId;
      if (isDraft) {
        const list = state.phone.draftNewApp.draftGroupIds || [];
        state.phone.draftNewApp.draftGroupIds = list.includes(gId) ? list.filter((x) => x !== gId) : [...list, gId];
      } else {
        const g = state.groups[gId];
        const aId = el.dataset.appId;
        if (g) g.members = g.members.includes(aId) ? g.members.filter((x) => x !== aId) : [...g.members, aId];
      }
      return render();
    }
    if (action === 'do-add-app-to-group') {
      const item = E.INSTALLED_APP_CATALOG.find((a) => a.id === el.dataset.appId);
      const forGroup = el.dataset.forGroup;
      if (item && forGroup) {
        if (!state.apps[item.id]) {
          state.apps[item.id] = {
            ...item,
            dailyQuota: { enabled: false, minutes: 30, effectiveMinutes: 30, pendingMidnightMinutes: null },
            usedMinutesToday: 0,
            pendingDeleteAtMidnight: false,
            schedule: { enabled: false, mode: 'block', windows: [] }
          };
        }
        const g = forGroup === '__draft__' ? state.phone.draftNewGroup : state.groups[forGroup];
        if (g && !g.members.includes(item.id)) g.members.push(item.id);
        state.phone.subView = forGroup === '__draft__' ? 'create_group' : 'group_editor';
        state.phone.subViewParams = forGroup === '__draft__' ? {} : { groupId: forGroup };
        state.phone.formError = null;
        showToast(`已将「${item.name}」加入分组`);
      }
      return render();
    }
    if (action === 'do-create-group') {
      const draft = state.phone.draftNewGroup;
      if (!draft) return;
      const name = (draft.localName || '').trim();
      if (!name) { state.phone.formError = '请填写分组名称'; return render(); }
      if (!draft.dailyQuota.enabled && !draft.schedule.enabled) {
        state.phone.formError = '请至少开启每日共享额度或时段限制';
        return render();
      }
      if (draft.dailyQuota.enabled && (!Number.isInteger(draft.dailyQuota.minutes) || draft.dailyQuota.minutes < 1 || draft.dailyQuota.minutes > 1440)) {
        state.phone.formError = '共享额度需在 1 至 1440 分钟之间';
        return render();
      }
      if (!draft.members.length) { state.phone.formError = '请至少选择 1 个成员应用'; return render(); }
      const code = state.nextGroupCodeChar;
      const gId = `grp_${code.toLowerCase()}`;
      state.groups[gId] = {
        id: gId,
        localName: name,
        groupCode: code,
        members: [...draft.members],
        dailyQuota: { ...draft.dailyQuota, effectiveMinutes: draft.dailyQuota.minutes, pendingMidnightMinutes: null },
        usedMinutesToday: 0,
        pendingDeleteAtMidnight: false,
        schedule: E.deepClone(draft.schedule)
      };
      state.nextGroupCodeChar = String.fromCharCode(code.charCodeAt(0) + 1);
      state.phone.draftNewGroup = null;
      state.phone.formError = null;
      state.phone.subView = null;
      showToast(`已创建「${name}」`);
      return;
    }
    if (action === 'set-app-quota') {
      state.phone.formError = null;
      const m = Number(el.dataset.minutes);
      if (el.dataset.draft === '1' && state.phone.draftNewApp) {
        state.phone.draftNewApp.dailyQuota.enabled = true;
        state.phone.draftNewApp.dailyQuota.minutes = m;
        state.phone.draftNewApp.dailyQuota.effectiveMinutes = m;
      } else {
        E.setAppDailyQuota(state, el.dataset.appId, m);
      }
      return render();
    }
    if (action === 'save-custom-quota') {
      const m = Number((document.getElementById('custom-quota-input') || {}).value);
      if (!Number.isInteger(m) || m < 1 || m > 1440) {
        state.phone.formError = '每日额度需为 1 至 1440 之间的整数分钟';
        return render();
      }
      state.phone.formError = null;
      if (el.dataset.draft === '1' && state.phone.draftNewApp) {
        state.phone.draftNewApp.dailyQuota.enabled = true;
        state.phone.draftNewApp.dailyQuota.minutes = m;
        state.phone.draftNewApp.dailyQuota.effectiveMinutes = m;
      } else {
        E.setAppDailyQuota(state, el.dataset.appId, m);
      }
      return render();
    }
    if (action === 'toggle-group-quota-enabled') {
      const g = el.dataset.draft === '1' ? state.phone.draftNewGroup : state.groups[el.dataset.groupId];
      if (g) {
        g.dailyQuota.enabled = !g.dailyQuota.enabled;
        if (g.dailyQuota.enabled) g.dailyQuota.effectiveMinutes = g.dailyQuota.minutes;
      }
      return render();
    }
    if (action === 'sched-set-mode' || action === 'sched-add-win' || action === 'sched-del-win' || action === 'sched-toggle-day' || action === 'sched-preset-days') {
      const tType = el.dataset.targetType;
      const tId = el.dataset.targetId;
      const isDraft = el.dataset.draft === '1';
      const owner = tType === 'group'
        ? (isDraft ? state.phone.draftNewGroup : state.groups[tId])
        : (isDraft ? state.phone.draftNewApp : state.apps[tId]);
      if (!owner) return;
      const wIdx = Number(el.dataset.widx || 0);
      state.phone.formError = null;

      if (action === 'sched-set-mode') {
        const m = el.dataset.mode;
        if (m === 'off') {
          owner.schedule = { enabled: false, mode: 'block', windows: [] };
        } else if (m === 'block') {
          owner.schedule = { enabled: true, mode: 'block', windows: [{ weekdays: [1, 2, 3, 4, 5], start: '22:00', end: '08:00', next_day: true }] };
        } else if (m === 'allow') {
          owner.schedule = { enabled: true, mode: 'allow', windows: [{ weekdays: [1, 2, 3, 4, 5, 6, 7], start: '12:00', end: '13:30', next_day: false }] };
        } else if (m === 'all_day') {
          owner.schedule = { enabled: true, mode: 'block', windows: [{ weekdays: [1, 2, 3, 4, 5, 6, 7], start: '00:00', end: '00:00', next_day: true, mode: 'all_day_blocked' }] };
        }
      } else if (action === 'sched-add-win') {
        owner.schedule.windows.push({ weekdays: [1, 2, 3, 4, 5, 6, 7], start: '19:00', end: '21:00', next_day: false });
      } else if (action === 'sched-del-win') {
        if (owner.schedule.windows.length > 1) owner.schedule.windows.splice(wIdx, 1);
      } else if (action === 'sched-preset-days') {
        const w = owner.schedule.windows[wIdx];
        if (w) {
          const pre = el.dataset.preset;
          w.weekdays = pre === 'work' ? [1, 2, 3, 4, 5] : pre === 'weekend' ? [6, 7] : [1, 2, 3, 4, 5, 6, 7];
        }
      } else if (action === 'sched-toggle-day') {
        const w = owner.schedule.windows[wIdx];
        const dayNum = Number(el.dataset.day);
        if (w) {
          const has = w.weekdays.includes(dayNum);
          if (has && w.weekdays.length <= 1) {
            state.phone.formError = '每个时段至少选择 1 天';
          } else {
            w.weekdays = has ? w.weekdays.filter((d) => d !== dayNum) : [...w.weekdays, dayNum].sort((a, b) => a - b);
          }
        }
      }
      return render();
    }
    if (action === 'delete-app-rule') {
      const a = state.apps[el.dataset.appId];
      a.pendingDeleteAtMidnight = !a.pendingDeleteAtMidnight;
      state.phone.subView = null;
      showToast(a.pendingDeleteAtMidnight ? `「${a.name}」将在明天 00:00 移出黑名单` : '已撤销移出');
      return;
    }
    if (action === 'set-group-quota') {
      state.phone.formError = null;
      const isDraft = el.dataset.draft === '1';
      const g = isDraft ? state.phone.draftNewGroup : state.groups[el.dataset.groupId];
      const m = Number(el.dataset.minutes);
      if (g) {
        g.dailyQuota.enabled = true;
        g.dailyQuota.minutes = m;
        if (isDraft || m <= g.dailyQuota.effectiveMinutes) g.dailyQuota.effectiveMinutes = m;
      }
      return render();
    }
    if (action === 'save-custom-group-quota') {
      const m = Number((document.getElementById('custom-group-quota-input') || {}).value);
      if (!Number.isInteger(m) || m < 1 || m > 1440) {
        state.phone.formError = '共享额度需为 1 至 1440 之间的整数分钟';
        return render();
      }
      state.phone.formError = null;
      const isDraft = el.dataset.draft === '1';
      const g = isDraft ? state.phone.draftNewGroup : state.groups[el.dataset.groupId];
      if (g) {
        g.dailyQuota.enabled = true;
        g.dailyQuota.minutes = m;
        if (isDraft || m <= g.dailyQuota.effectiveMinutes) g.dailyQuota.effectiveMinutes = m;
      }
      return render();
    }
    if (action === 'toggle-group-member') {
      const g = el.dataset.draft === '1' ? state.phone.draftNewGroup : state.groups[el.dataset.groupId];
      const aId = el.dataset.appId;
      if (g) g.members = g.members.includes(aId) ? g.members.filter((x) => x !== aId) : [...g.members, aId];
      return render();
    }
    if (action === 'delete-group-rule') {
      const g = state.groups[el.dataset.groupId];
      g.pendingDeleteAtMidnight = !g.pendingDeleteAtMidnight;
      state.phone.subView = null;
      showToast(g.pendingDeleteAtMidnight ? `分组「${g.localName}」将在明天 00:00 删除` : '已撤销删除');
      return;
    }

    // Pairing & Supervision
    if (action === 'start-generate-code') {
      if (state.sharingScopeConfirmedVersion < state.sharingScopeLatestVersion) {
        state.phone.subView = 'sharing_disclosure';
        state.phone.subViewParams = { mode: 'confirm_generate', from: 'pairing_center' };
      } else {
        state.activePairingCode = { code: String(Math.floor(100000 + Math.random() * 900000)), expiresInMin: 10, expired: false };
        state.phone.subView = 'pairing_center';
      }
      return render();
    }
    if (action === 'confirm-sharing-and-generate') {
      state.sharingScopeConfirmedVersion = state.sharingScopeLatestVersion;
      state.activePairingCode = { code: String(Math.floor(100000 + Math.random() * 900000)), expiresInMin: 10, expired: false };
      state.phone.subView = 'pairing_center';
      return render();
    }
    if (action === 'cancel-pairing-code') { state.activePairingCode = null; return render(); }
    if (action === 'accept-pair-request') {
      const r = state.incomingPairRequest;
      state.mySupervisors.push({ pairId: `pair_sup_me_${Date.now()}`, displayName: r.displayName, name: r.name, avatarUrl: r.avatarUrl || null, pairedAt: '刚刚', status: 'active' });
      state.incomingPairRequest = null;
      state.activePairingCode = null;
      showToast(`${V.userDisplayName(r)} 开始盯你啦`);
      return;
    }
    if (action === 'reject-pair-request') { state.incomingPairRequest = null; state.activePairingCode = null; showToast('已拒绝，原配对码作废'); return; }
    if (action === 'submit-pair-code') {
      const code = ((document.getElementById('input-pair-code') || {}).value || '').trim();
      if (!state.deviceOnline) { state.pairSubmitError = '当前无网络，提交失败，请检查网络后重试。'; return render(); }
      if (!/^\d{6}$/.test(code)) { state.pairSubmitError = '配对码需为 6 位数字。'; return render(); }
      if (state.activePairingCode && state.activePairingCode.code === code) { state.pairSubmitError = '不能和自己当前设备配对。'; return render(); }
      if (code === '000000') { state.pairSubmitError = '配对码不存在或已失效。'; return render(); }
      state.pairSubmitError = null;
      showToast(`已发送配对申请（${code}），等待对方确认你的头像和昵称`);
      return;
    }
    if (action === 'ask-revoke-pair') { state.phone.subView = 'revoke_confirm'; state.phone.subViewParams = { pairId: el.dataset.pairId }; return render(); }
    if (action === 'confirm-revoke-pair') {
      const p = state.supervisedPeople.find((x) => x.pairId === el.dataset.pairId);
      if (p) {
        p.status = 'revoked';
        state.notifications = state.notifications.filter((n) => n.pairId !== p.pairId);
        state.phone.subView = null;
        state.phone.selectedAvatarId = 'ME';
        showToast(`已解除与「${V.userDisplayName(p)}」的配对（对方不会收到通知）`);
      }
      return;
    }
    if (action === 'send-my-heartbeat') {
      const res = E.sendMyHeartbeat(state);
      showToast(res ? '已上报一次报到心跳' : '断网发送失败，已暂存待联网补报');
      return;
    }
    if (action === 'open-notification') {
      const n = state.notifications.find((x) => x.id === el.dataset.notifId);
      if (n) {
        n.unread = false;
        state.phone.selectedAvatarId = n.pairId;
        state.phone.focusHeartbeatId = n.heartbeatId;
        state.phone.subView = null;
      }
      return render();
    }
    if (action === 'poll-supervisor-now') {
      showToast(state.deviceOnline ? '刷新完了，暂无新动静' : '当前离线，按上次服务端时间继续推算失联');
      return;
    }
    if (action === 'quick-approve' || action === 'approve-request-custom') {
      const p = state.supervisedPeople.find((x) => x.pairId === el.dataset.pairId);
      const raw = action === 'quick-approve' ? Number(el.dataset.minutes) : Number((document.getElementById('approve-minutes-input') || {}).value);
      if (!Number.isInteger(raw) || raw < 1 || raw > 60) {
        state.phone.formError = '批准时长需在 1 至 60 分钟之间';
        return render();
      }
      state.phone.formError = null;
      if (p && p.pendingRequest) {
        p.pendingRequest.status = 'approved';
        state.phone.subView = null;
        showToast(`放他一马！已批 ${raw} 分钟`);
      }
      return;
    }
    if (action === 'ignore-request') {
      const p = state.supervisedPeople.find((x) => x.pairId === el.dataset.pairId);
      if (p && p.pendingRequest) { p.pendingRequest.status = 'ignored'; state.phone.subView = null; showToast('已装作没看见'); }
      return;
    }

    // Target App, Overlay & Temp Access
    if (action === 'launch-target-app') { state.phone.subView = null; return enterTargetApp(el.dataset.appId, el.dataset.mode || 'open'); }
    if (action === 'sys-nav-back' || action === 'sys-nav-home') {
      if (state.phone.systemCall.state === 'fullscreen') { state.phone.systemCall.state = 'idle'; return render(); }
      if (state.phone.foregroundTargetAppId) return leaveTargetApp();
      if (state.phone.subView) { state.phone.subView = null; return render(); }
      return;
    }
    if (action === 'overlay-more-time') {
      const appId = state.phone.foregroundTargetAppId;
      const hasPendingReq = !!state.myTempAccess.pendingRequestByApp[appId];
      const hasSups = state.serviceFeaturesVisible && state.loggedIn && state.mySupervisors.some((s) => s.status === 'active');
      if (hasSups && !hasPendingReq) {
        state.phone.overlay.step = 'choose_method';
        return render();
      }
      return openAdConfirmStep();
    }
    if (action === 'overlay-back-caught') { state.phone.overlay.step = 'caught'; state.phone.overlay.requestSubmitError = null; return render(); }
    if (action === 'overlay-choose-supervisor') { state.phone.overlay.step = 'request_form'; return render(); }
    if (action === 'overlay-choose-ad') return openAdConfirmStep();
    if (action === 'submit-my-request') {
      if (!state.deviceOnline) {
        state.phone.overlay.requestSubmitError = '当前无网络，申请提交失败，请恢复网络后重试。';
        return render();
      }
      const appId = state.phone.foregroundTargetAppId;
      const msg = (document.getElementById('overlay-request-msg') || {}).value || '';
      state.myTempAccess.pendingRequestByApp[appId] = { requestId: `req_my_${Date.now()}`, appId, message: msg.trim(), createdAt: E.formatIsoOffset(Date.now()), triggerReasons: [...state.phone.overlay.triggerReasons] };
      state.phone.overlay.requestSubmitError = null;
      state.phone.overlay.step = 'caught';
      showToast('已发给监督人，可回「别玩了」看进度');
      return;
    }
    if (action === 'cancel-my-request') { delete state.myTempAccess.pendingRequestByApp[el.dataset.appId]; return render(); }
    if (action === 'dismiss-obsolete') { delete state.myTempAccess.obsoleteApprovalByApp[el.dataset.appId]; return render(); }
    if (action === 'dismiss-expired-req') { delete state.myTempAccess.expiredRequestByApp[el.dataset.appId]; return render(); }
    if (action === 'dismiss-midnight-note') { state.myTempAccess.crossMidnightDemoNote = null; return render(); }
    if (action === 'confirm-watch-ad') return confirmWatchAd();
    if (action === 'finish-ad') return finishAdWatch(el.dataset.outcome);
    if (action === 'simulate-late-onreward') return finishAdWatch('server_confirm');
    if (action === 'skip-wheel-anim') { clearTransientTimers(); state.phone.overlay.wheelSpinning = false; state.phone.overlay.step = 'claim'; return render(); }
    if (action === 'claim-ad-reward') return claimAdReward();
    if (action === 'expire-active-grant') {
      const keys = Object.keys(state.myTempAccess.activeGrantByApp);
      if (keys.length) expireActiveGrant(keys[0]);
      else showToast('当前没有正在生效的临时放行');
      return render();
    }
    if (action === 'overlay-backdrop-tap') {
      if (ev.target.classList.contains('window-overlay')) showToast('按底部系统返回/桌面键离开应用');
      return;
    }

    if (action === 'call-decline') { state.phone.systemCall.state = 'idle'; return render(); }
    if (action === 'call-answer') { state.phone.systemCall.state = 'fullscreen'; return render(); }
    if (action === 'call-hangup') {
      state.phone.systemCall.state = 'idle';
      if (state.phone.foregroundTargetAppId) return enterTargetApp(state.phone.foregroundTargetAppId, 'open');
      return render();
    }
    if (action === 'tap-system-notif') {
      const n = state.phone.systemNotification;
      state.phone.systemNotification = null;
      if (n) return enterTargetApp(n.appId, 'open');
      return render();
    }

    // Scenario Bar Actions
    if (action === 'select-scenario') return selectScenario(el.dataset.sid);
    if (action === 'sc-cold-net-err') {
      clearTransientTimers();
      coldAttestOutcome = 'network_error';
      state = E.createState('cold_launch_a14');
      state.apps = {};
      state.groups = {};
      state.privacyAdConsentAccepted = true;
      return startAttestationCheck();
    }
    if (action === 'sc-cold-no-attest') {
      clearTransientTimers();
      coldAttestOutcome = 'unsupported';
      const isA13 = activeScenarioId === 'sc_cold_a13';
      state = E.createState(isA13 ? 'android13_supervisor_only' : 'cold_launch_a14');
      state.apps = {};
      state.groups = {};
      state.loggedIn = false;
      state.supervisedPeople = [];
      state.privacyAdConsentAccepted = true;
      return startAttestationCheck();
    }
    if (action === 'sc-pair-first-code') {
      state.sharingScopeConfirmedVersion = 0;
      state.phone.subView = 'sharing_disclosure';
      state.phone.subViewParams = { mode: 'confirm_generate' };
      return render();
    }
    if (action === 'sc-pair-incoming') {
      state.phone.subView = null;
      state.phone.selectedAvatarId = 'ME';
      state.incomingPairRequest = { requestId: 'preq_88', displayName: '小陈', name: 'chen_dev', avatarUrl: null, defaultAvatarIdx: Math.floor(Math.random() * 9) };
      return render();
    }
    if (action === 'sc-sup-offline-3h') {
      state.supervisedPeople[0].offlineHoursSimulated = 3.2;
      state.notifications.unshift({
        id: `ntf_attn_${Date.now()}`,
        type: 'attention',
        pairId: 'pair_me_sup_1',
        heartbeatId: 'hb_209',
        title: '报告！有人偷懒！',
        body: '小鱼已连续 3.2 小时没报到了（失联）',
        time: '刚刚',
        unread: true
      });
      state.phone.subView = 'notifications_inbox';
      return render();
    }
    if (action === 'sc-sim-sup-approved') {
      delete state.myTempAccess.pendingRequestByApp.douyin;
      state.myTempAccess.pendingApprovalByApp.douyin = { appId: 'douyin', minutes: 15, supervisorName: '阿哲' };
      state.phone.foregroundTargetAppId = null;
      state.phone.overlay.visible = false;
      state.phone.selectedAvatarId = 'ME';
      showToast('阿哲已批准抖音 15 分钟，点顶部「重新打开抖音」即可自动开始放行');
      return;
    }
    if (action === 'sc-ad-capped') {
      state.myTempAccess.todayAdCount = 10;
      state.myTempAccess.todayAdTotalSeconds = 1050;
      enterTargetApp('douyin', 'open');
      openAdConfirmStep();
      return;
    }
    if (action === 'preview-claim-tier') {
      clearTransientTimers();
      const secs = Number(el.dataset.seconds || 50);
      if (!state.apps.douyin) state = E.createState('dual_active');
      state.phone.foregroundTargetAppId = 'douyin';
      state.phone.overlay.visible = true;
      state.phone.overlay.triggerReasons = ['app_quota'];
      state.phone.overlay.wheelResultSeconds = secs;
      state.phone.overlay.step = 'claim';
      state.myTempAccess.unclaimedAdByApp.douyin = {
        watchId: `preview_${secs}`,
        appId: 'douyin',
        seconds: secs,
        dateKey: state.myTempAccess.todayDateKey,
        dailyCount: Math.max(1, state.myTempAccess.todayAdCount),
        triggerReasons: ['app_quota']
      };
      return render();
    }
    if (action === 'toggle-online') { state.deviceOnline = !state.deviceOnline; return render(); }
    if (action === 'trigger-sys-call') { state.phone.systemCall.state = 'banner'; return render(); }
    if (action === 'trigger-wechat-notif') {
      state.phone.systemNotification = { appId: 'wechat', appName: '微信', title: '阿哲', body: '邀请你进行语音通话…', isInAppCall: true };
      return render();
    }
  });

  // Live input sync (Add App search + Group Name)
  document.addEventListener('input', (ev) => {
    const el = ev.target;
    if (!el) return;
    if (el.id === 'app-search-input') {
      const pos = el.selectionStart;
      state.phone.appSearchQuery = el.value;
      render();
      const nextEl = document.getElementById('app-search-input');
      if (nextEl) {
        nextEl.focus();
        try { nextEl.setSelectionRange(pos, pos); } catch (_) {}
      }
      return;
    }
    if (el.id === 'group-name-input') {
      const g = el.dataset.draft === '1' ? state.phone.draftNewGroup : state.groups[el.dataset.groupId];
      if (g) g.localName = el.value;
    }
  });

  // Live time picker updates for schedule windows
  document.addEventListener('change', (ev) => {
    const el = ev.target;
    if (!el || !el.dataset || !el.dataset.timeRole) return;
    const tType = el.dataset.targetType;
    const tId = el.dataset.targetId;
    const isDraft = el.dataset.draft === '1';
    const owner = tType === 'group'
      ? (isDraft ? state.phone.draftNewGroup : state.groups[tId])
      : (isDraft ? state.phone.draftNewApp : state.apps[tId]);
    if (!owner || !owner.schedule || !owner.schedule.windows) return;
    const w = owner.schedule.windows[Number(el.dataset.widx || 0)];
    if (!w) return;
    if (el.dataset.timeRole === 'start') w.start = el.value || '00:00';
    if (el.dataset.timeRole === 'end') w.end = el.value || '00:00';
    w.next_day = w.end <= w.start;
    render();
  });

  function render() {
    const cur = SCENARIOS.find((s) => s.id === activeScenarioId) || SCENARIOS[0];

    // 1. Clean Scenario Switcher Bar (Outside App UI)
    document.getElementById('top-switcher').innerHTML = `
      <div class="scenario-strip">
        ${SCENARIOS.map((sc) => `<button class="top-tab ${sc.id === activeScenarioId ? 'active' : ''}" data-action="select-scenario" data-sid="${sc.id}">${esc(sc.title)}</button>`).join('')}
      </div>
      <div class="scenario-meta">
        <div class="scenario-desc">${esc(cur.desc)}</div>
        ${
          cur.actions && cur.actions.length
            ? `<div class="scenario-actions">${cur.actions
                .map((a) => {
                  const attrs = [`data-action="${esc(a.action)}"`];
                  if (a.sid) attrs.push(`data-sid="${esc(a.sid)}"`);
                  if (a.appId) attrs.push(`data-app-id="${esc(a.appId)}"`);
                  if (a.mode) attrs.push(`data-mode="${esc(a.mode)}"`);
                  if (a.subview) attrs.push(`data-subview="${esc(a.subview)}"`);
                  if (a.seconds) attrs.push(`data-seconds="${esc(a.seconds)}"`);
                  return `<button class="scen-chip" ${attrs.join(' ')}>${esc(a.label)}</button>`;
                })
                .join('')}</div>`
            : ''
        }
      </div>
    `;

    // 2. Pure Android Phone Screen (Chinese Only, ZERO demo buttons inside)
    document.getElementById('phone-screen').innerHTML = `
      <div class="android-statusbar">
        <span>09:41 · 中国移动 5G</span>
        <span>${state.deviceOnline ? '5G' : '✈️ 离线'} · 🔋 86%</span>
      </div>
      <div class="phone-viewport">
        ${V.renderMain(state)}
        ${renderSubView()}
        ${renderTargetAppAndOverlay()}
        ${renderSystemPermDialog()}
        ${renderSystemInterrupts()}
        ${toastMessage ? `<div class="phone-toast">${esc(toastMessage)}</div>` : ''}
      </div>
      <div class="android-navbar" aria-label="Android 系统导航">
        <button class="nav-key" data-action="sys-nav-back">◁ 返回</button>
        <button class="nav-key" data-action="sys-nav-home">○ 桌面</button>
        <button class="nav-key" data-action="sys-nav-home">▢ 最近任务</button>
      </div>
    `;
  }

  selectScenario('sc_cold_a14');
})(window);
