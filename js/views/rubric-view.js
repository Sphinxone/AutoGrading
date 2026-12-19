/**
 * 一、评分标准管理页面 & 二、逐题评分标准编辑器 视图控制器 (js/views/rubric-view.js)
 */
(function (window) {
  'use strict';

  const Mock = window.ChemistryMockService;
  const RubricSvc = window.RubricService;
  const TokenSvc = window.TokenMeterService;

  const uiState = {
    activeRuleTab: 'ocr', // 'ocr' | 'chem' | 'type' | 'collapsed'
    selectedTypeTab: '化学方程式',
    filterType: 'ALL',
    filterConfirm: 'ALL',
    selectedQuestionId: 17 // 默认聚焦第 17 题（化学方程式）便于直观看到多采分点结构，若章节无17题自动回退第1题
  };

  const CHEM_SYMBOLS = ['²⁺', '³⁺', '⁺', '⁻', '²⁻', '₂', '₃', '₄', '↑', '↓', '△', '⇌', '===', 'mol·L⁻¹', '×10⁻³'];

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function currentChapter() {
    return (typeof chapter !== 'undefined' && chapter)
      ? chapter
      : (window.libraryData?.chapters?.[0] || null);
  }

  function ensureValidSelectedQuestion(rubric) {
    if (!rubric || !rubric.questions.length) return null;
    let found = rubric.questions.find(q => q.id === uiState.selectedQuestionId);
    if (!found) {
      // 优先挑选一道有多个采分点的代表题或第 1 题
      found = rubric.questions.find(q => q.points && q.points.length > 1) || rubric.questions[0];
      uiState.selectedQuestionId = found.id;
    }
    return found;
  }

  function sourceTagClass(sourceKind) {
    if (sourceKind === 'real_catalog' || sourceKind === 'real_policy') return 'real';
    if (sourceKind === 'teacher_manual' || sourceKind === 'imported') return 'manual';
    return 'mock';
  }

  function notifyStatus(msg, isError = false) {
    if (typeof message === 'function') message(msg, isError);
  }

  function markManualModified(rubric, q) {
    rubric.dirty = true;
    if (q) {
      q.source = '教师手动修改';
      q.sourceKind = 'teacher_manual';
    }
  }

  function renderRubricWorkspace() {
    const container = document.getElementById('rubric');
    if (!container) return;
    const chap = currentChapter();
    if (!chap) {
      container.innerHTML = '<article><h2>暂无章节数据</h2><p>请先检查教材目录。</p></article>';
      return;
    }

    const rubric = RubricSvc.getChapterRubric(chap);
    const meta = RubricSvc.getTextbookMeta();
    const summary = RubricSvc.computeChapterSummary(rubric);
    const activeQ = ensureValidSelectedQuestion(rubric);
    const versionStr = meta.version;
    const sheetPdfUrl = `material/${versionStr}-0.pdf#page=${chap.sheets?.[0] || 1}`;
    const answerPdfUrl = `material/${versionStr}-1.pdf#page=${chap.answers?.[0] || 1}`;

    // 过滤左侧题目列表
    const filteredQuestions = rubric.questions.filter(q => {
      if (uiState.filterType !== 'ALL' && q.type !== uiState.filterType) return false;
      if (uiState.filterConfirm === 'CONFIRMED' && !q.confirmed) return false;
      if (uiState.filterConfirm === 'PENDING' && q.confirmed) return false;
      return true;
    });

    const ptsCheck = activeQ ? RubricSvc.checkQuestionPoints(activeQ) : { sum: 0, max: 0, diff: 0, valid: true };

    container.innerHTML = `
      <!-- 1. 顶部教材、章节、页码、题目数、总分与全局操作栏 -->
      <section class="rubric-topbar">
        <div class="rubric-meta-group">
          <div class="rubric-meta-item">
            <small>当前教材 <span class="src-tag real">真实教材库</span></small>
            <strong>${escapeHtml(meta.textbookName)}</strong>
          </div>
          <div class="rubric-meta-item">
            <small>当前章节（可在顶栏切换）</small>
            <strong>${escapeHtml(chap.code)} ${escapeHtml(chap.title)}</strong>
          </div>
          <div class="rubric-meta-item">
            <small>练习页码 · <a href="${escapeHtml(sheetPdfUrl)}" target="_blank" rel="noopener">教材PDF</a> / <a href="${escapeHtml(answerPdfUrl)}" target="_blank" rel="noopener">答案PDF</a></small>
            <strong>第 ${escapeHtml(chap.pages.join('、'))} 页（${chap.pages.length}页）</strong>
          </div>
          <div class="rubric-meta-item">
            <small>题目数量 / 已确认</small>
            <strong class="mono">${summary.questionCount} 题 <span style="font-size:12px;color:${summary.confirmedCount === summary.questionCount ? '#047857' : '#b45309'};">(${summary.confirmedCount}已确认)</span></strong>
          </div>
          <div class="rubric-meta-item">
            <small>本章总分 ${summary.invalidPointsCount ? `<span class="src-tag warn">⚠ ${summary.invalidPointsCount}题未配平</span>` : ''}</small>
            <strong class="mono" id="rubricTotalScoreVal">${summary.totalScore} 分</strong>
          </div>
        </div>

        <div class="rubric-actions">
          <span class="src-tag ${rubric.dirty ? 'warn' : 'real'}" id="rubricSaveStateBadge">
            ${rubric.dirty ? '● 已修改未保存' : (rubric.lastSavedAt ? '✓ 已保存 ' + rubric.lastSavedAt : '● 就绪')}
          </span>
          <button type="button" class="btn-chem-ai" id="btnMockGenerateAll" title="使用前端独立 Mock 数据模拟生成整章结构化评分标准（不调用外部付费API）">
            ✦ DeepSeek自动生成评分标准
          </button>
          <button type="button" class="btn-chem-primary" id="btnSaveRubric">保存标准</button>
          <button type="button" id="btnResetRubric">恢复默认</button>
          <button type="button" id="btnImportRubric">导入 JSON</button>
          <button type="button" id="btnExportRubric">导出 JSON</button>
          <input type="file" id="rubricImportInput" accept=".json,application/json" hidden>
        </div>
      </section>

      <!-- 2. 评分模式选择 + 三大规则编辑（全局识别 / 化学学科 / 9大题型通用） -->
      <section class="rubric-config-card">
        <div class="rubric-config-head">
          <div class="mode-selector-row" role="radiogroup" aria-label="评分模式选择">
            <strong style="font-size:13px;color:#0f172a;">评分模式：</strong>
            ${Mock.SCORING_MODES.map(m => `
              <button type="button" class="mode-card-btn ${rubric.scoringMode === m.id ? 'active' : ''}" data-mode="${m.id}" title="${escapeHtml(m.desc)}">
                <span>${escapeHtml(m.name)}</span>
                <span class="mode-tag">${escapeHtml(m.tag)}</span>
              </button>
            `).join('')}
            <small style="margin-left:4px;">${escapeHtml((Mock.SCORING_MODES.find(m => m.id === rubric.scoringMode) || Mock.SCORING_MODES[1]).desc)}</small>
          </div>
          <span class="src-tag mock" title="结构化模式、学科细则与多采分点树暂由前端独立模块维护，保存时自动编译同步至本地 /policy 接口">扩展字段: Mock / 基础分值同步真实后端</span>
        </div>

        <div class="rule-tabs-bar">
          <button type="button" class="rule-tab-btn ${uiState.activeRuleTab === 'ocr' ? 'active' : ''}" data-rtab="ocr">① 全局识别规则</button>
          <button type="button" class="rule-tab-btn ${uiState.activeRuleTab === 'chem' ? 'active' : ''}" data-rtab="chem">② 化学学科规则</button>
          <button type="button" class="rule-tab-btn ${uiState.activeRuleTab === 'type' ? 'active' : ''}" data-rtab="type">③ 题型通用规则 (9类)</button>
          <button type="button" class="rule-tab-btn ${uiState.activeRuleTab === 'collapsed' ? 'active' : ''}" data-rtab="collapsed" style="margin-left:auto;">
            ${uiState.activeRuleTab === 'collapsed' ? '▼ 展开通用规则区' : '▲ 收起规则区扩大编辑屏'}
          </button>
        </div>

        ${uiState.activeRuleTab === 'ocr' ? `
          <div class="rule-tab-panel">
            <textarea id="inputGlobalOcrRules" rows="3" placeholder="编辑全局手写图像识别与防脑补规则...">${escapeHtml(rubric.globalOcrRules)}</textarea>
          </div>
        ` : ''}

        ${uiState.activeRuleTab === 'chem' ? `
          <div class="rule-tab-panel">
            <textarea id="inputChemSubjectRules" rows="3" placeholder="编辑高中化学专用符号、角标电荷、配平条件与有效数字规范...">${escapeHtml(rubric.chemistryRules)}</textarea>
          </div>
        ` : ''}

        ${uiState.activeRuleTab === 'type' ? `
          <div class="rule-tab-panel">
            <div class="type-pills-bar">
              ${Mock.QUESTION_TYPES.map(t => `
                <button type="button" class="type-pill-btn ${uiState.selectedTypeTab === t ? 'active' : ''}" data-tname="${escapeHtml(t)}">${escapeHtml(t)}</button>
              `).join('')}
            </div>
            <textarea id="inputTypeCommonRule" rows="2" placeholder="编辑该题型的通用给分与扣分标准...">${escapeHtml(rubric.typeRules[uiState.selectedTypeTab] || '')}</textarea>
          </div>
        ` : ''}
      </section>

      <!-- 3. 逐题评分标准编辑器（左题目列表 + 右详细编辑） -->
      <section class="rubric-split-workbench">
        <!-- 左侧题目列表 -->
        <aside class="rubric-qlist-pane">
          <div class="rubric-qlist-header">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong style="font-size:13.5px;">逐题列表 (${filteredQuestions.length}/${rubric.questions.length})</strong>
              <button type="button" id="btnConfirmAllQuestions" style="padding:3px 8px;font-size:11.5px;">✓ 全部确认</button>
            </div>
            <div class="rubric-qlist-filters">
              <select id="filterRubricType" aria-label="按题型筛选">
                <option value="ALL" ${uiState.filterType === 'ALL' ? 'selected' : ''}>全部题型 (9类)</option>
                ${Mock.QUESTION_TYPES.map(t => `<option value="${escapeHtml(t)}" ${uiState.filterType === t ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('')}
              </select>
              <select id="filterRubricConfirm" aria-label="按确认状态筛选">
                <option value="ALL" ${uiState.filterConfirm === 'ALL' ? 'selected' : ''}>全部状态</option>
                <option value="PENDING" ${uiState.filterConfirm === 'PENDING' ? 'selected' : ''}>待确认</option>
                <option value="CONFIRMED" ${uiState.filterConfirm === 'CONFIRMED' ? 'selected' : ''}>已确认</option>
              </select>
            </div>
          </div>

          <div class="rubric-qlist-scroll" id="rubricQuestionList">
            ${filteredQuestions.map(q => {
              const chk = RubricSvc.checkQuestionPoints(q);
              return `
                <div class="rubric-qitem ${activeQ && q.id === activeQ.id ? 'active' : ''} ${!chk.valid ? 'invalid' : ''}"
                     role="button" tabindex="0" data-qid="${q.id}">
                  <div class="rubric-qitem-top">
                    <span class="rubric-qitem-id">第 ${q.id} 题 <small style="display:inline;font-weight:400;">· P${q.page}</small></span>
                    <span class="rubric-qitem-score">${q.max} 分 ${!chk.valid ? '⚠' : ''}</span>
                  </div>
                  <div class="rubric-qitem-badges">
                    <span class="q-mini-tag type">${escapeHtml(q.type)}</span>
                    <span class="q-mini-tag ${q.useCustomRule ? 'custom' : ''}">${q.useCustomRule ? '独立规则' : '通用规则'}</span>
                    <span class="q-mini-tag ${q.confirmed ? 'ok' : 'pending'}">${q.confirmed ? '✓ 已确认' : '待确认'}</span>
                    ${!chk.valid ? `<span class="q-mini-tag err">采分点${chk.sum}≠${q.max}</span>` : ''}
                  </div>
                  <small style="font-size:11px;color:#64748b;">来源：${escapeHtml(q.source)}</small>
                </div>
              `;
            }).join('') || '<p style="padding:14px;text-align:center;">无符合筛选条件的题目</p>'}
          </div>
        </aside>

        <!-- 右侧详细编辑区域 -->
        <div class="rubric-detail-pane">
          ${activeQ ? `
            <div class="rubric-detail-header">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <h2 style="font-size:16px;margin:0;">第 ${activeQ.id} 题 <span style="font-size:12.5px;color:#64748b;font-weight:500;">(P${activeQ.page})</span></h2>
                <select id="detailQType" aria-label="题型选择" style="font-weight:600;color:#0369a1;background:#f0f9ff;border-color:#7dd3fc;">
                  ${Mock.QUESTION_TYPES.map(t => `<option value="${escapeHtml(t)}" ${activeQ.type === t ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('')}
                </select>
                <label style="display:inline-flex;align-items:center;gap:5px;font-size:12.5px;cursor:pointer;background:#f8fafc;padding:4px 9px;border:1px solid #cbd5e1;border-radius:6px;">
                  <input type="checkbox" id="detailUseCustomRule" ${activeQ.useCustomRule ? 'checked' : ''} style="width:auto;margin:0;">
                  <span>启用独立评分规则</span>
                </label>
                <span class="src-tag ${sourceTagClass(activeQ.sourceKind)}">来源：${escapeHtml(activeQ.source)}</span>
              </div>

              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <button type="button" id="btnAiSingleGen" class="btn-chem-ai" style="padding:5px 10px;font-size:12.5px;" title="调用本地 Mock 服务生成单题结构化采分点">
                  ✦ 单题AI生成 (Mock)
                </button>
                <button type="button" id="btnAiSingleRegen" style="padding:5px 10px;font-size:12.5px;" title="重新生成本题采分点草稿">
                  ↻ 重新生成
                </button>
                <button type="button" id="btnToggleConfirmQ" class="${activeQ.confirmed ? '' : 'btn-chem-success'}" style="padding:5px 11px;font-size:12.5px;">
                  ${activeQ.confirmed ? '✓ 已确认 (点击取消)' : '确认本题标准 & 下一题 →'}
                </button>
              </div>
            </div>

            <!-- 教材题目预览 -->
            <div class="rubric-stem-box">
              <div class="rubric-stem-head">
                <span><strong>教材题目预览</strong> · 真实定位页 P${activeQ.page} (纵向坐标 y=${activeQ.y})</span>
                <span>
                  <span class="src-tag ${chap.id === '2.2.1.3' ? 'mock' : 'real'}">${chap.id === '2.2.1.3' ? '题干文本: Mock示例 / 页码坐标: 真实' : '真实教材坐标定位'}</span>
                  <a href="material/${escapeHtml(versionStr)}-0.pdf#page=${chap.sheets?.[Math.max(0, chap.pages.indexOf(activeQ.page))] || chap.sheets?.[0] || 1}" target="_blank" rel="noopener" style="margin-left:6px;">查看原卷PDF ↗</a>
                </span>
              </div>
              <div>${escapeHtml(activeQ.stemPreview)}</div>
            </div>

            <!-- 参考答案 & 满分 -->
            <div style="display:grid;grid-template-columns:minmax(0,1fr) 150px;gap:10px;align-items:start;">
              <div class="rubric-field-block">
                <label>
                  <span>参考答案</span>
                  <span style="font-weight:400;font-size:11.5px;color:#64748b;">点击下方化学符号可快速插入光标处</span>
                </label>
                <div class="chem-symbol-bar" id="rubricChemSymBar">
                  ${CHEM_SYMBOLS.map(sym => `<button type="button" class="chem-sym-btn" data-sym="${escapeHtml(sym)}">${escapeHtml(sym)}</button>`).join('')}
                </div>
                <textarea id="detailRefAnswer" rows="2" placeholder="输入本题标准化学参考答案...">${escapeHtml(activeQ.referenceAnswer)}</textarea>
              </div>

              <div class="rubric-field-block">
                <label for="detailMaxScore">题目满分 (正整数)</label>
                <div style="display:flex;align-items:center;gap:6px;margin-top:26px;">
                  <input type="number" id="detailMaxScore" min="1" max="100" step="1" value="${activeQ.max}" style="width:86px;font:700 17px var(--font-mono);color:#1d4ed8;">
                  <span style="font-weight:600;">分</span>
                </div>
                <small style="font-size:11px;">修改满分后自动校验下方采分点总和</small>
              </div>
            </div>

            <!-- 采分点及对应分值 + 自动分值校验 -->
            <div class="rubric-field-block">
              <div class="points-check-banner ${ptsCheck.valid ? 'ok' : 'mismatch'}" id="pointsValidationBanner">
                <span>
                  ${ptsCheck.valid
                    ? `✓ 采分点分值校验通过：共 ${activeQ.points.length} 个采分点，合计 ${ptsCheck.sum} 分 = 题目满分 ${activeQ.max} 分`
                    : `⚠ 采分点分值之和 (${ptsCheck.sum} 分) ≠ 题目满分 (${activeQ.max} 分)，差值 ${ptsCheck.diff > 0 ? '+' + ptsCheck.diff : ptsCheck.diff} 分！请调整后再保存或确认`}
                </span>
                <div style="display:flex;gap:6px;">
                  ${!ptsCheck.valid && activeQ.points.length > 0 ? `
                    <button type="button" id="btnAutoBalancePoints" style="padding:3px 8px;font-size:11.5px;background:#ffffff;border-color:#f43f5e;color:#be123c;">一键配平满分</button>
                  ` : ''}
                  <button type="button" id="btnAddScoringPoint" style="padding:3px 10px;font-size:12px;font-weight:600;">＋ 增加采分点</button>
                </div>
              </div>

              <div class="scoring-points-list" id="scoringPointsContainer">
                ${activeQ.points.map((pt, idx) => `
                  <div class="scoring-point-row" data-pidx="${idx}">
                    <span class="scoring-point-badge">P${idx + 1}</span>
                    <input type="text" class="pt-desc-input" data-pidx="${idx}" value="${escapeHtml(pt.desc)}" placeholder="输入采分点给分条件描述（如：配平系数与反应条件正确）">
                    <div style="display:flex;align-items:center;gap:4px;">
                      <input type="number" class="pt-score-input" data-pidx="${idx}" min="0" max="100" step="0.5" value="${pt.score}" style="width:58px;font-family:var(--font-mono);font-weight:700;">
                      <span style="font-size:12px;">分</span>
                    </div>
                    <button type="button" class="pt-del-btn" data-pidx="${idx}" ${activeQ.points.length <= 1 ? 'disabled title="至少保留1个采分点"' : ''} style="padding:5px 6px;font-size:12px;color:#be123c;">删除</button>
                  </div>
                `).join('')}
              </div>
            </div>

            <!-- 等价表达 / 不得分条件 / 特殊识别约束 / 人工复核触发条件 -->
            ${!activeQ.useCustomRule ? `
              <div style="background:#f8fafc;border:1px dashed #cbd5e1;border-radius:6px;padding:6px 10px;font-size:12px;color:#475569;">
                提示：当前未勾选“启用独立评分规则”，批改时默认继承【${escapeHtml(activeQ.type)}】通用规则（${escapeHtml(rubric.typeRules[activeQ.type] || '')}）。编辑下方任一专属细则将自动为您开启独立评分规则。
              </div>
            ` : ''}

            <div class="rubric-fields-grid">
              <div class="rubric-field-block">
                <label for="detailEquivalents"><span>等价表达（允许给分的同义化学式/名称）</span></label>
                <textarea id="detailEquivalents" rows="2" placeholder="例如：浓H₂SO₄ / 浓硫酸；血红色 / 红色">${escapeHtml(activeQ.equivalents)}</textarea>
              </div>
              <div class="rubric-field-block">
                <label for="detailRejectCond"><span>不得分条件（硬性扣分红线）</span></label>
                <textarea id="detailRejectCond" rows="2" placeholder="例如：化学式写错0分；未配平扣1分；写成化学方程式0分">${escapeHtml(activeQ.rejectConditions)}</textarea>
              </div>
              <div class="rubric-field-block">
                <label for="detailOcrConstraints"><span>特殊识别约束（手写OCR专项提示）</span></label>
                <textarea id="detailOcrConstraints" rows="2" placeholder="例如：区分右上角 Fe²⁺ 与 Fe³⁺；完整转录横线下方补写">${escapeHtml(activeQ.ocrConstraints)}</textarea>
              </div>
              <div class="rubric-field-block">
                <label for="detailReviewTriggers"><span>人工复核触发条件</span></label>
                <textarea id="detailReviewTriggers" rows="2" placeholder="例如：多轮识别分值不一致；角标涂改不清；本题100%必复核">${escapeHtml(activeQ.reviewTriggers)}</textarea>
              </div>
            </div>
          ` : '<p>请选择左侧题目进行编辑。</p>'}
        </div>
      </section>
    `;

    bindRubricEvents(container, chap, rubric, activeQ);
  }

  function bindRubricEvents(container, chap, rubric, activeQ) {
    // 评分模式切换
    container.querySelectorAll('.mode-card-btn').forEach(btn => {
      btn.onclick = () => {
        rubric.scoringMode = btn.dataset.mode;
        rubric.dirty = true;
        renderRubricWorkspace();
        notifyStatus(`已切换为「${Mock.SCORING_MODES.find(m => m.id === rubric.scoringMode)?.name}」`);
      };
    });

    // 三大通用规则 Tab 切换
    container.querySelectorAll('.rule-tab-btn').forEach(btn => {
      btn.onclick = () => {
        const next = btn.dataset.rtab;
        uiState.activeRuleTab = (next === 'collapsed' && uiState.activeRuleTab === 'collapsed') ? 'ocr' : next;
        renderRubricWorkspace();
      };
    });

    const ocrArea = container.querySelector('#inputGlobalOcrRules');
    if (ocrArea) {
      ocrArea.oninput = () => {
        rubric.globalOcrRules = ocrArea.value;
        rubric.dirty = true;
        updateSaveBadge(rubric);
      };
    }

    const chemArea = container.querySelector('#inputChemSubjectRules');
    if (chemArea) {
      chemArea.oninput = () => {
        rubric.chemistryRules = chemArea.value;
        rubric.dirty = true;
        updateSaveBadge(rubric);
      };
    }

    container.querySelectorAll('.type-pill-btn').forEach(btn => {
      btn.onclick = () => {
        uiState.selectedTypeTab = btn.dataset.tname;
        renderRubricWorkspace();
      };
    });

    const typeRuleArea = container.querySelector('#inputTypeCommonRule');
    if (typeRuleArea) {
      typeRuleArea.oninput = () => {
        rubric.typeRules[uiState.selectedTypeTab] = typeRuleArea.value;
        rubric.dirty = true;
        updateSaveBadge(rubric);
      };
    }

    // 左侧筛选与题目点击
    const fType = container.querySelector('#filterRubricType');
    if (fType) fType.onchange = () => { uiState.filterType = fType.value; renderRubricWorkspace(); };

    const fConfirm = container.querySelector('#filterRubricConfirm');
    if (fConfirm) fConfirm.onchange = () => { uiState.filterConfirm = fConfirm.value; renderRubricWorkspace(); };

    const btnConfirmAll = container.querySelector('#btnConfirmAllQuestions');
    if (btnConfirmAll) {
      btnConfirmAll.onclick = () => {
        const invalid = rubric.questions.filter(q => !RubricSvc.checkQuestionPoints(q).valid);
        if (invalid.length) {
          return notifyStatus(`第 ${invalid.map(q => q.id).join('、')} 题采分点总和与满分不符，请配平后再全部确认`, true);
        }
        rubric.questions.forEach(q => { q.confirmed = true; });
        rubric.dirty = true;
        renderRubricWorkspace();
        notifyStatus(`已确认本章全部 ${rubric.questions.length} 道题评分标准`);
      };
    }

    container.querySelectorAll('.rubric-qitem').forEach(item => {
      const pick = () => {
        uiState.selectedQuestionId = Number(item.dataset.qid);
        renderRubricWorkspace();
      };
      item.onclick = pick;
      item.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
    });

    // 顶部操作栏：DeepSeek 自动生成整章标准 (Mock + 可选真实后端草稿弹窗)
    const btnGenAll = container.querySelector('#btnMockGenerateAll');
    if (btnGenAll) {
      btnGenAll.onclick = () => openChapterAiGenerateDialog(chap, rubric);
    }

    const btnSave = container.querySelector('#btnSaveRubric');
    if (btnSave) {
      btnSave.onclick = async () => {
        try {
          btnSave.disabled = true;
          const res = await RubricSvc.saveChapterRubric(chap);
          renderRubricWorkspace();
          notifyStatus(res.persistedToBackend
            ? `✓ 已保存评分标准并同步写入本机 ${chap.code} 设置`
            : `✓ 已保存当前会话评分标准（基础规则已同步批改页；未启动本地 Python 服务故未写磁盘）`);
        } catch (err) {
          notifyStatus(err.message, true);
        } finally {
          btnSave.disabled = false;
        }
      };
    }

    const btnReset = container.querySelector('#btnResetRubric');
    if (btnReset) {
      btnReset.onclick = () => {
        if (!confirm(`确定将章节「${chap.code} ${chap.title}」的全局规则、化学规则与逐题评分标准恢复为默认设置吗？`)) return;
        RubricSvc.resetChapterRubric(chap);
        renderRubricWorkspace();
        notifyStatus('已恢复本章默认评分标准（点击“保存标准”可覆盖本机记录）');
      };
    }

    const btnExport = container.querySelector('#btnExportRubric');
    if (btnExport) {
      btnExport.onclick = () => {
        const json = RubricSvc.exportRubricJSON(chap);
        const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `化学评分标准_${chap.code}_${chap.title}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        notifyStatus(`已导出 ${chap.code} 评分标准 JSON 文件`);
      };
    }

    const fileInput = container.querySelector('#rubricImportInput');
    const btnImport = container.querySelector('#btnImportRubric');
    if (btnImport && fileInput) {
      btnImport.onclick = () => fileInput.click();
      fileInput.onchange = async () => {
        const file = fileInput.files?.[0];
        fileInput.value = '';
        if (!file) return;
        try {
          const text = await file.text();
          const res = RubricSvc.importRubricJSON(chap, text);
          renderRubricWorkspace();
          notifyStatus(`✓ 导入成功：已匹配更新 ${res.matched}/${res.total} 道题评分标准，核对后请点击保存`);
        } catch (err) {
          notifyStatus(err.message, true);
        }
      };
    }

    if (!activeQ) return;

    // 右侧单题编辑绑定
    const selType = container.querySelector('#detailQType');
    if (selType) {
      selType.onchange = () => {
        activeQ.type = selType.value;
        markManualModified(rubric, activeQ);
        renderRubricWorkspace();
      };
    }

    const chkCustom = container.querySelector('#detailUseCustomRule');
    if (chkCustom) {
      chkCustom.onchange = () => {
        activeQ.useCustomRule = chkCustom.checked;
        markManualModified(rubric, activeQ);
        renderRubricWorkspace();
      };
    }

    const refAns = container.querySelector('#detailRefAnswer');
    if (refAns) {
      refAns.oninput = () => {
        activeQ.referenceAnswer = refAns.value;
        markManualModified(rubric, activeQ);
        updateSaveBadge(rubric);
      };
    }

    container.querySelectorAll('#rubricChemSymBar .chem-sym-btn').forEach(btn => {
      btn.onclick = () => {
        if (!refAns) return;
        const sym = btn.dataset.sym;
        const start = refAns.selectionStart ?? refAns.value.length;
        const end = refAns.selectionEnd ?? refAns.value.length;
        refAns.value = refAns.value.slice(0, start) + sym + refAns.value.slice(end);
        activeQ.referenceAnswer = refAns.value;
        markManualModified(rubric, activeQ);
        updateSaveBadge(rubric);
        refAns.focus();
        refAns.setSelectionRange(start + sym.length, start + sym.length);
      };
    });

    const maxInput = container.querySelector('#detailMaxScore');
    if (maxInput) {
      maxInput.onchange = () => {
        const val = Math.max(1, Math.min(100, Math.round(Number(maxInput.value) || 1)));
        activeQ.max = val;
        markManualModified(rubric, activeQ);
        renderRubricWorkspace();
      };
    }

    // 采分点增删改与自动配平
    container.querySelector('#btnAddScoringPoint')?.addEventListener('click', () => {
      const curSum = activeQ.points.reduce((s, p) => s + (Number(p.score) || 0), 0);
      const remain = Math.max(1, activeQ.max - curSum);
      activeQ.points.push({
        id: 'P' + (activeQ.points.length + 1),
        desc: '',
        score: remain
      });
      activeQ.useCustomRule = true;
      markManualModified(rubric, activeQ);
      renderRubricWorkspace();
    });

    container.querySelector('#btnAutoBalancePoints')?.addEventListener('click', () => {
      if (!activeQ.points.length) return;
      const count = activeQ.points.length;
      const base = Math.floor(activeQ.max / count);
      let rem = activeQ.max - base * count;
      if (base >= 1) {
        activeQ.points.forEach((p, idx) => {
          p.score = base + (idx < rem ? 1 : 0);
        });
      } else {
        // 满分小于采分点个数时按 0.5 或调整末项
        const each = Number((activeQ.max / count).toFixed(1));
        let acc = 0;
        activeQ.points.forEach((p, idx) => {
          if (idx < count - 1) { p.score = each; acc += each; }
          else { p.score = Number((activeQ.max - acc).toFixed(1)); }
        });
      }
      markManualModified(rubric, activeQ);
      renderRubricWorkspace();
      notifyStatus(`已自动配平第 ${activeQ.id} 题采分点分值之和为 ${activeQ.max} 分`);
    });

    container.querySelectorAll('.pt-desc-input').forEach(inp => {
      inp.oninput = () => {
        const idx = Number(inp.dataset.pidx);
        if (activeQ.points[idx]) {
          activeQ.points[idx].desc = inp.value;
          markManualModified(rubric, activeQ);
          updateSaveBadge(rubric);
        }
      };
    });

    container.querySelectorAll('.pt-score-input').forEach(inp => {
      inp.onchange = () => {
        const idx = Number(inp.dataset.pidx);
        if (activeQ.points[idx]) {
          activeQ.points[idx].score = Math.max(0, Number(inp.value) || 0);
          markManualModified(rubric, activeQ);
          renderRubricWorkspace();
        }
      };
    });

    container.querySelectorAll('.pt-del-btn').forEach(btn => {
      btn.onclick = () => {
        if (activeQ.points.length <= 1) return;
        const idx = Number(btn.dataset.pidx);
        activeQ.points.splice(idx, 1);
        activeQ.points.forEach((p, i) => { p.id = 'P' + (i + 1); });
        markManualModified(rubric, activeQ);
        renderRubricWorkspace();
      };
    });

    // 四大细则字段
    const detailBindings = [
      ['#detailEquivalents', 'equivalents'],
      ['#detailRejectCond', 'rejectConditions'],
      ['#detailOcrConstraints', 'ocrConstraints'],
      ['#detailReviewTriggers', 'reviewTriggers']
    ];
    for (const [sel, field] of detailBindings) {
      const el = container.querySelector(sel);
      if (el) {
        el.oninput = () => {
          activeQ[field] = el.value;
          activeQ.useCustomRule = true;
          markManualModified(rubric, activeQ);
          updateSaveBadge(rubric);
        };
      }
    }

    // 单题 AI 生成 & 重新生成 (Mock)
    const runSingleMockAi = (isRegen) => {
      const generated = Mock.mockGenerateSingleRubric(chap, activeQ, rubric.scoringMode);
      const usage = generated.simulatedUsage;
      delete generated.simulatedUsage;
      Object.assign(activeQ, generated);
      rubric.dirty = true;
      TokenSvc.recordMockUsage(usage, `${chap.code} · Q${activeQ.id} 单题标准${isRegen ? '重新生成' : '生成'} [Mock]`);
      renderRubricWorkspace();
      notifyStatus(`[Mock 模拟生成] 已${isRegen ? '重新生成' : '生成'}第 ${activeQ.id} 题评分标准（不调用外部真实API），请核对后确认`);
    };

    container.querySelector('#btnAiSingleGen')?.addEventListener('click', () => runSingleMockAi(false));
    container.querySelector('#btnAiSingleRegen')?.addEventListener('click', () => runSingleMockAi(true));

    // 确认本题并跳至下一道待确认题
    container.querySelector('#btnToggleConfirmQ')?.addEventListener('click', () => {
      const chk = RubricSvc.checkQuestionPoints(activeQ);
      if (!activeQ.confirmed && !chk.valid) {
        return notifyStatus(`第 ${activeQ.id} 题采分点总和 (${chk.sum}分) 不等于满分 (${activeQ.max}分)，请修正后再确认`, true);
      }
      activeQ.confirmed = !activeQ.confirmed;
      rubric.dirty = true;
      if (activeQ.confirmed) {
        // 自动定位下一道待确认题
        const curIdx = rubric.questions.findIndex(q => q.id === activeQ.id);
        const nextPending = rubric.questions.slice(curIdx + 1).find(q => !q.confirmed)
          || rubric.questions.find(q => !q.confirmed);
        if (nextPending) uiState.selectedQuestionId = nextPending.id;
      }
      renderRubricWorkspace();
    });
  }

  function updateSaveBadge(rubric) {
    const badge = document.getElementById('rubricSaveStateBadge');
    if (badge && rubric.dirty) {
      badge.className = 'src-tag warn';
      badge.textContent = '● 已修改未保存';
    }
  }

  // 整章 DeepSeek 自动生成评分标准确认弹窗（明确区分 Mock 模拟生成 vs 已有本地后端 /suggest）
  function openChapterAiGenerateDialog(chap, rubric) {
    let dlg = document.getElementById('rubricMockGenDialog');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'rubricMockGenDialog';
      dlg.style.width = 'min(620px, 92vw)';
      document.body.appendChild(dlg);
    }

    const modeName = Mock.SCORING_MODES.find(m => m.id === rubric.scoringMode)?.name || '智能模式';
    dlg.innerHTML = `
      <h2 style="margin-bottom:8px;">DeepSeek 自动生成本章评分标准</h2>
      <p style="font-size:13px;">
        目标章节：<strong>${escapeHtml(chap.code)} ${escapeHtml(chap.title)}</strong>（共 ${rubric.questions.length} 题 · 当前模式：${escapeHtml(modeName)}）
      </p>
      <div style="background:#f5f3ff;border:1px solid #ddd6fe;border-radius:7px;padding:10px 12px;margin:10px 0;font-size:12.5px;color:#4c1d95;line-height:1.6;">
        <strong>数据源与安全说明：</strong><br>
        1. <b>[推荐] 前端独立 Mock 生成</b>：无需填写任何 API 密钥，不发起外部大模型请求，按「${escapeHtml(modeName)}」为本章 ${rubric.questions.length} 道题生成多采分点、等价表达与复核条件结构化草稿。<br>
        2. 若已启动本地 Python 服务且需调用原有真实后端草稿接口，可点击下方“打开本地后端 /suggest 草稿器”（密钥仅单次透传后端，前端绝不存储）。
      </div>
      <label style="display:block;font-size:12.5px;font-weight:600;margin:8px 0 4px;">教师补充要求（选填）：</label>
      <textarea id="mockGenWishInput" rows="2" style="width:100%;font:inherit;padding:8px;border:1px solid #cbd5e1;border-radius:6px;" placeholder="例如：化学方程式漏写气体沉淀符号统一扣1分；实验设计题按操作、试剂、现象、结论四点给分"></textarea>
      <div class="row" style="justify-content:flex-end;margin-top:14px;">
        <button type="button" id="btnCloseMockGenDlg">取消</button>
        <button type="button" id="btnJumpRealSuggest">打开本地后端 /suggest 草稿器</button>
        <button type="button" class="btn-chem-ai" id="btnExecMockGenAll">✦ 立即生成结构化草稿 (Mock)</button>
      </div>
    `;

    dlg.querySelector('#btnCloseMockGenDlg').onclick = () => dlg.close();
    dlg.querySelector('#btnJumpRealSuggest').onclick = () => {
      dlg.close();
      if (typeof route === 'function') route('grading');
      document.getElementById('suggest')?.click();
    };
    dlg.querySelector('#btnExecMockGenAll').onclick = () => {
      const wish = dlg.querySelector('#mockGenWishInput').value.trim();
      rubric.questions = rubric.questions.map(q => {
        const gen = Mock.mockGenerateSingleRubric(chap, q, rubric.scoringMode);
        delete gen.simulatedUsage;
        if (wish) gen.equivalents = `${gen.equivalents}（补充要求：${wish}）`;
        return gen;
      });
      rubric.dirty = true;
      TokenSvc.recordMockUsage({
        phase: '评分标准生成',
        tokens: 2480,
        input: 1760,
        output: 720,
        cached: 980,
        isMock: true
      }, `${chap.code} · 整章${rubric.questions.length}题评分标准生成 [Mock]`);
      dlg.close();
      renderRubricWorkspace();
      notifyStatus(`✓ [Mock 模拟生成] 已生成 ${chap.code} 共 ${rubric.questions.length} 题结构化评分标准，请逐题核对确认后保存`);
    };

    dlg.showModal();
  }

  window.RubricView = {
    render: renderRubricWorkspace
  };
})(window);
