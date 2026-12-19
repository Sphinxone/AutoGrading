/**
 * 视图模块 ④ AI批改任务中心 & ⑤ 人工复核中心
 * 核心设计：
 * - AI批改任务中心：展示 OpenCV 定位切题 → DeepSeek 并发推理流水线、Prompt Cache 命中率、Token 实时消耗与人民币预估成本、失败任务一键重试
 * - 人工复核中心：采用“左待办队列 + 中间高清作业原图(支持缩放/AI框显隐) + 右侧标准答案&DeepSeek分步评分依据对照”三栏高效布局，支持键盘数字键极速赋分
 */

(function (window) {
  'use strict';

  const reviewViewState = {
    selectedReviewId: 'REV-101',
    zoomLevel: 1.0,
    showAiBoxes: true,
    filterStatus: 'all' // all | pending | done
  };

  // ==================== ④ AI批改任务中心 ====================
  function renderTasksView() {
    const { store } = window.CM1000;
    const stats = store.getGlobalStats();
    const tm = store.tokenMetrics;
    const job = store.aiJobState;

    const totalTok = tm.promptTokens + tm.completionTokens;
    const cacheHitPct = Math.round((tm.cachedTokens / Math.max(1, tm.promptTokens)) * 100);
    const estCost = tm.calculateCostRMB();

    return `
      <div class="page-header">
        <div class="page-title-group">
          <h1>
            <span>AI 批改任务中心 & DeepSeek Token 监控</span>
            <span class="badge ${job.paused ? 'badge-warning' : 'badge-success'}">
              ${job.paused ? '⏸ 队列已暂停' : '● 异步批改引擎运行中'}
            </span>
          </h1>
          <div class="page-subtitle">
            架构解耦：本地 OpenCV 完成四角定位与题目切片 → 异步并发请求 DeepSeek 接口返回结构化 JSON 采分点与置信度
          </div>
        </div>
        <div class="header-actions">
          <button class="btn ${job.paused ? 'btn-success' : 'btn-warning'}" onclick="AppActions.toggleAiPipelinePause()">
            ${job.paused ? '▶ 恢复后台批改队列' : '⏸ 暂停后台 AI 请求'}
          </button>
          <button class="btn" onclick="AppActions.retryAllFailedTasks()">
            ↻ 重试全部异常挂起任务 (${job.failedTasks.length})
          </button>
        </div>
      </div>

      <div class="page-body">
        <!-- Token 与吞吐量 4 卡片 -->
        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label"><span>AI 已完成批改页数</span><span class="badge badge-success">并发数 ${job.concurrency}</span></div>
            <div class="kpi-value">${stats.aiDoneCount} <span style="font-size:14px;color:var(--text-muted);font-weight:500;">/ ${stats.capturedCount} 已录</span></div>
            <div class="kpi-sub">平均单页耗时 ${job.avgLatencySec}s · 待批队列 ${Math.max(0, stats.capturedCount - stats.aiDoneCount)} 张</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label"><span>累计消耗总 Tokens</span><span class="badge badge-info">模拟计量</span></div>
            <div class="kpi-value">${(totalTok / 1000).toFixed(1)}k</div>
            <div class="kpi-sub">输入 ${(tm.promptTokens / 1000).toFixed(1)}k · 输出 ${(tm.completionTokens / 1000).toFixed(1)}k</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label"><span>校本标答上下文缓存命中率</span><span class="badge badge-success">Context Cache</span></div>
            <div class="kpi-value" style="color:var(--success-text);">${cacheHitPct}%</div>
            <div class="kpi-sub">同页题干与评分细则自动复用前缀缓存，节省约 54% 成本</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label"><span>本批次预估 API 费用</span><span class="badge badge-neutral">预算上限 ¥${tm.budgetLimitRMB}</span></div>
            <div class="kpi-value">¥${estCost}</div>
            <div class="kpi-sub">折合每名学生批改成本约 ¥${( parseFloat(estCost) / Math.max(1, Math.round(stats.aiDoneCount / 3)) ).toFixed(3)}</div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1.35fr 1fr;gap:14px;">
          <!-- 左侧：实时异步流水线工作线程 -->
          <div class="card">
            <div class="card-header">
              <span>实时异步批改流水线日志 (OpenCV → DeepSeek)</span>
              <div style="display:flex;align-items:center;gap:8px;font-size:12px;font-weight:400;">
                <span>并发线程调节：</span>
                <select class="form-select" style="padding:2px 6px;font-size:12px;" onchange="AppActions.setAiConcurrency(this.value)">
                  ${[2, 4, 6, 8, 12].map(n => `<option value="${n}" ${job.concurrency === n ? 'selected' : ''}>${n} 并发</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="card-body" style="padding:0;">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>帧流水号</th>
                    <th>学生 / 页码</th>
                    <th>当前流水线阶段</th>
                    <th>Token 消耗</th>
                    <th>耗时</th>
                  </tr>
                </thead>
                <tbody>
                  ${store.bgQueue.slice(0, 10).map(item => {
                    let stageBadge = '';
                    if (item.stage === 'opencv_processing') stageBadge = '<span class="badge badge-info">1. OpenCV 透视矫正与切题</span>';
                    else if (item.stage === 'ai_grading') stageBadge = '<span class="badge badge-info">2. DeepSeek 采分点推理中...</span>';
                    else if (item.stage === 'warning') stageBadge = '<span class="badge badge-danger">⚠ 图像校验拦截 (待重拍)</span>';
                    else stageBadge = '<span class="badge badge-success">✓ 已入库并生成评语</span>';

                    return `
                      <tr>
                        <td style="font-family:var(--font-mono);font-size:12px;color:var(--text-muted);">${item.id}</td>
                        <td><strong style="font-family:var(--font-mono);">${item.studentCode} · P${item.pageNo}</strong></td>
                        <td>${stageBadge}</td>
                        <td style="font-family:var(--font-mono);font-size:12px;">${item.tokensUsed ? item.tokensUsed + ' tok' : '—'}</td>
                        <td style="font-family:var(--font-mono);font-size:12px;">${item.latencyMs ? (item.latencyMs / 1000).toFixed(2) + ' s' : '处理中'}</td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>

          <!-- 右侧：Token 构成明细 + 异常挂起任务 -->
          <div style="display:flex;flex-direction:column;gap:14px;">
            <div class="card">
              <div class="card-header"><span>模型路由与 Token 分项账单</span></div>
              <div class="card-body">
                <div style="font-size:12.5px;margin-bottom:10px;">
                  <div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dashed var(--border-light);">
                    <span style="color:var(--text-muted);">主力批改模型</span>
                    <strong style="font-family:var(--font-mono);">${job.modelName}</strong>
                  </div>
                  <div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dashed var(--border-light);">
                    <span style="color:var(--text-muted);">低置信度复算路由</span>
                    <span>${job.visionFallbackModel}</span>
                  </div>
                  <div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dashed var(--border-light);">
                    <span style="color:var(--text-muted);">缓存命中输入 (¥0.5 / 1M)</span>
                    <strong style="font-family:var(--font-mono);color:var(--success-text);">${tm.cachedTokens.toLocaleString()} tok</strong>
                  </div>
                  <div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dashed var(--border-light);">
                    <span style="color:var(--text-muted);">常规增量输入 (¥2.0 / 1M)</span>
                    <strong style="font-family:var(--font-mono);">${(tm.promptTokens - tm.cachedTokens).toLocaleString()} tok</strong>
                  </div>
                  <div style="display:flex;justify-content:space-between;padding:5px 0;">
                    <span style="color:var(--text-muted);">结构化评分 JSON 输出 (¥8.0 / 1M)</span>
                    <strong style="font-family:var(--font-mono);">${tm.completionTokens.toLocaleString()} tok</strong>
                  </div>
                </div>
              </div>
            </div>

            <div class="card">
              <div class="card-header">
                <span>异常挂起与限流重试队列 (${job.failedTasks.length})</span>
              </div>
              <div class="card-body">
                ${job.failedTasks.length === 0 ? `
                  <div style="color:var(--success-text);font-size:12.5px;text-align:center;padding:14px 0;">
                    ✓ 当前无任何失败或挂起的 AI 任务
                  </div>
                ` : job.failedTasks.map(ft => `
                  <div style="padding:9px 10px;border:1px solid #fde68a;background:#fffbeb;border-radius:6px;margin-bottom:8px;font-size:12px;">
                    <div style="display:flex;justify-content:space-between;font-weight:700;margin-bottom:4px;">
                      <span style="font-family:var(--font-mono);">${ft.studentCode} · P${ft.pageNo} (${ft.errorCode})</span>
                      <button class="btn btn-sm" style="padding:1px 8px;font-size:11px;" onclick="AppActions.retrySingleFailedTask('${ft.taskId}')">立即重试</button>
                    </div>
                    <div style="color:#92400e;">${ft.msg}</div>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== ⑤ 人工复核中心（原图与评分依据对照布局） ====================
  function renderReviewView() {
    const { store } = window.CM1000;
    const allItems = store.reviewItems;
    const filtered = allItems.filter(it => {
      if (reviewViewState.filterStatus === 'pending') return it.status === 'pending';
      if (reviewViewState.filterStatus === 'done') return it.status !== 'pending';
      return true;
    });

    let activeItem = allItems.find(it => it.id === reviewViewState.selectedReviewId) || filtered[0] || allItems[0];
    if (activeItem) reviewViewState.selectedReviewId = activeItem.id;

    const pendingCount = allItems.filter(i => i.status === 'pending').length;

    const worksheetImg = activeItem ? window.CM1000.generateWorksheetSVG({
      studentCode: activeItem.studentCode,
      pageNo: activeItem.pageNo,
      anomalyType: 'normal',
      showAnnotations: reviewViewState.showAiBoxes,
      textbookTitle: store.activeTextbook.name
    }) : '';

    return `
      <div class="page-header">
        <div class="page-title-group">
          <h1>
            <span>人工复核中心（原图与 AI 评分依据对照）</span>
            <span class="badge ${pendingCount > 0 ? 'badge-warning' : 'badge-success'}">待复核 ${pendingCount} 题</span>
          </h1>
          <div class="page-subtitle">
            仅自动筛选置信度 &lt; ${store.settings.confidenceReviewThreshold}%、涂改歧义或非标答替代解法的题目进入人工复核，其余高置信度题目直接免审入库
          </div>
        </div>
        <div class="header-actions">
          <div style="display:flex;gap:4px;">
            <button class="btn btn-sm ${reviewViewState.filterStatus === 'all' ? 'btn-primary' : ''}" onclick="AppActions.setReviewFilter('all')">全部 (${allItems.length})</button>
            <button class="btn btn-sm ${reviewViewState.filterStatus === 'pending' ? 'btn-primary' : ''}" onclick="AppActions.setReviewFilter('pending')">待复核 (${pendingCount})</button>
            <button class="btn btn-sm ${reviewViewState.filterStatus === 'done' ? 'btn-primary' : ''}" onclick="AppActions.setReviewFilter('done')">已裁定 (${allItems.length - pendingCount})</button>
          </div>
          <button class="btn btn-sm btn-success" onclick="AppActions.batchApproveAllReviews()">✓ 一键采纳剩余 AI 建议分</button>
        </div>
      </div>

      <div class="page-body no-scroll">
        <div class="review-split-layout">
          <!-- 左栏：待复核切片队列 -->
          <div class="card" style="display:flex;flex-direction:column;min-height:0;">
            <div class="card-header">
              <span>复核队列</span>
              <span style="font-size:11px;color:var(--text-muted);font-weight:400;">↑↓ 切换</span>
            </div>
            <div class="card-body review-queue-list" style="padding:8px;">
              ${filtered.map(item => `
                <div class="review-q-item ${activeItem && activeItem.id === item.id ? 'active' : ''}"
                  onclick="AppActions.selectReviewItem('${item.id}')">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                    <strong style="font-family:var(--font-mono);font-size:13.5px;">${item.studentCode} · P${item.pageNo} (${item.qid})</strong>
                    <span class="badge ${item.status === 'pending' ? 'badge-warning' : 'badge-success'}">
                      ${item.status === 'pending' ? '待审' : item.teacherScore + '分'}
                    </span>
                  </div>
                  <div style="font-size:11.5px;color:var(--text-secondary);line-height:1.4;">${item.triggerReason}</div>
                  <div style="font-size:11px;color:var(--text-muted);margin-top:4px;font-family:var(--font-mono);">
                    AI 建议: ${item.aiScore}/${item.fullScore} 分 · 置信度 ${Math.round(item.confidence * 100)}%
                  </div>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- 中栏：学生纸质作答高清原图 + AI 切题标注框缩放对照 -->
          <div class="review-canvas-box">
            <div class="review-canvas-toolbar">
              <div>
                <strong style="font-family:var(--font-mono);color:#fff;">原图调阅：${activeItem ? activeItem.studentCode + ' · 第 ' + activeItem.pageNo + ' 页' : ''}</strong>
                <span style="color:#94a3b8;margin-left:10px;">${activeItem ? activeItem.questionTitle : ''}</span>
              </div>
              <div style="display:flex;align-items:center;gap:6px;">
                <button class="hud-nav-btn" style="padding:3px 8px;font-size:11.5px;" onclick="AppActions.zoomReviewImage(-0.15)">－ 缩小</button>
                <span style="font-family:var(--font-mono);min-width:44px;text-align:center;">${Math.round(reviewViewState.zoomLevel * 100)}%</span>
                <button class="hud-nav-btn" style="padding:3px 8px;font-size:11.5px;" onclick="AppActions.zoomReviewImage(0.15)">＋ 放大</button>
                <button class="hud-nav-btn" style="padding:3px 8px;font-size:11.5px;" onclick="AppActions.resetReviewZoom()">1:1 复位</button>
                <button class="hud-nav-btn" style="padding:3px 8px;font-size:11.5px;border-color:${reviewViewState.showAiBoxes ? '#10b981' : '#475569'};"
                  onclick="AppActions.toggleReviewAiBoxes()">
                  ${reviewViewState.showAiBoxes ? '☑ 显示 AI 定位框' : '☐ 隐藏 AI 定位框'}
                </button>
              </div>
            </div>
            <div class="review-image-viewport">
              ${activeItem ? `
                <img src="${worksheetImg}" alt="学生作答原图对照"
                  style="max-width:100%;max-height:100%;transform:scale(${reviewViewState.zoomLevel});transform-origin:center center;transition:transform 0.15s;" />
              ` : '<div style="color:#94a3b8;">当前筛选条件下无复核项</div>'}
            </div>
          </div>

          <!-- 右栏：标准答案、DeepSeek 分步评分依据对照与教师裁定台 -->
          <div class="card" style="display:flex;flex-direction:column;min-height:0;">
            <div class="card-header">
              <span>评分依据对照 & 人工赋分裁定</span>
              ${activeItem ? `<span class="badge badge-info">AI 置信度 ${Math.round(activeItem.confidence * 100)}%</span>` : ''}
            </div>
            ${activeItem ? `
              <div class="card-body" style="flex:1;overflow-y:auto;">
                <!-- 触发原因警示 -->
                <div style="background:#fffbeb;border:1px solid #fcd34d;border-radius:6px;padding:8px 10px;margin-bottom:12px;font-size:12px;color:#92400e;">
                  <strong>复核触发原因：</strong>${activeItem.triggerReason}<br/>
                  <span style="color:#78350f;">AI 诊断备注：${activeItem.aiComment}</span>
                </div>

                <!-- 校本标准答案与采分细则 -->
                <div style="margin-bottom:12px;">
                  <div style="font-weight:700;font-size:12.5px;margin-bottom:6px;color:var(--text-primary);">📘 校本参考答案与采分标准</div>
                  <div style="background:#f8fafc;border:1px solid var(--border-light);border-radius:6px;padding:8px 10px;font-size:12px;line-height:1.6;color:var(--text-secondary);">
                    ${activeItem.standardAnswer.map(line => `<div>${line}</div>`).join('')}
                  </div>
                </div>

                <!-- DeepSeek 分步采分依据拆解 -->
                <div style="margin-bottom:12px;">
                  <div style="font-weight:700;font-size:12.5px;margin-bottom:6px;color:var(--text-primary);">🤖 DeepSeek 分步判分依据对照</div>
                  ${activeItem.aiRubricBreakdown.map(step => `
                    <div class="rubric-step-box">
                      <div style="display:flex;justify-content:space-between;font-weight:600;font-size:12.5px;margin-bottom:3px;">
                        <span>${step.step}</span>
                        <span style="font-family:var(--font-mono);color:${step.awarded === step.max ? 'var(--success-text)' : 'var(--warning-text)'};">
                          ${step.awarded} / ${step.max} 分
                        </span>
                      </div>
                      <div style="font-size:12px;color:var(--text-secondary);">${step.comment}</div>
                    </div>
                  `).join('')}
                </div>

                <!-- 识别转写公式对照 -->
                <div style="margin-bottom:8px;">
                  <div style="font-weight:700;font-size:12px;color:var(--text-muted);margin-bottom:4px;">手写公式结构化提取 (LaTeX)：</div>
                  <div style="background:#0f172a;color:#38bdf8;padding:8px 10px;border-radius:6px;font-family:var(--font-mono);font-size:11.5px;overflow-x:auto;">
                    ${activeItem.ocrLatex}
                  </div>
                </div>
              </div>

              <!-- 底部固定裁定操作区 -->
              <div style="padding:12px 16px;border-top:1px solid var(--border-light);background:var(--bg-subtle);">
                <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
                  <div>
                    <span style="font-size:12px;color:var(--text-muted);">AI 建议得分：</span>
                    <strong style="font-size:18px;font-family:var(--font-mono);color:var(--brand-primary);">${activeItem.aiScore}</strong>
                    <span style="font-size:12px;color:var(--text-muted);"> / ${activeItem.fullScore} 分</span>
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;">
                    <label style="font-size:12.5px;font-weight:700;">教师终审赋分：</label>
                    <input type="number" id="teacherScoreInput" class="form-control"
                      style="width:74px;font-family:var(--font-mono);font-size:16px;font-weight:800;text-align:center;"
                      min="0" max="${activeItem.fullScore}" value="${activeItem.teacherScore}" />
                  </div>
                </div>

                <div style="display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap;">
                  <button class="btn btn-sm" onclick="AppActions.quickSetReviewScore(0)">0分</button>
                  <button class="btn btn-sm" onclick="AppActions.quickSetReviewScore(${Math.round(activeItem.fullScore / 2)})">半幅 (${Math.round(activeItem.fullScore / 2)})</button>
                  <button class="btn btn-sm" onclick="AppActions.quickSetReviewScore(${activeItem.aiScore})">AI分 (${activeItem.aiScore})</button>
                  <button class="btn btn-sm" onclick="AppActions.quickSetReviewScore(${Math.min(activeItem.fullScore, activeItem.aiScore + 2)})">+2过程分</button>
                  <button class="btn btn-sm" onclick="AppActions.quickSetReviewScore(${activeItem.fullScore})">满分 (${activeItem.fullScore})</button>
                </div>

                <div style="display:flex;gap:8px;">
                  <button class="btn btn-success" style="flex:1;" onclick="AppActions.confirmReviewScore('${activeItem.id}', true)">
                    ✓ 采纳 AI 评分并下一题
                  </button>
                  <button class="btn btn-primary" style="flex:1;" onclick="AppActions.confirmReviewScore('${activeItem.id}', false)">
                    保存改判分并下一题 →
                  </button>
                </div>
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    `;
  }

  window.CM1000Views = window.CM1000Views || {};
  window.CM1000Views.renderTasksView = renderTasksView;
  window.CM1000Views.renderReviewView = renderReviewView;
  window.CM1000Views.reviewViewState = reviewViewState;
})(window);
