/**
 * 视图模块 ① 作业录入工作台 & ② 单双页轮次切换界面
 * 核心关注点：
 * - 实时高拍仪画面居中占最大视野，当前学生编号 (如 S143) 与当前页码 (如 P16) 40px 超大字号抬头可见，支持站立翻页盲拍
 * - 支持 F8 全局快门、自动推进页码、自动切换学生、正反序切换
 * - 支持单双页分轮录入（第一轮正面奇页正序 S001→S200，第二轮整摞翻面反序 S200→S001）
 * - 后台 OpenCV / DeepSeek 异步投递，0ms 等待连续拍图；无需逐人预检或手动切题
 */

(function (window) {
  'use strict';

  function renderCaptureView(ctx) {
    const { store, camera } = window.CM1000;
    const sess = store.captureSession;
    const stats = store.getGlobalStats();
    const activePages = store.getActiveRoundPages();
    const currentStu = store.students.find(s => s.index === sess.currentStudentIndex) || store.students[0];

    const displayCode = sess.retakeTarget ? sess.retakeTarget.studentCode : currentStu.code;
    const displayPage = sess.retakeTarget ? sess.retakeTarget.pageNo : sess.currentPageNo;

    const previewSvgUrl = window.CM1000.generateWorksheetSVG({
      studentCode: displayCode,
      pageNo: displayPage,
      anomalyType: sess.nextSimulatedAnomaly,
      textbookTitle: store.activeTextbook.name
    });

    const modeBadgeText = sess.captureMode === 'continuous'
      ? '连续整本录入 (逐人拍完所有页)'
      : `单双页分轮 · 第${sess.oddEvenRound}轮 (${activePages.map(p => 'P' + p).join(', ')})`;

    const orderBadgeText = sess.orderDirection === 'asc'
      ? '正序递增 (S001 → S200)'
      : '反序递减 (S200 → S001)';

    return `
      <div class="page-header">
        <div class="page-title-group">
          <h1>
            <span>作业录入工作台</span>
            <span class="badge badge-info">${modeBadgeText}</span>
            <span class="badge ${sess.orderDirection === 'asc' ? 'badge-neutral' : 'badge-warning'}">${orderBadgeText}</span>
          </h1>
          <div class="page-subtitle">
            当前教材：${store.activeTextbook.name} · ${store.activeTextbook.chapter} ｜ 全程免手动切题，后台自动纠偏异步批改
          </div>
        </div>
        <div class="header-actions">
          <button class="btn btn-sm" onclick="AppActions.switchRoute('rounds')">
            ⇄ 单双页/正反序轮次配置
          </button>
          <button class="btn btn-sm" onclick="AppActions.toggleRealCamera()">
            ${camera.useRealWebRTC ? '⏹ 切回 CM1000 仿真流' : '📷 接入本机真实摄像头'}
          </button>
          <button class="btn btn-sm btn-warning" onclick="AppActions.openQuickRetakeModal()">
            ↺ 定点重拍 / 补拍
          </button>
        </div>
      </div>

      <div class="page-body no-scroll">
        <div class="capture-layout">
          <!-- 左侧核心区域：高拍仪实时画面 + 站立式超大 HUD -->
          <div class="camera-stage">
            <div class="standing-hud-bar">
              <div class="hud-Main-identifiers">
                <div class="hud-big-box ${sess.retakeTarget ? 'retake-mode' : ''}">
                  <span class="hud-box-label">${sess.retakeTarget ? '定点重拍学生' : '当前学生编号'}</span>
                  <span class="hud-box-number" id="hudStudentCode">${displayCode}</span>
                </div>

                <div class="hud-big-box page-box ${sess.retakeTarget ? 'retake-mode' : ''}">
                  <span class="hud-box-label">${sess.retakeTarget ? '补拍目标页' : '当前待拍页码'}</span>
                  <span class="hud-box-number" id="hudPageNo">P${displayPage}</span>
                </div>

                <div class="hud-mode-tags">
                  <span style="color:#94a3b8;font-size:12px;">
                    已录总进度：<strong style="color:#fff;font-family:var(--font-mono);">${stats.capturedCount} / ${stats.totalExpected}</strong> 张
                    （异常待处理 <strong style="color:#fbbf24;">${stats.anomalyCount + stats.missingInScannedRange}</strong>）
                  </span>
                  <span style="color:#38bdf8;font-size:12px;">
                    ${sess.retakeTarget
                      ? '⚠ 重拍模式已锁定：按 F8 拍完此张后自动跳回原录入位置 S' + String(sess.currentStudentIndex).padStart(3, '0')
                      : '✓ ArUco 四角定位已锁定 · 按 [F8] 拍照后立即跳至下一张，后台异步入队'}
                  </span>
                </div>
              </div>

              <div class="hud-Quick-jump">
                ${sess.retakeTarget ? `
                  <button class="hud-nav-btn" style="border-color:#f59e0b;color:#fcd34d;" onclick="AppActions.cancelRetakeMode()">取消重拍</button>
                ` : `
                  <button class="hud-nav-btn" title="上一位学生 (快捷键 [ )" onclick="AppActions.stepStudent(-1)">◀ 上一生</button>
                  <button class="hud-nav-btn" title="下一位学生 (快捷键 ] )" onclick="AppActions.stepStudent(1)">下一生 ▶</button>
                  <button class="hud-nav-btn" title="翻转正反序" onclick="AppActions.toggleOrderDirection()">
                    ${sess.orderDirection === 'asc' ? '↓ 正序' : '↑ 反序'}
                  </button>
                `}
              </div>
            </div>

            <!-- 实时高拍仪画面视口 -->
            <div class="camera-viewport">
              <div id="shutterFlash" class="shutter-flash"></div>
              <video id="realCameraVideo" class="camera-feed-video" autoplay playsinline muted
                style="display:${camera.useRealWebRTC ? 'block' : 'none'};"></video>
              <img id="simCameraImg" class="camera-feed-img" src="${previewSvgUrl}" alt="CM1000 实时高拍仪预览画面"
                style="display:${camera.useRealWebRTC ? 'none' : 'block'};" />

              <div class="viewport-overlay-badges">
                <span class="cam-pill">● LIVE 30fps · ${camera.resolution}</span>
                <span class="cam-pill">LED 补光灯: ${camera.ledLightOn ? '开启 (无影均光)' : '关闭'}</span>
                <span class="cam-pill">自动纠偏切边: 已就绪</span>
              </div>
            </div>

            <!-- 底部快门与异常模拟测试台 -->
            <div class="camera-bottom-bar">
              <div style="display:flex;align-items:center;gap:10px;">
                <span style="color:#94a3b8;font-size:12px;">原型异常注入测试：</span>
                <select class="form-select" style="background:#1e293b;color:#e2e8f0;border-color:#334155;font-size:12px;padding:4px 8px;"
                  onchange="AppActions.setNextSimulatedAnomaly(this.value)">
                  <option value="normal" ${sess.nextSimulatedAnomaly === 'normal' ? 'selected' : ''}>正常清晰纸面 (默认)</option>
                  <option value="wrong_page" ${sess.nextSimulatedAnomaly === 'wrong_page' ? 'selected' : ''}>模拟拍错页码 (触发后台错页告警)</option>
                  <option value="blur" ${sess.nextSimulatedAnomaly === 'blur' ? 'selected' : ''}>模拟翻页手抖模糊 (触发低清晰度告警)</option>
                </select>
              </div>

              <button class="shutter-btn-f8" onclick="AppActions.triggerShutter()">
                <span>立即拍照录入</span>
                <span class="shutter-f8-key">F8</span>
              </button>

              <div style="display:flex;align-items:center;gap:12px;color:#cbd5e1;font-size:12px;">
                <label style="display:flex;align-items:center;gap:5px;cursor:pointer;">
                  <input type="checkbox" ${sess.autoAdvancePage ? 'checked' : ''} onchange="AppActions.toggleAutoAdvancePage(this.checked)"/>
                  自动推进页码
                </label>
                <label style="display:flex;align-items:center;gap:5px;cursor:pointer;">
                  <input type="checkbox" ${sess.autoSwitchStudent ? 'checked' : ''} onchange="AppActions.toggleAutoSwitchStudent(this.checked)"/>
                  自动切换学生
                </label>
              </div>
            </div>
          </div>

          <!-- 右侧辅助列：当前学生页码进度器 + 快捷跳转 + 异步后台流水线实时胶片 -->
          <div class="capture-side-panel">
            <!-- 当前学生页码卡片 -->
            <div class="card">
              <div class="card-header">
                <span>当前学生页码状态 (${currentStu.code})</span>
                <span class="badge badge-neutral">匿名编号模式</span>
              </div>
              <div class="card-body">
                <div style="display:flex;gap:6px;margin-bottom:8px;">
                  <input type="number" id="jumpStuInput" class="form-control" style="flex:1;" min="1" max="200"
                    placeholder="输入编号 1~200 跳转" value="${sess.currentStudentIndex}" />
                  <button class="btn btn-sm" onclick="AppActions.jumpToStudentInput()">跳转学生</button>
                  <button class="btn btn-sm btn-danger" title="该生未交作业，标记整本缺交并跳到下一生" onclick="AppActions.markCurrentStudentAbsent()">缺交跳过</button>
                </div>

                <div class="page-stepper-row">
                  ${store.activeTextbook.pages.map(p => {
                    const pRec = currentStu.pages[p];
                    const inActiveRound = activePages.includes(p);
                    const isCurrent = (!sess.retakeTarget && sess.currentPageNo === p);
                    const cls = isCurrent ? 'current' : (pRec && pRec.captured ? 'done' : (!inActiveRound ? 'skipped-round' : ''));
                    return `
                      <div class="page-step-chip ${cls}" onclick="AppActions.selectPageManually(${p})" title="点击手动切换至 P${p}">
                        <div style="font-family:var(--font-mono);font-size:15px;font-weight:800;">P${p}</div>
                        <div style="font-size:11px;margin-top:2px;">
                          ${isCurrent ? '● 待拍' : (pRec && pRec.captured ? '✓ 已拍' : (!inActiveRound ? '下轮拍' : '未拍'))}
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>

            <!-- 后台异步流水线实时吞吐监控（证明绝不卡顿前台） -->
            <div class="card" style="flex:1;display:flex;flex-direction:column;min-height:0;">
              <div class="card-header">
                <span>最近拍图流 & 后台异步状态</span>
                <span class="badge badge-info">非阻塞队列</span>
              </div>
              <div class="card-body" style="flex:1;display:flex;flex-direction:column;min-height:0;padding-top:10px;">
                <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:8px 10px;margin-bottom:10px;font-size:12px;display:flex;justify-content:space-between;">
                  <span>OpenCV 已切题: <strong>${stats.opencvDoneCount}</strong></span>
                  <span>DeepSeek 已批: <strong style="color:var(--success-text);">${stats.aiDoneCount}</strong></span>
                  <span>排队中: <strong style="color:var(--brand-primary);">${Math.max(0, stats.capturedCount - stats.aiDoneCount)}</strong></span>
                </div>

                <div class="filmstrip-list">
                  ${sess.recentCaptures.map(item => {
                    const stuObj = store.students.find(s => s.code === item.studentCode);
                    const liveRec = stuObj && stuObj.pages[item.pageNo];
                    let badgeHtml = '<span class="badge badge-info">OpenCV 切题中</span>';
                    if (liveRec) {
                      if (liveRec.anomalyType !== 'normal') {
                        badgeHtml = `<span class="badge badge-danger">${liveRec.anomalyLabel}</span>`;
                      } else if (liveRec.aiStatus === 'done') {
                        badgeHtml = '<span class="badge badge-success">AI 批改完成</span>';
                      } else if (liveRec.aiStatus === 'grading') {
                        badgeHtml = '<span class="badge badge-info">DeepSeek 批改中</span>';
                      }
                    }
                    return `
                      <div class="filmstrip-item">
                        <div>
                          <strong style="font-family:var(--font-mono);font-size:13.5px;">${item.studentCode} · P${item.pageNo}</strong>
                          ${item.isRetake ? '<span class="badge badge-warning" style="margin-left:4px;">重拍覆盖</span>' : ''}
                          <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">
                            ${item.timestamp} · 清晰度 ${item.clarity}%
                          </div>
                        </div>
                        <div style="display:flex;align-items:center;gap:6px;">
                          ${badgeHtml}
                          <button class="btn btn-sm" style="padding:2px 7px;font-size:11px;"
                            onclick="AppActions.startTargetedRetake('${item.studentCode}', ${item.pageNo})">重拍</button>
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== ② 单双页轮次切换界面 ====================
  function renderRoundsView() {
    const { store } = window.CM1000;
    const sess = store.captureSession;
    const pages = store.activeTextbook.pages; // [15, 16, 17]

    // 统计各页独立完成率
    const pageStats = pages.map(p => {
      const count = store.students.filter(s => s.pages[p] && s.pages[p].captured).length;
      return { pageNo: p, count, pct: Math.round((count / 200) * 100) };
    });

    return `
      <div class="page-header">
        <div class="page-title-group">
          <h1>单双页分轮录入 & 正反序切换中心</h1>
          <div class="page-subtitle">
            针对校本活页/装订教材翻页痛点设计：支持“第一轮全班拍正面(正序) → 整摞翻转180° → 第二轮全班拍背面(反序 S200→S001)”免翻书极速录入
          </div>
        </div>
        <div class="header-actions">
          <button class="btn btn-primary" onclick="AppActions.switchRoute('capture')">
            返回高拍仪工作台继续录入 →
          </button>
        </div>
      </div>

      <div class="page-body">
        <!-- 各页码独立完成进度条 -->
        <div class="card" style="margin-bottom:16px;">
          <div class="card-header">
            <span>当前批次各页码采集覆盖率（200 名学生 × 3 页 = 600 张）</span>
            <span class="badge badge-info">实时统计</span>
          </div>
          <div class="card-body" style="display:grid;grid-template-columns:repeat(3, 1fr);gap:16px;">
            ${pageStats.map((ps, idx) => `
              <div style="padding:12px;border:1px solid var(--border-light);border-radius:8px;background:var(--bg-subtle);">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <strong style="font-size:15px;font-family:var(--font-mono);">第 ${ps.pageNo} 页 (${idx % 2 === 0 ? '正面/奇数序' : '反面/偶数序'})</strong>
                  <span class="badge ${ps.pct > 70 ? 'badge-success' : 'badge-neutral'}">${ps.count} / 200 张 (${ps.pct}%)</span>
                </div>
                <div class="mini-bar" style="height:8px;background:#e2e8f0;margin-top:10px;">
                  <div class="mini-bar-fill" style="width:${ps.pct}%;"></div>
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- 三大高频物理摆拍工作流卡片 -->
        <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:16px;margin-bottom:16px;">
          <!-- 模式 A -->
          <div class="card" style="border:${sess.captureMode === 'continuous' ? '2px solid var(--brand-primary)' : '1px solid var(--border-light)'};">
            <div class="card-header">
              <span>方案 A：逐人整本连续录入</span>
              ${sess.captureMode === 'continuous' ? '<span class="badge badge-info">当前生效中</span>' : ''}
            </div>
            <div class="card-body">
              <p style="color:var(--text-secondary);font-size:12.5px;line-height:1.6;margin-bottom:12px;">
                适用装订成册校本教材：每拿起一本学生作业，依次翻拍 <strong>P15 → P16 → P17</strong>，拍满 3 张后系统自动切至下一名学生编号。
              </p>
              <div style="background:#f8fafc;padding:10px;border-radius:6px;font-family:var(--font-mono);font-size:12px;margin-bottom:14px;">
                S001(P15→P16→P17) → S002(P15→P16→P17)...
              </div>
              <div style="display:flex;gap:8px;">
                <button class="btn ${sess.captureMode === 'continuous' && sess.orderDirection === 'asc' ? 'btn-primary' : ''}" style="flex:1;"
                  onclick="AppActions.applyRoundMode('continuous', 1, 'asc')">启用正序整本连拍</button>
                <button class="btn ${sess.captureMode === 'continuous' && sess.orderDirection === 'desc' ? 'btn-primary' : ''}"
                  onclick="AppActions.applyRoundMode('continuous', 1, 'desc')">反序</button>
              </div>
            </div>
          </div>

          <!-- 模式 B：单双页第一轮 -->
          <div class="card" style="border:${sess.captureMode === 'odd_even' && sess.oddEvenRound === 1 ? '2px solid var(--brand-primary)' : '1px solid var(--border-light)'};">
            <div class="card-header">
              <span>方案 B-1：单双页分轮 · 第 1 轮 (正面页)</span>
              ${sess.captureMode === 'odd_even' && sess.oddEvenRound === 1 ? '<span class="badge badge-info">当前生效中</span>' : ''}
            </div>
            <div class="card-body">
              <p style="color:var(--text-secondary);font-size:12.5px;line-height:1.6;margin-bottom:12px;">
                适用双面散页/活页作业：全班作业正面朝上叠放，仅拍摄正面页 <strong>P15、P17</strong>，抽走一张拍下一张，无需中途给纸张翻面。
              </p>
              <div style="background:#eff6ff;padding:10px;border-radius:6px;font-family:var(--font-mono);font-size:12px;margin-bottom:14px;color:#1e40af;">
                轮次锁定页码：[P15, P17] · 推荐正序 S001 → S200
              </div>
              <button class="btn ${sess.captureMode === 'odd_even' && sess.oddEvenRound === 1 ? 'btn-primary' : ''}" style="width:100%;"
                onclick="AppActions.applyRoundMode('odd_even', 1, 'asc', 1)">
                切换至第 1 轮：正序拍正面页 (P15, P17)
              </button>
            </div>
          </div>

          <!-- 模式 B：单双页第二轮（成摞翻面后自然反序） -->
          <div class="card" style="border:${sess.captureMode === 'odd_even' && sess.oddEvenRound === 2 ? '2px solid var(--brand-primary)' : '1px solid var(--border-light)'};">
            <div class="card-header">
              <span>方案 B-2：单双页分轮 · 第 2 轮 (反面反序)</span>
              ${sess.captureMode === 'odd_even' && sess.oddEvenRound === 2 ? '<span class="badge badge-warning">当前生效中</span>' : ''}
            </div>
            <div class="card-body">
              <p style="color:var(--text-secondary);font-size:12.5px;line-height:1.6;margin-bottom:12px;">
                第 1 轮拍完后，200 张纸最顶上一张变为 S200！将整摞作业直接翻面，开启<strong>反序递减 (S200 → S001)</strong> 连拍背面 <strong>P16</strong>，免重新理序！
              </p>
              <div style="background:#fffbeb;padding:10px;border-radius:6px;font-family:var(--font-mono);font-size:12px;margin-bottom:14px;color:#b45309;">
                轮次锁定页码：[P16] · 自动反序 S200 → S199 → ... → S001
              </div>
              <button class="btn ${sess.captureMode === 'odd_even' && sess.oddEvenRound === 2 ? 'btn-primary' : 'btn-warning'}" style="width:100%;"
                onclick="AppActions.applyRoundMode('odd_even', 2, 'desc', 142)">
                切换至第 2 轮：反序拍背面页 (P16 · 从已叠顶 S142 倒拍)
              </button>
            </div>
          </div>
        </div>

        <!-- 轮次切换防错保护说明与精细游标控制 -->
        <div class="card">
          <div class="card-header">
            <span>游标精准定位与防错位校验策略</span>
          </div>
          <div class="card-body" style="display:flex;align-items:center;justify-content:space-between;gap:20px;">
            <div style="display:flex;align-items:center;gap:12px;">
              <label style="font-weight:600;">起始学生编号：</label>
              <input type="number" id="roundStartIdx" class="form-control" style="width:110px;" min="1" max="200" value="${sess.currentStudentIndex}" />
              <label style="font-weight:600;">推进方向：</label>
              <select id="roundDirSelect" class="form-select" onchange="AppActions.setOrderDirection(this.value)">
                <option value="asc" ${sess.orderDirection === 'asc' ? 'selected' : ''}>正序递增 (S001 → S200)</option>
                <option value="desc" ${sess.orderDirection === 'desc' ? 'selected' : ''}>反序递减 (S200 → S001)</option>
              </select>
              <button class="btn btn-sm btn-primary" onclick="AppActions.applyCustomRoundCursor()">应用起始游标</button>
            </div>
            <div style="font-size:12px;color:var(--text-muted);">
              提示：OpenCV 后台线程会自动识别每页四角 ArUco 页码标记，若单双页轮次中混入反面页会自动在“异常管理”中标红提醒，不阻断当前连续按 F8 拍摄。
            </div>
          </div>
        </div>
      </div>
    `;
  }

  window.CM1000Views = window.CM1000Views || {};
  window.CM1000Views.renderCaptureView = renderCaptureView;
  window.CM1000Views.renderRoundsView = renderRoundsView;
})(window);
