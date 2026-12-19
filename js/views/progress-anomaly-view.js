/**
 * 视图模块 ③ 录入进度与异常管理
 * 核心能力：
 * 1. 200 名学生 × 3 页 (600张) 全景状态矩阵热力网格，支持按“全部 / 仅异常 / 漏拍缺页 / 已完成 / 未录入”筛选
 * 2. 错页 (如 P16 误扫入 P20)、运动模糊、漏拍缺页一键【定点重拍/补拍】或【页码互换纠偏】
 * 3. 批量学生编号顺延错位纠正器（典型场景：中间某生没交作业但教师未跳过，导致 S118~S125 整体错位 1 号，支持区间一键平移 +1 / -1）
 */

(function (window) {
  'use strict';

  const progressFilterState = {
    filter: 'all', // all | anomaly | missing | captured | uncaptured
    searchCode: ''
  };

  function getAnomalousEntries(store) {
    const list = [];
    const pages = store.activeTextbook.pages;
    const curIdx = store.captureSession.currentStudentIndex;

    for (let stu of store.students) {
      for (let p of pages) {
        const rec = stu.pages[p];
        if (!rec) continue;
        if (rec.anomalyType && rec.anomalyType !== 'normal') {
          list.push({ studentCode: stu.code, studentIndex: stu.index, pageNo: p, rec });
        } else if (stu.index < curIdx && !rec.captured) {
          list.push({
            studentCode: stu.code,
            studentIndex: stu.index,
            pageNo: p,
            rec: { ...rec, anomalyType: 'missing', anomalyLabel: '漏拍缺页 (已越过该编号)' }
          });
        }
      }
    }
    return list;
  }

  function renderProgressView() {
    const { store } = window.CM1000;
    const stats = store.getGlobalStats();
    const pages = store.activeTextbook.pages;
    const anomalies = getAnomalousEntries(store);
    const curIdx = store.captureSession.currentStudentIndex;

    const filteredStudents = store.students.filter(stu => {
      if (progressFilterState.searchCode && !stu.code.toLowerCase().includes(progressFilterState.searchCode.toLowerCase())) {
        return false;
      }
      const pList = pages.map(p => stu.pages[p]);
      const hasAnom = pList.some(r => r.anomalyType && r.anomalyType !== 'normal');
      const hasMiss = stu.index < curIdx && pList.some(r => !r.captured);
      const allCap = pList.every(r => r.captured);

      if (progressFilterState.filter === 'anomaly') return hasAnom || hasMiss;
      if (progressFilterState.filter === 'missing') return hasMiss || pList.some(r => r.anomalyType === 'missing');
      if (progressFilterState.filter === 'captured') return allCap && !hasAnom;
      if (progressFilterState.filter === 'uncaptured') return stu.index >= curIdx && !allCap;
      return true;
    });

    return `
      <div class="page-header">
        <div class="page-title-group">
          <h1>录入进度全景矩阵 & 异常纠偏中心</h1>
          <div class="page-subtitle">
            无需逐人预检！后台 OpenCV 自动筛出模糊、错页、漏拍及编号顺延错位，教师仅需集中处理少量异常卡片
          </div>
        </div>
        <div class="header-actions">
          <button class="btn btn-warning" onclick="AppActions.openOffsetCorrectionModal()">
            ⇄ 学生编号批量错位平移纠正
          </button>
          <button class="btn btn-primary" onclick="AppActions.switchRoute('capture')">
            返回高拍仪继续录入
          </button>
        </div>
      </div>

      <div class="page-body">
        <!-- 顶部 4 项关键指标 -->
        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label"><span>纸质作业总采集进度</span><span class="badge badge-info">目标 600 张</span></div>
            <div class="kpi-value">${stats.capturedCount} <span style="font-size:14px;color:var(--text-muted);font-weight:500;">/ ${stats.totalExpected}</span></div>
            <div class="kpi-sub">当前游标位于 S${String(curIdx).padStart(3, '0')} · 完成率 ${Math.round(stats.capturedCount / stats.totalExpected * 100)}%</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label"><span>待处理图像异常 (错页/模糊/倾角)</span><span class="badge badge-warning">OpenCV 检出</span></div>
            <div class="kpi-value" style="color:var(--warning-text);">${stats.anomalyCount}</div>
            <div class="kpi-sub">仅占已扫总数 ${(stats.anomalyCount / Math.max(1, stats.capturedCount) * 100).toFixed(1)}%，可一键重拍</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label"><span>已扫区间漏拍缺页</span><span class="badge badge-danger">需补拍或记缺交</span></div>
            <div class="kpi-value" style="color:var(--danger-text);">${stats.missingInScannedRange}</div>
            <div class="kpi-sub">发生在 S001 ~ S${String(curIdx - 1).padStart(3, '0')} 区间内</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label"><span>疑似学生编号错位区间</span><span class="badge badge-warning">连续特征预警</span></div>
            <div class="kpi-value">S118 - S119</div>
            <div class="kpi-sub">支持区间编号整体顺延 +1 / -1 批量对齐</div>
          </div>
        </div>

        <!-- 异常待办快捷处置表 -->
        <div class="card" style="margin-bottom:16px;">
          <div class="card-header">
            <span>异常与漏拍集中处置清单（共 ${anomalies.length} 项待确认）</span>
            <span style="font-size:12px;color:var(--text-muted);font-weight:400;">点击“定点重拍”将直接唤起摄像头并在拍完 1 张后自动回到原进度</span>
          </div>
          <div class="card-body" style="padding:0;">
            ${anomalies.length === 0 ? `
              <div style="padding:24px;text-align:center;color:var(--success-text);font-weight:600;">
                ✓ 所有已录入图片均通过 OpenCV 页码特征与清晰度校验，无任何异常项！
              </div>
            ` : `
              <table class="data-table">
                <thead>
                  <tr>
                    <th>匿名学生编号</th>
                    <th>异常页码</th>
                    <th>异常诊断类型</th>
                    <th>拍摄时间 / 清晰度</th>
                    <th style="text-align:right;">快捷纠偏操作</th>
                  </tr>
                </thead>
                <tbody>
                  ${anomalies.map(item => `
                    <tr>
                      <td><strong style="font-family:var(--font-mono);font-size:13.5px;">${item.studentCode}</strong></td>
                      <td><span class="badge badge-neutral" style="font-family:var(--font-mono);">P${item.pageNo}</span></td>
                      <td>
                        <span class="badge ${item.rec.anomalyType === 'missing' ? 'badge-danger' : 'badge-warning'}">
                          ${item.rec.anomalyLabel}
                        </span>
                      </td>
                      <td style="font-family:var(--font-mono);font-size:12px;color:var(--text-secondary);">
                        ${item.rec.captureTime || '未采集'} ${item.rec.clarity ? '· 清晰度 ' + item.rec.clarity + '%' : ''}
                      </td>
                      <td style="text-align:right;display:flex;justify-content:flex-end;gap:6px;">
                        <button class="btn btn-sm btn-primary" onclick="AppActions.startTargetedRetake('${item.studentCode}', ${item.pageNo})">
                          📷 定点重拍/补拍
                        </button>
                        ${item.rec.anomalyType === 'wrong_page' ? `
                          <button class="btn btn-sm" onclick="AppActions.reassignWrongPage('${item.studentCode}', ${item.pageNo})">
                            改绑页码归位
                          </button>
                        ` : ''}
                        ${item.rec.anomalyType === 'offset' ? `
                          <button class="btn btn-sm btn-warning" onclick="AppActions.openOffsetCorrectionModal(${item.studentIndex})">
                            批量平移编号
                          </button>
                        ` : ''}
                        <button class="btn btn-sm" onclick="AppActions.forceAcceptAnomaly('${item.studentCode}', ${item.pageNo})">
                          忽略告警放行
                        </button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            `}
          </div>
        </div>

        <!-- 200 名学生 × 3 页 全景热力网格 -->
        <div class="card">
          <div class="card-header">
            <div style="display:flex;align-items:center;gap:12px;">
              <span>全班 200 名学生录入状态矩阵 (S001 - S200)</span>
              <div style="display:flex;gap:4px;">
                ${[
                  { k: 'all', label: '全部 (200)' },
                  { k: 'anomaly', label: '异常/缺页' },
                  { k: 'captured', label: '已齐备' },
                  { k: 'uncaptured', label: '待录入' }
                ].map(tab => `
                  <button class="btn btn-sm ${progressFilterState.filter === tab.k ? 'btn-primary' : ''}"
                    onclick="AppActions.setProgressFilter('${tab.k}')">${tab.label}</button>
                `).join('')}
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:10px;">
              <input type="text" class="form-control" style="width:160px;padding:4px 8px;font-size:12px;"
                placeholder="搜索编号 如 S038..." value="${progressFilterState.searchCode}"
                oninput="AppActions.searchProgressStudent(this.value)" />
              <span style="font-size:11.5px;color:var(--text-muted);">
                图例：<span class="badge badge-success">P15 已完成</span>
                <span class="badge badge-info">批改中</span>
                <span class="badge badge-warning">异常</span>
                <span class="badge badge-danger">缺页</span>
              </span>
            </div>
          </div>
          <div class="card-body">
            <div class="student-matrix-grid">
              ${filteredStudents.map(stu => {
                const pList = pages.map(p => stu.pages[p]);
                const hasAnom = pList.some(r => r.anomalyType && r.anomalyType !== 'normal' && r.anomalyType !== 'missing');
                const hasMiss = pList.some(r => r.anomalyType === 'missing') || (stu.index < curIdx && pList.some(r => !r.captured));
                const isCursor = stu.index === curIdx;

                let cellCls = 'stu-cell';
                if (isCursor) cellCls += ' current-cursor';
                else if (hasMiss) cellCls += ' has-missing';
                else if (hasAnom) cellCls += ' has-anomaly';

                return `
                  <div class="${cellCls}" onclick="AppActions.inspectStudentDetail(${stu.index})" title="点击查看或定位 ${stu.code}">
                    <div class="stu-cell-top">
                      <span>${stu.code}</span>
                      <span style="font-size:11px;font-weight:500;color:var(--text-muted);">
                        ${stu.totalScore !== null ? stu.totalScore + '分' : (isCursor ? '录入中' : '')}
                      </span>
                    </div>
                    <div class="stu-page-dots">
                      ${pages.map(p => {
                        const r = stu.pages[p];
                        let pCls = 'p-pill';
                        if (r.anomalyType === 'missing' || (stu.index < curIdx && !r.captured)) pCls += ' miss';
                        else if (r.anomalyType && r.anomalyType !== 'normal') pCls += ' warn';
                        else if (r.captured && r.aiStatus === 'done') pCls += ' ok';
                        else if (r.captured) pCls += ' proc';
                        return `<span class="${pCls}">${p}</span>`;
                      }).join('')}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  window.CM1000Views = window.CM1000Views || {};
  window.CM1000Views.renderProgressView = renderProgressView;
  window.CM1000Views.progressFilterState = progressFilterState;
})(window);
