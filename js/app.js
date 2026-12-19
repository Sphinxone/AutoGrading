/**
 * CM1000 校本作业批改助手 - 主应用路由、全局快捷键 (F8) 与状态机交互控制器
 * 包含：
 * 1. 左侧 8 大核心模块导航动态切换
 * 2. 正常状态 / 加载状态(Skeleton) / 空状态(Empty) / 硬件或服务异常状态(Error) 完整切换演示
 * 3. F8 全局快门、左右箭头学生步进、定点重拍、错位平移弹窗、复核快速赋分等全部交互闭环
 */

(function (window) {
  'use strict';

  const NAV_ITEMS = [
    { group: '高速采集与纠偏', items: [
      { id: 'capture',   title: '作业录入工作台',     icon: '📷', badgeKey: 'captured' },
      { id: 'rounds',    title: '单双页轮次切换',     icon: '⇄',  badgeKey: 'round' },
      { id: 'progress',  title: '录入进度与异常管理', icon: '⊞',  badgeKey: 'anomaly' }
    ]},
    { group: '异步批改与教学闭环', items: [
      { id: 'tasks',     title: 'AI 批改任务中心',    icon: '⚡', badgeKey: 'tasks' },
      { id: 'review',    title: '人工复核中心',       icon: '✎',  badgeKey: 'review' },
      { id: 'analytics', title: '成绩及学情分析',     icon: '📊', badgeKey: null }
    ]},
    { group: '校本资源与系统', items: [
      { id: 'textbooks', title: '教材管理',           icon: '📘', badgeKey: null },
      { id: 'settings',  title: '系统设置',           icon: '⚙',  badgeKey: null }
    ]}
  ];

  // ==================== Toast 轻提示工具 ====================
  function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast' + (type === 'warn' ? ' warn' : (type === 'error' ? ' error' : ''));
    el.innerHTML = `<span>${message}</span>`;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 2800);
  }

  // ==================== Modal 弹窗工具 ====================
  function openModal(title, bodyHtml, footerHtml) {
    const backdrop = document.getElementById('modalBackdrop');
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = bodyHtml;
    document.getElementById('modalFooter').innerHTML = footerHtml || `
      <button class="btn" onclick="AppActions.closeModal()">关闭</button>
    `;
    backdrop.classList.add('open');
  }

  function closeModal() {
    document.getElementById('modalBackdrop').classList.remove('open');
  }

  // ==================== 边界状态视图渲染（加载态 / 空状态 / 异常态） ====================
  function renderBoundaryStateView(uiMode, route) {
    if (uiMode === 'loading') {
      return `
        <div class="page-body">
          <div class="state-placeholder-box" style="text-align:left;max-width:760px;">
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:18px;">
              <div class="pulse-dot"></div>
              <strong style="font-size:15px;">正在初始化本地 CM1000 硬件通道与 SQLite 批次快照...</strong>
            </div>
            <div class="skeleton-line" style="width:92%;height:22px;"></div>
            <div class="skeleton-line" style="width:74%;"></div>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:20px 0;">
              <div class="skeleton-line" style="height:88px;"></div>
              <div class="skeleton-line" style="height:88px;"></div>
              <div class="skeleton-line" style="height:88px;"></div>
            </div>
            <div class="skeleton-line" style="width:100%;height:140px;"></div>
            <div style="margin-top:16px;text-align:right;">
              <button class="btn btn-sm btn-primary" onclick="AppActions.setUiStateMode('normal')">立即完成加载进入正常态 →</button>
            </div>
          </div>
        </div>
      `;
    }

    if (uiMode === 'empty') {
      const emptyConfigs = {
        capture: {
          icon: '🗂️',
          title: '尚未开启任何校本作业录入批次',
          desc: '请选择本节课要批改的校本教材章节与页码范围（如 P15~P17），一键创建 200 人匿名编号采集队列。'
        },
        review: {
          icon: '🎉',
          title: '太棒了！当前没有任何待人工复核的存疑题目',
          desc: '所有已完成批改的作业均高于 75% 置信度阈值并自动归档入库，您可以前往“成绩及学情分析”查看班级报告。'
        },
        default: {
          icon: '📭',
          title: '当前模块暂无作业批次数据',
          desc: '请先前往“作业录入工作台”创建或载入班级校本作业采集任务。'
        }
      };
      const cfg = emptyConfigs[route] || emptyConfigs.default;
      return `
        <div class="page-body">
          <div class="state-placeholder-box">
            <div style="font-size:42px;margin-bottom:12px;">${cfg.icon}</div>
            <h2 style="font-size:18px;margin-bottom:8px;">${cfg.title}</h2>
            <p style="color:var(--text-secondary);font-size:13px;line-height:1.6;margin-bottom:22px;">${cfg.desc}</p>
            <div style="display:flex;justify-content:center;gap:10px;">
              <button class="btn btn-primary" onclick="AppActions.setUiStateMode('normal')">载入 200 人演示批次数据</button>
              <button class="btn" onclick="AppActions.switchRoute('textbooks');AppActions.setUiStateMode('normal');">前往教材管理选择模板</button>
            </div>
          </div>
        </div>
      `;
    }

    if (uiMode === 'error') {
      const isCamPage = route === 'capture' || route === 'rounds';
      return `
        <div class="page-body">
          <div class="state-placeholder-box" style="border-color:#fca5a5;background:#fffafa;">
            <div style="font-size:40px;margin-bottom:10px;">⚠️</div>
            <h2 style="font-size:18px;color:var(--danger-text);margin-bottom:8px;">
              ${isCamPage ? '未检测到 CM1000 高拍仪 USB 3.0 视频流信号' : '后台异步服务连接瞬时中断 (错误码: IPC_PIPE_TIMEOUT)'}
            </h2>
            <p style="color:var(--text-secondary);font-size:13px;line-height:1.6;margin-bottom:18px;">
              ${isCamPage
                ? '可能原因：① 高拍仪 USB 数据线松动或接入了供电不足的前置接口；② 其他扫码程序占用了摄像头句柄。已拍的 427 张图片已安全保存在本地磁盘队列中，零数据丢失。'
                : '前台高拍仪连续拍照录入不受任何影响！所有新拍图像已自动转入本地离线暂存队列，待网络/网关恢复后自动断点续传批改。'}
            </p>
            <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:6px;padding:10px 14px;font-family:var(--font-mono);font-size:12px;color:#991b1b;text-align:left;margin-bottom:20px;">
              [Diagnostic] SDK_HANDLE: CM1000-USB3-8MP-01 | LocalQueueCached: 29 frames safe on disk | AutoReconnect: Ready
            </div>
            <div style="display:flex;justify-content:center;gap:10px;">
              <button class="btn btn-primary" onclick="AppActions.recoverFromErrorState()">↻ 重新握手连接并恢复正常状态</button>
              <button class="btn" onclick="AppActions.switchRoute('settings');AppActions.setUiStateMode('normal');">检查系统设置</button>
            </div>
          </div>
        </div>
      `;
    }
    return null;
  }

  // ==================== 侧边栏与主内容渲染 ====================
  function renderSidebar() {
    const { store } = window.CM1000;
    const stats = store.getGlobalStats();
    const sess = store.captureSession;

    const navContainer = document.getElementById('sidebarNavContainer');
    if (!navContainer) return;

    navContainer.innerHTML = NAV_ITEMS.map(grp => `
      <div class="nav-group">
        <div class="nav-group-label">${grp.group}</div>
        ${grp.items.map(item => {
          let badgeHtml = '';
          if (item.badgeKey === 'captured') {
            badgeHtml = `<span class="nav-badge">${stats.capturedCount}/${stats.totalExpected}</span>`;
          } else if (item.badgeKey === 'round') {
            badgeHtml = `<span class="nav-badge">${sess.orderDirection === 'asc' ? '正序' : '反序'}</span>`;
          } else if (item.badgeKey === 'anomaly') {
            const totalAnom = stats.anomalyCount + stats.missingInScannedRange;
            badgeHtml = totalAnom > 0
              ? `<span class="nav-badge danger">${totalAnom}</span>`
              : `<span class="nav-badge">0</span>`;
          } else if (item.badgeKey === 'tasks') {
            const queued = Math.max(0, stats.capturedCount - stats.aiDoneCount);
            badgeHtml = `<span class="nav-badge">${queued > 0 ? queued + '排' : '空闲'}</span>`;
          } else if (item.badgeKey === 'review') {
            badgeHtml = stats.pendingReviewCount > 0
              ? `<span class="nav-badge warn">${stats.pendingReviewCount}</span>`
              : `<span class="nav-badge">0</span>`;
          }

          return `
            <button class="nav-item ${store.currentRoute === item.id ? 'active' : ''}"
              onclick="AppActions.switchRoute('${item.id}')">
              <span class="nav-item-left">
                <span class="nav-icon">${item.icon}</span>
                <span>${item.title}</span>
              </span>
              ${badgeHtml}
            </button>
          `;
        }).join('')}
      </div>
    `).join('');

    // 更新左下角后台异步守护微缩卡片
    const daemonCard = document.getElementById('sidebarDaemonCard');
    if (daemonCard) {
      const aiPct = Math.round((stats.aiDoneCount / Math.max(1, stats.capturedCount)) * 100);
      daemonCard.innerHTML = `
        <div class="daemon-header">
          <span>后台异步批改流水线</span>
          <span class="pulse-dot" title="非阻塞后台守护线程运行中"></span>
        </div>
        <div class="daemon-metric-row">
          <span>OpenCV 定位切题</span>
          <strong>${stats.opencvDoneCount} / ${stats.capturedCount}</strong>
        </div>
        <div class="daemon-metric-row">
          <span>DeepSeek 自动批改</span>
          <strong>${stats.aiDoneCount} / ${stats.capturedCount}</strong>
        </div>
        <div class="mini-bar">
          <div class="mini-bar-fill" style="width:${aiPct}%;"></div>
        </div>
        <div class="daemon-metric-row" style="font-size:11px;">
          <span>Token 预估费用</span>
          <strong style="color:#34d399;">¥${store.tokenMetrics.calculateCostRMB()}</strong>
        </div>
      `;
    }
  }

  function renderTopStateSwitcher() {
    const { store } = window.CM1000;
    document.querySelectorAll('.state-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === store.uiStateMode);
    });
  }

  function renderStatusBar() {
    const { store, camera } = window.CM1000;
    const sess = store.captureSession;
    const stats = store.getGlobalStats();
    const curStu = store.students.find(s => s.index === sess.currentStudentIndex);
    const bar = document.getElementById('winStatusbar');
    if (!bar) return;

    bar.innerHTML = `
      <div class="status-group">
        <span><strong style="color:var(--success-text);">● 高拍仪就绪</strong>：${camera.deviceModel}</span>
        <span>当前游标：<strong style="font-family:var(--font-mono);">${curStu ? curStu.code : 'S001'} · P${sess.currentPageNo}</strong></span>
        <span>快捷键：<span class="kbd-tag">F8</span> 拍照自动推进 ｜ <span class="kbd-tag">[</span> <span class="kbd-tag">]</span> 切换学生</span>
      </div>
      <div class="status-group">
        <span>隐私合规：<strong>匿名学生编号模式 (无姓名识别)</strong></span>
        <span>总进度：<strong style="font-family:var(--font-mono);">已录 ${stats.capturedCount}/600 · 已批 ${stats.aiDoneCount}</strong></span>
      </div>
    `;
  }

  function renderMainWorkspace() {
    const { store, camera } = window.CM1000;
    const container = document.getElementById('mainWorkspace');
    if (!container) return;

    // 若顶部处于加载态/空状态/异常状态演示，优先展示对应高保真状态页
    const boundaryHtml = renderBoundaryStateView(store.uiStateMode, store.currentRoute);
    if (boundaryHtml) {
      container.innerHTML = boundaryHtml;
      return;
    }

    const V = window.CM1000Views;
    let html = '';
    switch (store.currentRoute) {
      case 'capture':   html = V.renderCaptureView(); break;
      case 'rounds':    html = V.renderRoundsView(); break;
      case 'progress':  html = V.renderProgressView(); break;
      case 'tasks':     html = V.renderTasksView(); break;
      case 'review':    html = V.renderReviewView(); break;
      case 'analytics': html = V.renderAnalyticsView(); break;
      case 'textbooks': html = V.renderTextbooksView(); break;
      case 'settings':  html = V.renderSettingsView(); break;
      default:          html = V.renderCaptureView();
    }
    container.innerHTML = html;

    // 若用户开启了真实 WebRTC 摄像头且切回了录入工作台，重新挂载视频流句柄
    if (store.currentRoute === 'capture' && camera.useRealWebRTC && camera.mediaStream) {
      const videoEl = document.getElementById('realCameraVideo');
      if (videoEl) videoEl.srcObject = camera.mediaStream;
    }
  }

  function renderAll() {
    renderTopStateSwitcher();
    renderSidebar();
    renderMainWorkspace();
    renderStatusBar();
  }

  // ==================== 全部用户交互动作集 AppActions ====================
  window.AppActions = {
    switchRoute(routeId) {
      window.CM1000.store.currentRoute = routeId;
      renderAll();
    },

    setUiStateMode(mode) {
      window.CM1000.store.uiStateMode = mode;
      renderAll();
    },

    recoverFromErrorState() {
      window.CM1000.store.uiStateMode = 'normal';
      renderAll();
      showToast('✓ CM1000 高拍仪 USB 3.0 通道及异步队列已恢复正常连接');
    },

    // F8 核心快门动作
    triggerShutter() {
      const { store, camera, pipeline } = window.CM1000;
      if (store.uiStateMode !== 'normal') {
        showToast('当前处于演示异常/加载状态，请先切回“正常状态”再拍照', 'warn');
        return;
      }
      if (store.currentRoute !== 'capture') {
        store.currentRoute = 'capture';
        renderAll();
      }

      const result = store.triggerCapture(camera, pipeline);
      if (!result) return;

      // 闪光灯快门视觉反馈
      const flash = document.getElementById('shutterFlash');
      if (flash) {
        flash.classList.add('active');
        setTimeout(() => flash.classList.remove('active'), 140);
      }

      if (result.retakeCompleted) {
        showToast(`✓ 已完成 ${result.retakeCompleted.studentCode} · P${result.retakeCompleted.pageNo} 定点重拍，游标已自动回到连续录入位置`);
      } else {
        const nextStu = store.students.find(s => s.index === store.captureSession.currentStudentIndex);
        showToast(
          `📸 已拍 ${result.snapshot.studentCode}·P${result.snapshot.pageNo} (已入后台异步队列) → 自动推进至 ${nextStu ? nextStu.code : ''}·P${store.captureSession.currentPageNo}`
        );
      }
    },

    async toggleRealCamera() {
      const { camera } = window.CM1000;
      const videoEl = document.getElementById('realCameraVideo');
      if (camera.useRealWebRTC) {
        camera.disconnectRealCamera(videoEl);
        renderAll();
        showToast('已切回 CM1000 高清校本纸面仿真流');
      } else {
        try {
          await camera.connectRealCamera(videoEl);
          renderAll();
          showToast('✓ 已接入本机真实摄像头实时画面');
        } catch (err) {
          showToast(err.message || '本机未检测到可用摄像头，继续使用 CM1000 仿真流', 'warn');
        }
      }
    },

    setNextSimulatedAnomaly(val) {
      window.CM1000.store.captureSession.nextSimulatedAnomaly = val;
      renderMainWorkspace();
      if (val !== 'normal') {
        showToast('已开启单次异常模拟：下次按 F8 拍照后后台 OpenCV 将自动拦截并记入异常管理，不阻断前台推进', 'warn');
      }
    },

    toggleAutoAdvancePage(checked) {
      window.CM1000.store.captureSession.autoAdvancePage = checked;
    },

    toggleAutoSwitchStudent(checked) {
      window.CM1000.store.captureSession.autoSwitchStudent = checked;
    },

    stepStudent(delta) {
      const sess = window.CM1000.store.captureSession;
      const next = Math.min(200, Math.max(1, sess.currentStudentIndex + delta));
      sess.currentStudentIndex = next;
      sess.currentPageNo = window.CM1000.store.getActiveRoundPages()[0];
      renderAll();
    },

    toggleOrderDirection() {
      const sess = window.CM1000.store.captureSession;
      sess.orderDirection = sess.orderDirection === 'asc' ? 'desc' : 'asc';
      renderAll();
      showToast(`已切换为${sess.orderDirection === 'asc' ? '正序递增 (S001→S200)' : '反序递减 (S200→S001)'}`);
    },

    setOrderDirection(dir) {
      window.CM1000.store.captureSession.orderDirection = dir;
      renderAll();
    },

    selectPageManually(pageNo) {
      const sess = window.CM1000.store.captureSession;
      sess.retakeTarget = null;
      sess.currentPageNo = pageNo;
      renderAll();
    },

    jumpToStudentInput() {
      const input = document.getElementById('jumpStuInput');
      if (!input) return;
      const idx = Math.min(200, Math.max(1, parseInt(input.value, 10) || 1));
      const sess = window.CM1000.store.captureSession;
      sess.currentStudentIndex = idx;
      sess.currentPageNo = window.CM1000.store.getActiveRoundPages()[0];
      renderAll();
      showToast(`游标已跳转至学生 S${String(idx).padStart(3, '0')}`);
    },

    markCurrentStudentAbsent() {
      const { store } = window.CM1000;
      const sess = store.captureSession;
      const stu = store.students.find(s => s.index === sess.currentStudentIndex);
      if (!stu) return;
      store.activeTextbook.pages.forEach(p => {
        stu.pages[p].captured = false;
        stu.pages[p].anomalyType = 'normal';
        stu.pages[p].opencvStatus = 'absent';
      });
      const step = sess.orderDirection === 'asc' ? 1 : -1;
      sess.currentStudentIndex = Math.min(200, Math.max(1, sess.currentStudentIndex + step));
      sess.currentPageNo = store.getActiveRoundPages()[0];
      renderAll();
      showToast(`已跳过缺交编号 ${stu.code}，避免后续学生编号发生顺延错位`);
    },

    // 单双页轮次切换
    applyRoundMode(mode, round, direction, startIdx) {
      window.CM1000.store.applyRoundPreset(mode, round, direction, startIdx);
      renderAll();
      const desc = mode === 'continuous'
        ? `连续整本录入 (${direction === 'asc' ? '正序' : '反序'})`
        : `单双页分轮 · 第 ${round} 轮 (${direction === 'asc' ? '正序拍正面' : '反序拍背面'})`;
      showToast(`✓ 已应用轮次模式：${desc}`);
    },

    applyCustomRoundCursor() {
      const idxEl = document.getElementById('roundStartIdx');
      const idx = Math.min(200, Math.max(1, parseInt(idxEl ? idxEl.value : '143', 10) || 143));
      window.CM1000.store.captureSession.currentStudentIndex = idx;
      renderAll();
      showToast(`起始录入游标已更新为 S${String(idx).padStart(3, '0')}`);
    },

    // 定点重拍 / 补拍（拍完 1 张自动返回原连续进度）
    startTargetedRetake(studentCode, pageNo) {
      const { store } = window.CM1000;
      store.captureSession.retakeTarget = { studentCode, pageNo };
      store.currentRoute = 'capture';
      renderAll();
      showToast(`已锁定定点重拍：${studentCode} · P${pageNo}，按 F8 拍完后将自动恢复原进度`, 'warn');
    },

    cancelRetakeMode() {
      window.CM1000.store.captureSession.retakeTarget = null;
      renderAll();
    },

    openQuickRetakeModal() {
      const { store } = window.CM1000;
      const pages = store.activeTextbook.pages;
      openModal(
        '定点重拍 / 漏页补拍定位器',
        `
          <p style="font-size:12.5px;color:var(--text-secondary);margin-bottom:14px;">
            选择需要覆盖重拍或补拍的匿名学生编号与页码。锁定后按一次 <span class="kbd-tag">F8</span> 完成拍摄，游标将自动跳回当前连续录入位置（S${String(store.captureSession.currentStudentIndex).padStart(3, '0')}）。
          </p>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
            <div>
              <label style="font-weight:600;display:block;margin-bottom:6px;">目标学生序号 (1 ~ 200)</label>
              <input type="number" id="modalRetakeStuIdx" class="form-control" style="width:100%;" min="1" max="200" value="38" />
            </div>
            <div>
              <label style="font-weight:600;display:block;margin-bottom:6px;">目标教材页码</label>
              <select id="modalRetakePage" class="form-select" style="width:100%;">
                ${pages.map(p => `<option value="${p}" ${p === 16 ? 'selected' : ''}>第 ${p} 页 (P${p})</option>`).join('')}
              </select>
            </div>
          </div>
        `,
        `
          <button class="btn" onclick="AppActions.closeModal()">取消</button>
          <button class="btn btn-primary" onclick="AppActions.confirmQuickRetakeModal()">锁定目标并进入拍照</button>
        `
      );
    },

    confirmQuickRetakeModal() {
      const idx = Math.min(200, Math.max(1, parseInt(document.getElementById('modalRetakeStuIdx').value, 10) || 1));
      const page = parseInt(document.getElementById('modalRetakePage').value, 10);
      const code = 'S' + String(idx).padStart(3, '0');
      closeModal();
      this.startTargetedRetake(code, page);
    },

    // 进度筛选与异常处置
    setProgressFilter(f) {
      window.CM1000Views.progressFilterState.filter = f;
      renderMainWorkspace();
    },

    searchProgressStudent(val) {
      window.CM1000Views.progressFilterState.searchCode = val.trim();
      renderMainWorkspace();
    },

    reassignWrongPage(studentCode, pageNo) {
      const stu = window.CM1000.store.students.find(s => s.code === studentCode);
      if (stu && stu.pages[pageNo]) {
        stu.pages[pageNo].anomalyType = 'normal';
        stu.pages[pageNo].anomalyLabel = '';
        stu.pages[pageNo].opencvStatus = 'done';
        stu.pages[pageNo].aiStatus = 'queued';
      }
      renderAll();
      showToast(`✓ 已修正 ${studentCode}·P${pageNo} 页码绑定并重新推入 DeepSeek 批改队列`);
    },

    forceAcceptAnomaly(studentCode, pageNo) {
      const stu = window.CM1000.store.students.find(s => s.code === studentCode);
      if (stu && stu.pages[pageNo]) {
        stu.pages[pageNo].captured = true;
        stu.pages[pageNo].anomalyType = 'normal';
        stu.pages[pageNo].anomalyLabel = '';
        stu.pages[pageNo].opencvStatus = 'done';
        stu.pages[pageNo].aiStatus = 'queued';
      }
      renderAll();
      showToast(`已放行 ${studentCode}·P${pageNo} 进入后台 AI 批改`);
    },

    // 学生编号错位批量平移纠正弹窗
    openOffsetCorrectionModal(defaultStartIdx = 118) {
      openModal(
        '学生编号顺延错位批量平移纠正',
        `
          <div style="background:#fffbeb;border:1px solid #fcd34d;padding:10px 12px;border-radius:6px;font-size:12.5px;color:#92400e;margin-bottom:14px;">
            <strong>典型使用场景：</strong>若 S118 同学未交作业但录入时未点跳过，导致实际属于 S119~S125 的纸质图片全部错绑到了 S118~S124 名下。使用本工具可将该区间已拍图片一键向后顺延 <strong>+1 号</strong> 归位，无需重新扫描！
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin-bottom:12px;">
            <div>
              <label style="font-weight:600;display:block;margin-bottom:6px;">起始学生序号</label>
              <input type="number" id="offsetFromIdx" class="form-control" style="width:100%;" min="1" max="200" value="${defaultStartIdx}" />
            </div>
            <div>
              <label style="font-weight:600;display:block;margin-bottom:6px;">结束学生序号</label>
              <input type="number" id="offsetToIdx" class="form-control" style="width:100%;" min="1" max="200" value="125" />
            </div>
            <div>
              <label style="font-weight:600;display:block;margin-bottom:6px;">编号平移方向</label>
              <select id="offsetDeltaSelect" class="form-select" style="width:100%;">
                <option value="1" selected>整体顺延 +1 号 (漏扫缺交)</option>
                <option value="-1">整体前移 -1 号 (重复多拍)</option>
              </select>
            </div>
          </div>
          <div style="font-size:12px;color:var(--text-muted);">
            操作预览：原绑在 S118 的 3 页图片将归位至 S119……直至 S125 归位至 S126；腾出的 S118 自动标记为待补拍/缺交。
          </div>
        `,
        `
          <button class="btn" onclick="AppActions.closeModal()">取消</button>
          <button class="btn btn-primary" onclick="AppActions.executeOffsetCorrection()">确认执行批量编号归位</button>
        `
      );
    },

    executeOffsetCorrection() {
      const fromIdx = parseInt(document.getElementById('offsetFromIdx').value, 10) || 118;
      const toIdx = parseInt(document.getElementById('offsetToIdx').value, 10) || 125;
      const delta = parseInt(document.getElementById('offsetDeltaSelect').value, 10) || 1;
      const res = window.CM1000.store.shiftStudentCodes(fromIdx, toIdx, delta);
      closeModal();
      renderAll();
      showToast(`✓ 已完成 ${res.moved} 名学生编号平移纠偏！腾出编号 ${res.vacatedCode} 已标为待补拍`);
    },

    inspectStudentDetail(stuIdx) {
      const { store } = window.CM1000;
      const stu = store.students.find(s => s.index === stuIdx);
      if (!stu) return;
      const pages = store.activeTextbook.pages;

      openModal(
        `学生采集与批改档案 — ${stu.code} (匿名编号)`,
        `
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:14px;">
            ${pages.map(p => {
              const r = stu.pages[p];
              const thumb = window.CM1000.generateWorksheetSVG({
                studentCode: stu.code,
                pageNo: p,
                anomalyType: r.anomalyType || 'normal',
                textbookTitle: store.activeTextbook.name
              });
              return `
                <div style="border:1px solid var(--border-light);border-radius:6px;padding:8px;background:var(--bg-subtle);">
                  <div style="display:flex;justify-content:space-between;margin-bottom:6px;font-weight:700;font-family:var(--font-mono);">
                    <span>P${p}</span>
                    <span class="badge ${r.captured ? (r.anomalyType !== 'normal' ? 'badge-warning' : 'badge-success') : 'badge-danger'}">
                      ${r.captured ? (r.anomalyLabel || '已采集') : '未拍'}
                    </span>
                  </div>
                  <img src="${thumb}" style="width:100%;border-radius:4px;border:1px solid #cbd5e1;margin-bottom:8px;" />
                  <button class="btn btn-sm btn-primary" style="width:100%;"
                    onclick="AppActions.closeModal();AppActions.startTargetedRetake('${stu.code}', ${p});">
                    📷 ${r.captured ? '定点重拍此页' : '立即补拍此页'}
                  </button>
                </div>
              `;
            }).join('')}
          </div>
          <div style="font-size:12.5px;color:var(--text-secondary);display:flex;justify-content:space-between;">
            <span>AI 总分：<strong>${stu.totalScore !== null ? stu.totalScore + ' / 100 分' : '等待三页齐备后汇总'}</strong></span>
            <button class="btn btn-sm" onclick="CM1000.store.captureSession.currentStudentIndex=${stu.index};AppActions.closeModal();AppActions.switchRoute('capture');">
              将连续录入游标设为此学生
            </button>
          </div>
        `
      );
    },

    // AI 任务中心控制
    toggleAiPipelinePause() {
      const job = window.CM1000.store.aiJobState;
      job.paused = !job.paused;
      renderAll();
      showToast(job.paused ? '已暂停后台 DeepSeek API 请求（前台拍照录入仍可继续）' : '▶ 已恢复后台异步批改流水线');
    },

    setAiConcurrency(val) {
      window.CM1000.store.aiJobState.concurrency = parseInt(val, 10) || 6;
      renderMainWorkspace();
      showToast(`已将后台异步批改并发度调整为 ${val} 线程`);
    },

    retrySingleFailedTask(taskId) {
      const job = window.CM1000.store.aiJobState;
      job.failedTasks = job.failedTasks.filter(t => t.taskId !== taskId);
      renderAll();
      showToast(`任务 ${taskId} 已重新推入异步批改队列`);
    },

    retryAllFailedTasks() {
      const job = window.CM1000.store.aiJobState;
      const count = job.failedTasks.length;
      job.failedTasks = [];
      renderAll();
      showToast(`✓ 已批量重推 ${count} 项挂起任务进入 DeepSeek 批改队列`);
    },

    // 人工复核中心交互
    selectReviewItem(id) {
      window.CM1000Views.reviewViewState.selectedReviewId = id;
      renderMainWorkspace();
    },

    setReviewFilter(status) {
      window.CM1000Views.reviewViewState.filterStatus = status;
      renderMainWorkspace();
    },

    zoomReviewImage(delta) {
      const st = window.CM1000Views.reviewViewState;
      st.zoomLevel = Math.min(2.2, Math.max(0.6, +(st.zoomLevel + delta).toFixed(2)));
      renderMainWorkspace();
    },

    resetReviewZoom() {
      window.CM1000Views.reviewViewState.zoomLevel = 1.0;
      renderMainWorkspace();
    },

    toggleReviewAiBoxes() {
      const st = window.CM1000Views.reviewViewState;
      st.showAiBoxes = !st.showAiBoxes;
      renderMainWorkspace();
    },

    quickSetReviewScore(val) {
      const el = document.getElementById('teacherScoreInput');
      if (el) el.value = val;
    },

    confirmReviewScore(itemId, adoptAiDirectly) {
      const { store } = window.CM1000;
      const item = store.reviewItems.find(i => i.id === itemId);
      if (!item) return;

      if (adoptAiDirectly) {
        item.teacherScore = item.aiScore;
        item.status = 'confirmed';
      } else {
        const inputEl = document.getElementById('teacherScoreInput');
        const val = inputEl ? Math.min(item.fullScore, Math.max(0, Number(inputEl.value))) : item.aiScore;
        item.teacherScore = val;
        item.status = val === item.aiScore ? 'confirmed' : 'modified';
      }

      // 同步更新学生成绩档案复核标记
      const stu = store.students.find(s => s.code === item.studentCode);
      if (stu) {
        stu.reviewed = true;
        if (stu.totalScore !== null) {
          stu.totalScore = Math.min(100, Math.max(0, stu.totalScore + (item.teacherScore - item.aiScore)));
        }
      }

      // 自动跳到下一道待复核题目
      const nextPending = store.reviewItems.find(i => i.status === 'pending');
      if (nextPending) {
        window.CM1000Views.reviewViewState.selectedReviewId = nextPending.id;
      }

      renderAll();
      showToast(`✓ 已归档 ${item.studentCode} (${item.qid}) 复核得分：${item.teacherScore} 分`);
    },

    batchApproveAllReviews() {
      const { store } = window.CM1000;
      let count = 0;
      store.reviewItems.forEach(item => {
        if (item.status === 'pending') {
          item.teacherScore = item.aiScore;
          item.status = 'confirmed';
          count++;
        }
      });
      renderAll();
      showToast(`✓ 已批量采纳全部 ${count} 道待审题目的 AI 建议评分`);
    },

    // 学情分析导出与简报
    exportAnonymousCsv() {
      const { store } = window.CM1000;
      const rows = ['Student_Anonymous_Code,Textbook_ID,Objective_Score,Subjective_Score,Total_Score,Review_Status'];
      store.students.forEach(s => {
        rows.push(`${s.code},${store.activeTextbook.id},${s.objectiveScore ?? ''},${s.subjectiveScore ?? ''},${s.totalScore ?? ''},${s.reviewed ? 'Reviewed' : 'Auto'}`);
      });
      const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `CM1000_匿名成绩总表_${store.activeTextbook.id}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('✓ 已导出匿名编号成绩单 CSV 文件');
    },

    generateLectureBrief() {
      openModal(
        '晚自习课堂讲评重点简报（DeepSeek 自动归纳）',
        `
          <div style="font-size:13px;line-height:1.7;color:var(--text-primary);">
            <p style="margin-bottom:10px;"><strong>一、班级整体掌握概况：</strong>已批改样本均分 <strong>74.8 分</strong>，客观题第 1、2 题得分率超 85%，平抛基础规律掌握扎实。</p>
            <p style="margin-bottom:10px;"><strong>二、重点共性失分题（建议优先讲评 15 分钟）：</strong></p>
            <ul style="padding-left:18px;margin-bottom:12px;color:var(--text-secondary);">
              <li><strong>Q7 双星系统推导 (得分率 54.1%)：</strong>约 38% 的学生能正确求出角速度 ω，但在合并两星动能时漏写系数 <code>1/2</code> 或混淆轨道半径 <code>r₁</code> 与间距 <code>L</code>。</li>
              <li><strong>Q3 火车转弯多选题 (得分率 72.5%)：</strong>超速通过弯道时向心力合力方向仍为<strong>水平指向弯道内侧</strong>，24% 的学生漏选 D 项。</li>
              <li><strong>Q4 频闪实验填空 (得分率 78.8%)：</strong>有效数字保留不规范（将 <code>3.00 m/s</code> 写成 <code>3 m/s</code>）。</li>
            </ul>
            <p style="font-size:12px;color:var(--text-muted);">典型错例匿名编号参考：S018、S045、S089（点击人工复核中心可直接投屏匿名原图对比讲评，保护学生自尊心）。</p>
          </div>
        `
      );
    },

    // 教材管理与系统设置
    activateTextbook(tbId) {
      const { store } = window.CM1000;
      const found = store.textbooks.find(t => t.id === tbId);
      if (found) {
        if (!found.questions || found.questions.length === 0) {
          found.questions = store.textbooks[0].questions.map(q => ({ ...q, page: found.pages[0] }));
        }
        store.activeTextbook = found;
        store.captureSession.currentPageNo = found.pages[0];
        renderAll();
        showToast(`✓ 已切换当前校本教材为：${found.name}`);
      }
    },

    mockImportTextbookTemplate() {
      showToast('已打开校本教材 ArUco 模板导入接口 (支持 PDF 自动提取题框与评分标答)');
    },

    testDecoupledInterfaces() {
      showToast('⚡ SDK 握手 4ms ｜ OpenCV Worker 正常 ｜ DeepSeek Mock 网关延迟 38ms');
    },

    saveSystemSettings() {
      showToast('✓ 系统配置已持久化至本地工作区配置库');
    },

    closeModal: closeModal
  };

  // ==================== 全局键盘快捷键绑定 (F8 拍照 / [ ] 切换学生) ====================
  function bindGlobalShortcuts() {
    window.addEventListener('keydown', (e) => {
      // F8 全局触发高拍仪快门
      if (e.key === 'F8') {
        e.preventDefault();
        window.AppActions.triggerShutter();
        return;
      }

      // 若焦点在输入框内则不拦截普通按键
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (e.key === '[') {
        e.preventDefault();
        window.AppActions.stepStudent(-1);
      } else if (e.key === ']') {
        e.preventDefault();
        window.AppActions.stepStudent(1);
      }
    });
  }

  // ==================== 启动入口 ====================
  window.addEventListener('DOMContentLoaded', () => {
    const { store, pipeline } = window.CM1000;
    bindGlobalShortcuts();

    // 订阅后台异步流水线心跳刷新（仅在不打扰用户表单输入时轻量刷新侧栏与状态）
    store.subscribe((reason) => {
      if (reason === 'pipeline_tick') {
        renderSidebar();
        renderStatusBar();
        const activeTag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
        if (activeTag !== 'input' && activeTag !== 'select') {
          if (store.currentRoute === 'tasks' || store.currentRoute === 'capture') {
            renderMainWorkspace();
          }
        }
      } else {
        renderAll();
      }
    });

    pipeline.startDaemon();
    renderAll();
  });
})(window);
