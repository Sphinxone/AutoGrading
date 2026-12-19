/**
 * 升级模块无侵入桥接控制器 (js/views/upgrade-bridge.js)
 * 职责：
 * 1. 不破坏 station.js / viewer.js / policy.js / work.js 的任何原有功能与自动化测试断言
 * 2. 在路由切换、章节切换、人数调整、真实 Token 入账、真实 /policy 加载时自动联动新增模块
 * 3. 在原有 #results 页面上方提供一键进入“三栏人工复核与识别判分分离对比”快捷横幅（不改动 #marks 内部结构）
 */
(function (window) {
  'use strict';

  function injectResultsShortcutBanner() {
    const resultsWs = document.getElementById('results');
    const marksEl = document.getElementById('marks');
    if (!resultsWs || !marksEl || document.getElementById('resultsUpgradeBanner')) return;

    const banner = document.createElement('div');
    banner.id = 'resultsUpgradeBanner';
    banner.className = 'results-upgrade-banner';
    banner.innerHTML = `
      <div style="font-size:12.5px;color:#1e3a8a;">
        <strong>识别与判分分离对比 / 三栏人工复核工作台</strong>
        <span style="color:#475569;margin-left:8px;">支持原图·OpenCV矫正图·答案切割图缩放对比、修改识别答案重判及按题号集中复核 200 人作业</span>
      </div>
      <div style="display:flex;gap:6px;">
        <button type="button" class="btn-chem-primary" id="btnJumpToReviewWorkbench" style="padding:5px 11px;font-size:12.5px;">
          ⚖ 进入三栏人工复核页面 →
        </button>
      </div>
    `;
    resultsWs.insertBefore(banner, marksEl);
    banner.querySelector('#btnJumpToReviewWorkbench').onclick = () => {
      if (typeof route === 'function') route('review');
    };
  }

  function hookGlobalLifecycle() {
    // 1. 包装 route(id)
    if (typeof window.route === 'function') {
      const origRoute = window.route;
      window.route = function (id) {
        origRoute(id);
        if (id === 'rubric' && window.RubricView) {
          window.RubricView.render();
        } else if (id === 'review' && window.ReviewWorkbenchView) {
          window.ReviewWorkbenchView.render();
        } else if (id === 'grading' && window.TokenMeterView) {
          window.TokenMeterView.render();
        } else if (id === 'results') {
          injectResultsShortcutBanner();
        }
      };
    }

    // 2. 包装 selectChapter(c, force)
    if (typeof window.selectChapter === 'function') {
      const origSelectChapter = window.selectChapter;
      window.selectChapter = function (c, force) {
        const res = origSelectChapter(c, force);
        if (typeof tab !== 'undefined') {
          if (tab === 'rubric' && window.RubricView) window.RubricView.render();
          if (tab === 'review' && window.ReviewWorkbenchView) window.ReviewWorkbenchView.render();
        }
        return res;
      };
    }

    // 3. 包装 renderMeter() —— 每当真实 ledger 更新时，自动刷新 6 阶段 Token 增强面板
    if (typeof window.renderMeter === 'function') {
      const origRenderMeter = window.renderMeter;
      window.renderMeter = function () {
        const res = origRenderMeter();
        if (window.TokenMeterView) window.TokenMeterView.render();
        return res;
      };
    }

    // 4. 包装 applySettings(data, stateLabel) —— 当真实 /policy 或 /suggest 草稿应用时，同步到 RubricService
    if (typeof window.applySettings === 'function') {
      const origApplySettings = window.applySettings;
      window.applySettings = function (data, stateLabel) {
        const res = origApplySettings(data, stateLabel);
        if (data && Array.isArray(data.rules) && typeof chapter !== 'undefined' && chapter && window.RubricService) {
          const label = stateLabel === '草稿' ? 'DeepSeek草稿 (真实后端)' : (stateLabel === '已加载本机设置' ? '本机已存设置 (真实)' : null);
          if (label) {
            window.RubricService.syncFromLegacyRules(chapter, data.guidance, data.rules, label);
          }
        }
        return res;
      };
    }

    // 5. 监听人数表单提交（例如设置 200 人），刷新预计剩余 Token 消耗
    document.getElementById('batchForm')?.addEventListener('submit', () => {
      setTimeout(() => {
        if (window.TokenMeterView) window.TokenMeterView.render();
      }, 0);
    });

    // 初始化渲染一次徽章与 Token 增强区
    if (window.ReviewWorkbenchView) window.ReviewWorkbenchView.updateBadge();
    if (window.TokenMeterView) window.TokenMeterView.render();
    injectResultsShortcutBanner();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', hookGlobalLifecycle);
  } else {
    hookGlobalLifecycle();
  }
})(window);
