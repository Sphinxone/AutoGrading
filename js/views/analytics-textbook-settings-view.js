/**
 * 视图模块 ⑥ 成绩及学情分析 & ⑦ 教材管理 & ⑧ 系统设置
 * 严格遵循匿名编号约束（不出现任何真实姓名）与脱敏 API 配置约束
 */

(function (window) {
  'use strict';

  // ==================== ⑥ 成绩及学情分析 ====================
  function renderAnalyticsView() {
    const { store } = window.CM1000;
    const gradedStudents = store.students.filter(s => s.totalScore !== null);
    const count = gradedStudents.length;

    const scores = gradedStudents.map(s => s.totalScore);
    const avg = count ? (scores.reduce((a, b) => a + b, 0) / count).toFixed(1) : '0.0';
    const maxScore = count ? Math.max(...scores) : 0;
    const passCount = scores.filter(sc => sc >= 60).length;
    const excCount = scores.filter(sc => sc >= 85).length;

    // 分数段统计
    const buckets = [
      { label: '90-100分 (卓越)', min: 90, max: 100, color: '#10b981' },
      { label: '80-89分 (优秀)',  min: 80, max: 89,  color: '#3b82f6' },
      { label: '70-79分 (良好)',  min: 70, max: 79,  color: '#0ea5e9' },
      { label: '60-69分 (及格)',  min: 60, max: 69,  color: '#f59e0b' },
      { label: '< 60分 (待巩固)', min: 0,  max: 59,  color: '#ef4444' }
    ].map(b => {
      const c = scores.filter(sc => sc >= b.min && sc <= b.max).length;
      return { ...b, count: c, pct: count ? Math.round(c / count * 100) : 0 };
    });

    const questions = store.activeTextbook.questions || [];

    return `
      <div class="page-header">
        <div class="page-title-group">
          <h1>成绩统计及班级学情分析（匿名编号模式）</h1>
          <div class="page-subtitle">
            基于已完成 AI 批改的 ${count} 名学生样本实时汇总 · 支持导出匿名成绩单 CSV 与课堂讲评高频错题报告
          </div>
        </div>
        <div class="header-actions">
          <button class="btn" onclick="AppActions.exportAnonymousCsv()">⬇ 导出匿名编号成绩表 (.CSV)</button>
          <button class="btn btn-primary" onclick="AppActions.generateLectureBrief()">📊 生成晚自习讲评重点简报</button>
        </div>
      </div>

      <div class="page-body">
        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label"><span>已出分样本平均分</span><span class="badge badge-info">满分 100</span></div>
            <div class="kpi-value">${avg}</div>
            <div class="kpi-sub">样本量：${count} / 200 名匿名学生</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label"><span>最高分 / 优秀率 (≥85)</span><span class="badge badge-success">前段表现</span></div>
            <div class="kpi-value">${maxScore} <span style="font-size:14px;color:var(--success-text);">(${count ? Math.round(excCount / count * 100) : 0}%)</span></div>
            <div class="kpi-sub">共 ${excCount} 人达到优秀线</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label"><span>全班及格率 (≥60)</span><span class="badge badge-neutral">达标统计</span></div>
            <div class="kpi-value">${count ? Math.round(passCount / count * 100) : 0}%</div>
            <div class="kpi-sub">待重点辅导 (<60分)：${count - passCount} 人</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label"><span>最低得分率预警题</span><span class="badge badge-danger">重点讲评</span></div>
            <div class="kpi-value" style="color:var(--danger-text);">Q7 (54.1%)</div>
            <div class="kpi-sub">双星系统总动能公式漏乘 1/2 高发</div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1.3fr;gap:14px;margin-bottom:14px;">
          <!-- 分数段分布可视化 -->
          <div class="card">
            <div class="card-header"><span>总分分布直方结构</span></div>
            <div class="card-body">
              ${buckets.map(b => `
                <div style="margin-bottom:12px;">
                  <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px;">
                    <span style="font-weight:600;">${b.label}</span>
                    <span style="font-family:var(--font-mono);">${b.count} 人 (${b.pct}%)</span>
                  </div>
                  <div style="height:12px;background:#f1f5f9;border-radius:6px;overflow:hidden;">
                    <div style="height:100%;width:${Math.max(3, b.pct * 1.8)}%;max-width:100%;background:${b.color};border-radius:6px;"></div>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- 各小题得分率与共性错因诊断 -->
          <div class="card">
            <div class="card-header"><span>逐题得分率与 DeepSeek 归纳共性错因</span></div>
            <div class="card-body" style="padding:0;">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>题号 / 页码</th>
                    <th>题型与考查知识点</th>
                    <th>均分 / 满分</th>
                    <th>得分率</th>
                  </tr>
                </thead>
                <tbody>
                  ${questions.map(q => {
                    const rate = Math.round((q.avgScore / q.fullScore) * 100);
                    return `
                      <tr>
                        <td style="font-family:var(--font-mono);font-weight:700;">${q.qid} (P${q.page})</td>
                        <td><span class="badge badge-neutral" style="margin-right:4px;">${q.type}</span>${q.title.replace(/^\d+\.\s*/, '')}</td>
                        <td style="font-family:var(--font-mono);">${q.avgScore} / ${q.fullScore}</td>
                        <td>
                          <span class="badge ${rate >= 80 ? 'badge-success' : (rate >= 65 ? 'badge-info' : 'badge-danger')}">${rate}%</span>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <!-- 匿名学生成绩明细表（前 25 条实时预览） -->
        <div class="card">
          <div class="card-header">
            <span>匿名编号成绩明细列表（全程仅使用 S001~S200 匿名编码，零个人隐私信息）</span>
            <span style="font-size:12px;color:var(--text-muted);font-weight:400;">展示已出分前 20 条记录</span>
          </div>
          <div class="card-body" style="padding:0;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>匿名学生编号</th>
                  <th>关联采集页</th>
                  <th>客观题得分 (20)</th>
                  <th>主观解答题得分 (80)</th>
                  <th>总分 (100)</th>
                  <th>复核状态</th>
                </tr>
              </thead>
              <tbody>
                ${gradedStudents.slice(0, 20).map(stu => `
                  <tr>
                    <td><strong style="font-family:var(--font-mono);">${stu.code}</strong></td>
                    <td style="font-family:var(--font-mono);font-size:12px;color:var(--text-secondary);">P15, P16, P17 已齐</td>
                    <td style="font-family:var(--font-mono);">${stu.objectiveScore}</td>
                    <td style="font-family:var(--font-mono);">${stu.subjectiveScore}</td>
                    <td><strong style="font-family:var(--font-mono);color:var(--brand-primary);font-size:14px;">${stu.totalScore}</strong></td>
                    <td>
                      ${stu.reviewed
                        ? '<span class="badge badge-success">人工已复核</span>'
                        : (stu.needsReview ? '<span class="badge badge-warning">含待复核小题</span>' : '<span class="badge badge-neutral">高置信免审</span>')}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== ⑦ 教材管理 ====================
  function renderTextbooksView() {
    const { store } = window.CM1000;
    const activeTb = store.activeTextbook;

    return `
      <div class="page-header">
        <div class="page-title-group">
          <h1>校本教材与题目定位模板管理</h1>
          <div class="page-subtitle">
            预先配置教材各页固定题框坐标与采分标准，教师日常高拍录入时系统通过四角 ArUco 码自动对齐切题，彻底免除逐人手动框选
          </div>
        </div>
        <div class="header-actions">
          <button class="btn btn-primary" onclick="AppActions.mockImportTextbookTemplate()">＋ 导入校本教材 PDF/答案模板</button>
        </div>
      </div>

      <div class="page-body">
        <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:14px;margin-bottom:16px;">
          ${store.textbooks.map(tb => {
            const isAct = tb.id === activeTb.id;
            return `
              <div class="card" style="border:${isAct ? '2px solid var(--brand-primary)' : '1px solid var(--border-light)'};">
                <div class="card-header">
                  <span>${tb.subject} · ${tb.grade}</span>
                  ${isAct ? '<span class="badge badge-info">当前录入批次绑定</span>' : '<span class="badge badge-neutral">模板就绪</span>'}
                </div>
                <div class="card-body">
                  <div style="font-weight:700;font-size:14.5px;margin-bottom:6px;">${tb.name}</div>
                  <div style="font-size:12.5px;color:var(--text-secondary);margin-bottom:10px;">${tb.chapter}</div>
                  <div style="font-size:12px;color:var(--text-muted);line-height:1.7;margin-bottom:12px;font-family:var(--font-mono);">
                    <div>绑定页码：${tb.pages.map(p => 'P' + p).join(' / ')} （共 ${tb.pages.length} 页/人）</div>
                    <div>预设题框：${tb.questionCount} 道题 · 总分 ${tb.totalScore} 分</div>
                    <div>定位协议：${tb.anchorVersion}</div>
                  </div>
                  <button class="btn btn-sm ${isAct ? 'btn-primary' : ''}" style="width:100%;"
                    onclick="AppActions.activateTextbook('${tb.id}')">
                    ${isAct ? '✓ 当前正在使用该教材' : '设为当前批改教材'}
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <!-- 当前激活教材的预设题框与采分规则一览 -->
        <div class="card">
          <div class="card-header">
            <span>当前教材预设切题坐标框与标准评分细则 (${activeTb.name})</span>
            <span class="badge badge-success">自动透视变换映射已启用</span>
          </div>
          <div class="card-body" style="padding:0;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>题号 ID</th>
                  <th>所在页码</th>
                  <th>题型</th>
                  <th>题目摘要</th>
                  <th>满分值</th>
                  <th>预设切图 ROI 归一化坐标</th>
                </tr>
              </thead>
              <tbody>
                ${(activeTb.questions || []).map((q, idx) => `
                  <tr>
                    <td style="font-family:var(--font-mono);font-weight:700;">${q.qid}</td>
                    <td><span class="badge badge-info" style="font-family:var(--font-mono);">P${q.page}</span></td>
                    <td>${q.type}</td>
                    <td>${q.title}</td>
                    <td style="font-family:var(--font-mono);font-weight:700;">${q.fullScore} 分</td>
                    <td style="font-family:var(--font-mono);font-size:11.5px;color:var(--text-muted);">
                      [x:0.12, y:${(0.18 + (idx % 3) * 0.24).toFixed(2)}, w:0.76, h:0.21]
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== ⑧ 系统设置 ====================
  function renderSettingsView() {
    const { store } = window.CM1000;
    const s = store.settings;

    return `
      <div class="page-header">
        <div class="page-title-group">
          <h1>系统设置与外部 SDK / 接口解耦配置</h1>
          <div class="page-subtitle">
            前端界面与底层 CM1000 摄像头 C++ SDK、本地 OpenCV 进程及 DeepSeek 批改网关完全解耦；安全沙箱模式已屏蔽所有真实密钥
          </div>
        </div>
        <div class="header-actions">
          <button class="btn" onclick="AppActions.testDecoupledInterfaces()">⚡ 一键联调测试本地 SDK 与网关连通性</button>
          <button class="btn btn-primary" onclick="AppActions.saveSystemSettings()">💾 保存系统配置</button>
        </div>
      </div>

      <div class="page-body">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;">
          <!-- 硬件与快捷键设置 -->
          <div class="card">
            <div class="card-header"><span>📷 CM1000 高拍仪硬件 SDK 与快捷键配置</span></div>
            <div class="card-body">
              <div class="switch-row">
                <div>
                  <div style="font-weight:600;">已绑定高拍仪设备通道 (只读 SDK 句柄)</div>
                  <div style="font-size:12px;color:var(--text-muted);">预留接口：<code>CameraSDKAdapter.connectDevice()</code></div>
                </div>
                <span class="badge badge-success" style="font-family:var(--font-mono);">${s.cameraDevice}</span>
              </div>
              <div class="switch-row">
                <div>
                  <div style="font-weight:600;">全局拍照快门键 / USB 脚踏板映射</div>
                  <div style="font-size:12px;color:var(--text-muted);">站立翻书时支持无线键盘或脚踏开关一键触发</div>
                </div>
                <span class="kbd-tag" style="font-size:13px;padding:3px 10px;">${s.captureShortcut}</span>
              </div>
              <div class="switch-row">
                <div>
                  <div style="font-weight:600;">OpenCV 后台自动纠偏与黑边裁切</div>
                  <div style="font-size:12px;color:var(--text-muted);">异步守护进程处理，绝不阻塞前台摄像头帧率</div>
                </div>
                <input type="checkbox" ${s.opencvAutoDeskew ? 'checked' : ''} onchange="CM1000.store.settings.opencvAutoDeskew = this.checked" />
              </div>
              <div class="switch-row" style="border-bottom:none;">
                <div>
                  <div style="font-weight:600;">运动模糊告警阈值 (Laplacian 方差评分)</div>
                  <div style="font-size:12px;color:var(--text-muted);">低于该阈值自动进入“异常管理”提醒重拍</div>
                </div>
                <input type="number" class="form-control" style="width:84px;font-family:var(--font-mono);" value="${s.opencvBlurThreshold}"
                  onchange="CM1000.store.settings.opencvBlurThreshold = Number(this.value)" />
              </div>
            </div>
          </div>

          <!-- DeepSeek 与数据隐私安全配置 -->
          <div class="card">
            <div class="card-header"><span>🤖 DeepSeek 异步批改接口与匿名隐私安全</span></div>
            <div class="card-body">
              <div class="switch-row">
                <div>
                  <div style="font-weight:600;">API 网关端点 (预留后端代理地址)</div>
                  <div style="font-size:12px;color:var(--text-muted);">预留接口：<code>DeepSeekGradingService.enqueue()</code></div>
                </div>
                <input type="text" class="form-control" style="width:230px;font-family:var(--font-mono);font-size:12px;" value="${s.apiEndpoint}" readonly />
              </div>
              <div class="switch-row">
                <div>
                  <div style="font-weight:600;">API 凭证脱敏占位（本地后端安全注入）</div>
                  <div style="font-size:12px;color:var(--text-muted);">前端不存储任何明文密钥，当前为离线模拟演示模式</div>
                </div>
                <span class="badge badge-neutral" style="font-family:var(--font-mono);">sk-mock-•••••••• (安全托管)</span>
              </div>
              <div class="switch-row">
                <div>
                  <div style="font-weight:600;">人工复核自动拦截置信度阈值 (%)</div>
                  <div style="font-size:12px;color:var(--text-muted);">AI 判分置信度低于该值时自动推入“人工复核中心”</div>
                </div>
                <input type="number" class="form-control" style="width:84px;font-family:var(--font-mono);" min="50" max="99"
                  value="${s.confidenceReviewThreshold}"
                  onchange="CM1000.store.settings.confidenceReviewThreshold = Number(this.value)" />
              </div>
              <div class="switch-row" style="border-bottom:none;">
                <div>
                  <div style="font-weight:600;">强制匿名学生编号隐私保护锁</div>
                  <div style="font-size:12px;color:var(--text-muted);">不进行学生姓名 OCR 识别，全链路采用 S001~S200 匿名编码</div>
                </div>
                <span class="badge badge-success">已强制锁定开启</span>
              </div>
            </div>
          </div>

          <!-- 本地存储与解耦接口协议契约说明 -->
          <div class="card" style="grid-column: 1 / -1;">
            <div class="card-header"><span>🔌 前后端解耦 IPC / REST 预留接口契约清单</span></div>
            <div class="card-body" style="padding:0;">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>预留接口模块</th>
                    <th>方法签名 / 通道名称</th>
                    <th>职责说明</th>
                    <th>当前原型状态</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>本地高拍仪 SDK</strong></td>
                    <td style="font-family:var(--font-mono);font-size:12px;">ipc://cm1000-sdk/capture-raw-frame</td>
                    <td>只读调用现有 CM1000 驱动获取 800W 像素原始帧，不改动既有 SDK</td>
                    <td><span class="badge badge-success">Mock + WebRTC 双模就绪</span></td>
                  </tr>
                  <tr>
                    <td><strong>OpenCV 图像处理</strong></td>
                    <td style="font-family:var(--font-mono);font-size:12px;">worker://opencv-pipeline/deskew-and-slice</td>
                    <td>四角 ArUco 码校验页码、清晰度检测、按校本模板切出各题图像块</td>
                    <td><span class="badge badge-success">异步非阻塞模拟中</span></td>
                  </tr>
                  <tr>
                    <td><strong>AI 批改任务队列</strong></td>
                    <td style="font-family:var(--font-mono);font-size:12px;">POST /api/v1/grading/async-batch</td>
                    <td>并发调度 DeepSeek 批改任务、统计 Prompt Cache 与 Token 账单</td>
                    <td><span class="badge badge-success">模拟流式推演中</span></td>
                  </tr>
                  <tr>
                    <td><strong>本地数据持久化</strong></td>
                    <td style="font-family:var(--font-mono);font-size:12px;">sqlite://D:/CM1000_Workspace/batch_2026.db</td>
                    <td>保存匿名编号拍摄关联映射、错位平移事务日志及复核成绩归档</td>
                    <td><span class="badge badge-info">内存状态机托管</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  window.CM1000Views = window.CM1000Views || {};
  window.CM1000Views.renderAnalyticsView = renderAnalyticsView;
  window.CM1000Views.renderTextbooksView = renderTextbooksView;
  window.CM1000Views.renderSettingsView = renderSettingsView;
})(window);
