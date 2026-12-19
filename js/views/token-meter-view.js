/**
 * 五、Token 用量分项展示 & 可配置模型价格视图模块 (js/views/token-meter-view.js)
 * 说明：保留原 #totals / #usageSummary / #calls 真实会话计量逻辑不变，
 * 在 #tokenEnhancedPanel 内渲染 6 大阶段分项、平均每名学生消耗、预计剩余消耗及动态单价配置器。
 */
(function (window) {
  'use strict';

  const TokenSvc = window.TokenMeterService;

  const ui = {
    viewMode: 'real',       // 'real' (真实本次会话) | 'mock_batch' (Mock 200人批次演示)
    pricingOpen: false,
    autoSwitchedOnce: false
  };

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtNum(n) {
    return Number(n || 0).toLocaleString('zh-CN');
  }

  function fmtMoney(amount, symbol) {
    const val = Number(amount || 0);
    return symbol + (val >= 1 ? val.toFixed(2) : val.toFixed(4));
  }

  function renderTokenEnhancedPanel() {
    const meterArticle = document.getElementById('meter');
    if (!meterArticle) return;

    let panel = document.getElementById('tokenEnhancedPanel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'tokenEnhancedPanel';
      meterArticle.appendChild(panel);
    }

    const metrics = TokenSvc.getAggregatedMetrics(ui.viewMode);
    const p = metrics.pricing;
    const realHasData = (typeof ledger !== 'undefined' && Array.isArray(ledger) && ledger.length > 0);

    panel.innerHTML = `
      <div class="token-panel-header">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong style="font-size:13.5px;color:#0f172a;">分阶段 Token 精细核算与批次成本预估</strong>
          <div class="seg-switch" role="group" aria-label="Token数据源切换">
            <button type="button" class="${ui.viewMode === 'real' ? 'active' : ''}" data-tkmode="real">
              真实会话统计 (${realHasData ? ledger.length + '次' : '0次'})
            </button>
            <button type="button" class="${ui.viewMode === 'mock_batch' ? 'active' : ''}" data-tkmode="mock_batch">
              200人批次演示账单 (Mock)
            </button>
          </div>
          <span class="src-tag ${metrics.isMockView ? 'mock' : 'real'}">
            ${metrics.isMockView ? 'Mock 演示数据（含前端模拟生成/重判记录）' : '真实服务商返回数据（与上方总计实时同步）'}
          </span>
        </div>

        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <small style="font-size:11.5px;color:#475569;">
            当前计价：<b>${escapeHtml(p.name)}</b>（输入 ${p.currency}${p.inputPricePerM} / 缓存命中 ${p.currency}${p.cachedInputPricePerM} / 输出 ${p.currency}${p.outputPricePerM} 每百万Tok）
          </small>
          <button type="button" id="btnTogglePricingDrawer" style="padding:4px 10px;font-size:12px;">
            ⚙ ${ui.pricingOpen ? '收起价格配置' : '配置模型价格'}
          </button>
        </div>
      </div>

      ${ui.pricingOpen ? `
        <div class="pricing-config-drawer">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
            <strong style="font-size:12.5px;color:#0f172a;">模型单价配置（支持随时修改，保存在本机价格配置中，绝不保存 API 密钥）</strong>
            <div style="display:flex;gap:5px;flex-wrap:wrap;">
              ${Object.values(TokenSvc.PRICING_PRESETS).map(pre => `
                <button type="button" class="btn-pricing-preset" data-pre="${pre.presetId}" style="padding:2px 8px;font-size:11.5px;">
                  载入：${escapeHtml(pre.name)}
                </button>
              `).join('')}
            </div>
          </div>

          <div class="pricing-inputs-row">
            <div class="pricing-field">
              <label for="cfgModelLabel">计价配置名称</label>
              <input type="text" id="cfgModelLabel" value="${escapeHtml(p.name)}">
            </div>
            <div class="pricing-field">
              <label for="cfgCurrency">币种</label>
              <select id="cfgCurrency">
                <option value="¥" ${p.currency === '¥' ? 'selected' : ''}>¥ 人民币</option>
                <option value="$" ${p.currency === '$' ? 'selected' : ''}>$ 美元</option>
              </select>
            </div>
            <div class="pricing-field">
              <label for="cfgInputPrice">常规输入单价 (/1M Tokens)</label>
              <input type="number" id="cfgInputPrice" min="0" step="0.01" value="${p.inputPricePerM}">
            </div>
            <div class="pricing-field">
              <label for="cfgCachedPrice">缓存命中单价 (/1M Tokens)</label>
              <input type="number" id="cfgCachedPrice" min="0" step="0.01" value="${p.cachedInputPricePerM}">
            </div>
            <div class="pricing-field">
              <label for="cfgOutputPrice">输出单价 (/1M Tokens)</label>
              <input type="number" id="cfgOutputPrice" min="0" step="0.01" value="${p.outputPricePerM}">
            </div>
            <div class="pricing-field">
              <button type="button" id="btnSavePricingCfg" class="btn-chem-primary" style="padding:6px 12px;font-size:12.5px;">保存单价并重算</button>
            </div>
          </div>
        </div>
      ` : ''}

      <!-- 6 项核心用量与预测指标卡 -->
      <div class="token-kpi-6grid">
        <div class="token-kpi-box highlight">
          <small>总用量 (预估费用)</small>
          <span class="tk-num">${fmtNum(metrics.totalTokens)}</span>
          <span class="tk-sub">约 ${fmtMoney(metrics.totalCost, p.currency)} · ${metrics.totalCalls} 次调用</span>
        </div>
        <div class="token-kpi-box">
          <small>输入 Tokens</small>
          <span class="tk-num">${fmtNum(metrics.totalInput)}</span>
          <span class="tk-sub">未命中常规 ${fmtNum(Math.max(0, metrics.totalInput - metrics.totalCached))}</span>
        </div>
        <div class="token-kpi-box">
          <small>输出 Tokens</small>
          <span class="tk-num">${fmtNum(metrics.totalOutput)}</span>
          <span class="tk-sub">结构化 JSON 与简评输出</span>
        </div>
        <div class="token-kpi-box">
          <small>缓存命中 (命中率)</small>
          <span class="tk-num" style="color:#047857;">${fmtNum(metrics.totalCached)}</span>
          <span class="tk-sub">Context Cache 命中率 ${metrics.cacheHitPct}%</span>
        </div>
        <div class="token-kpi-box highlight">
          <small>平均每名学生消耗</small>
          <span class="tk-num">${metrics.gradedStudentsCount ? fmtNum(metrics.avgTokensPerStudent) : '—'}</span>
          <span class="tk-sub">${metrics.gradedStudentsCount ? `约 ${fmtMoney(metrics.avgCostPerStudent, p.currency)}/人 (已评 ${metrics.gradedStudentsCount} 人)` : '待产生学生批改记录'}</span>
        </div>
        <div class="token-kpi-box remain">
          <small>预计剩余消耗 (${metrics.remainingStudents}人)</small>
          <span class="tk-num">${metrics.gradedStudentsCount ? fmtNum(metrics.estimatedRemainingTokens) : '—'}</span>
          <span class="tk-sub">${metrics.gradedStudentsCount ? `预计还需 ${fmtMoney(metrics.estimatedRemainingCost, p.currency)} (本批共 ${metrics.batchTotalStudents} 人)` : `本批设定 ${metrics.batchTotalStudents} 人，批改后自动推算`}</span>
        </div>
      </div>

      <!-- 6 大阶段分项统计表：教材解析 / 评分标准生成 / 图片识别 / AI语义判分 / 二次复核 / 学生简评 -->
      <div class="token-phase-table-wrap">
        <table class="token-phase-table" aria-label="6大阶段Token分项统计表">
          <thead>
            <tr>
              <th>业务阶段 (6类细分)</th>
              <th>调用次数</th>
              <th>总 Tokens</th>
              <th>输入</th>
              <th>输出</th>
              <th>缓存命中</th>
              <th>用量占比</th>
              <th>预估费用 (${escapeHtml(p.currency)})</th>
            </tr>
          </thead>
          <tbody>
            ${metrics.categories.map(cat => `
              <tr>
                <td>
                  <strong>${cat.icon} ${escapeHtml(cat.id)}</strong>
                  <small style="font-size:11px;color:#64748b;">${escapeHtml(cat.desc)}</small>
                </td>
                <td class="mono">${cat.calls}</td>
                <td class="mono" style="font-weight:700;">${fmtNum(cat.tokens)}</td>
                <td class="mono">${fmtNum(cat.input)}</td>
                <td class="mono">${fmtNum(cat.output)}</td>
                <td class="mono" style="color:#047857;">${fmtNum(cat.cached)}</td>
                <td>
                  <span class="phase-share-bar"><span class="phase-share-fill" style="width:${Math.min(100, cat.sharePct)}%;"></span></span>
                  <span style="font-family:var(--font-mono);font-size:11.5px;">${cat.sharePct}%</span>
                </td>
                <td class="mono" style="font-weight:600;color:#1e40af;">${fmtMoney(cat.cost, p.currency)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    bindTokenEvents(panel);
  }

  function bindTokenEvents(panel) {
    panel.querySelectorAll('[data-tkmode]').forEach(btn => {
      btn.onclick = () => {
        ui.viewMode = btn.dataset.tkmode;
        renderTokenEnhancedPanel();
      };
    });

    panel.querySelector('#btnTogglePricingDrawer')?.addEventListener('click', () => {
      ui.pricingOpen = !ui.pricingOpen;
      renderTokenEnhancedPanel();
    });

    panel.querySelectorAll('.btn-pricing-preset').forEach(btn => {
      btn.onclick = () => {
        TokenSvc.applyPricingPreset(btn.dataset.pre);
        renderTokenEnhancedPanel();
        if (typeof message === 'function') message('已载入模型参考单价并重新核算费用');
      };
    });

    panel.querySelector('#btnSavePricingCfg')?.addEventListener('click', () => {
      const next = {
        presetId: 'custom',
        name: panel.querySelector('#cfgModelLabel')?.value.trim() || '自定义单价',
        currency: panel.querySelector('#cfgCurrency')?.value || '¥',
        inputPricePerM: Number(panel.querySelector('#cfgInputPrice')?.value) || 0,
        cachedInputPricePerM: Number(panel.querySelector('#cfgCachedPrice')?.value) || 0,
        outputPricePerM: Number(panel.querySelector('#cfgOutputPrice')?.value) || 0
      };
      TokenSvc.savePricingConfig(next);
      renderTokenEnhancedPanel();
      if (typeof message === 'function') message(`✓ 已更新模型单价配置（${next.name}）并实时重算全部阶段费用`);
    });
  }

  window.addEventListener('cm1000:token-updated', () => {
    renderTokenEnhancedPanel();
  });

  window.TokenMeterView = {
    render: renderTokenEnhancedPanel
  };
})(window);
