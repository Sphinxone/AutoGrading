/**
 * 三、识别与判分分离展示 & 四、三栏人工复核页面 视图控制器 (js/views/review-workbench-view.js)
 * 支持：
 * - 1.原始学生作业图 / 2.OpenCV矫正图 / 3.答案区域切割图 切换 + 三图同屏对比
 * - 图片放大、缩小、鼠标滚轮缩放、拖拽平移
 * - 查看不同轮次的识别结果并一键采纳
 * - 修改 AI 识别出的学生原始答案 -> 根据修改后的答案重新判分 (Mock)
 * - 人工直接修改分数（或点选采分点赋分）
 * - 确认并自动进入下一道待复核题（本机真实批次同步写回 章节评阅.json）
 * - 按题号集中复核不同学生的同一道题 + 实时显示剩余待复核数量
 */
(function (window) {
  'use strict';

  const Mock = window.ChemistryMockService;
  const RubricSvc = window.RubricService;
  const TokenSvc = window.TokenMeterService;

  const mockQueue = Mock.createMockReviewItems();
  let realQueue = []; // 从本机真实 folder 读取的待复核/评阅记录

  const state = {
    dataSource: 'mock',      // 'mock' | 'real'
    groupMode: 'by_question', // 'by_question' (按题号集中复核) | 'by_student' (按学生顺序)
    focusQuestionId: 'ALL',  // 'ALL' | 具体题号数字
    statusFilter: 'pending', // 'pending' | 'all' | 'reviewed'
    searchStudent: '',
    selectedReviewId: mockQueue[0]?.reviewId || '',
    imageStage: 'cropped',   // 'original' | 'aligned' | 'cropped' | 'triple'
    showRounds: true,
    zoom: 1,
    panX: 0,
    panY: 0,
    isDragging: false,
    dragStartX: 0,
    dragStartY: 0,
    realImageCache: new Map() // reviewId+stage -> objectURL / dataURL
  };

  const QUICK_SYMS = ['²⁺', '³⁺', '⁻', '₂', '₃', '₄', '↑', '↓', '⇌', '<', '≤'];

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function notify(msg, err = false) {
    if (typeof message === 'function') message(msg, err);
  }

  function getActivePool() {
    return state.dataSource === 'real' ? realQueue : mockQueue;
  }

  function updateSidebarReviewBadge() {
    const pool = getActivePool();
    const pendingCount = pool.filter(it => it.status === 'pending').length;
    const navBtn = document.getElementById('navReviewBtn');
    if (navBtn) {
      navBtn.setAttribute('data-badge', String(pendingCount));
      navBtn.classList.toggle('has-pending', pendingCount > 0);
    }
  }

  // 读取本机真实批次目录中的 章节评阅.json，构建真实复核项（同时对后端暂未输出的切割图与采分点明确标记 Mock 补全）
  async function loadRealBatchQueue() {
    if (typeof folder === 'undefined' || !folder || typeof completeStudents !== 'function') {
      realQueue = [];
      return [];
    }
    const chap = (typeof chapter !== 'undefined' && chapter) ? chapter : null;
    if (!chap) return [];

    const rubric = RubricSvc.getChapterRubric(chap);
    const items = [];

    for (const n of completeStudents()) {
      try {
        const dir = await folder.getDirectoryHandle('匿名-' + pad(n));
        const record = await previous(dir);
        if (!record || !Array.isArray(record.marks)) continue;
        const files = await photos(dir);
        if (!same(record, files)) continue;

        for (let i = 0; i < record.marks.length; i++) {
          const m = record.marks[i];
          const ruleEntry = record.rules?.[i] || chap.questions[i] || { id: m.id, max: 1, page: chap.pages[0], rule: '' };
          const qRubric = rubric?.questions?.find(q => q.id === m.id);
          const pageNo = ruleEntry.page || qRubric?.page || chap.pages[0];
          const pageIdx = Math.max(0, chap.pages.indexOf(pageNo));
          const fileHandle = files[pageIdx] || files[0];

          const pts = (qRubric?.points || [{ id: 'P1', desc: ruleEntry.rule, score: ruleEntry.max }]).map((p, idx) => ({
            id: p.id || ('P' + (idx + 1)),
            desc: p.desc,
            max: Number(p.score) || ruleEntry.max,
            score: m.score >= ruleEntry.max ? (Number(p.score) || ruleEntry.max) : (idx === 0 ? Math.min(m.score, Number(p.score) || ruleEntry.max) : 0),
            status: m.score >= ruleEntry.max ? 'hit' : (m.score > 0 && idx === 0 ? 'partial' : 'miss'),
            reason: m.note || '来自本机评阅记录'
          }));

          items.push({
            reviewId: `REAL-S${pad(n)}-Q${m.id}`,
            isMock: false,
            dirHandle: dir,
            fileHandle,
            rawRecord: record,
            markIndex: i,
            chapterId: chap.id,
            chapterTitle: `${chap.code} ${chap.title}`,
            studentNumber: n,
            studentCode: 'S' + pad(n),
            page: pageNo,
            yRatio: ruleEntry.y ?? qRubric?.y ?? 0.45,
            questionId: m.id,
            questionType: qRubric?.type || '普通填空题',
            max: ruleEntry.max,
            score: m.score,
            status: m.review ? 'pending' : 'reviewed',
            triggerReason: m.review ? (m.note || 'AI标记需人工复核') : (m.manual ? '教师已人工复核' : 'AI自动通过'),
            stemPreview: qRubric?.stemPreview || `P${pageNo} 第 ${m.id} 题`,
            recognizedAnswer: m.answer || '空白',
            ocrConfidence: m.review ? 0.72 : 0.95,
            attempts: Array.isArray(m.attempts) && m.attempts.length
              ? m.attempts.map((a, idx) => ({ round: idx + 1, phase: `第${idx + 1}轮 · ${a.phase}`, answer: a.answer, score: a.score, note: '' }))
              : [{ round: 1, phase: '本机评阅记录', answer: m.answer || '空白', score: m.score, note: m.note || '' }],
            referenceAnswer: qRubric?.referenceAnswer || ruleEntry.rule,
            appliedRuleMode: rubric ? (Mock.SCORING_MODES.find(x => x.id === rubric.scoringMode)?.name || '智能模式') : '整页批改',
            useCustomRule: Boolean(qRubric?.useCustomRule),
            appliedRuleText: ruleEntry.rule,
            pointScores: pts,
            deductionReasons: m.note || (m.score === ruleEntry.max ? '满分无扣分' : `得分 ${m.score}/${ruleEntry.max}`),
            feedbackNote: m.note || ''
          });
        }
      } catch (_) {}
    }

    realQueue = items;
    return items;
  }

  function getFilteredList() {
    const pool = getActivePool();
    let list = pool.filter(it => {
      if (state.statusFilter === 'pending' && it.status !== 'pending') return false;
      if (state.statusFilter === 'reviewed' && it.status !== 'reviewed') return false;
      if (state.groupMode === 'by_question' && state.focusQuestionId !== 'ALL' && it.questionId !== Number(state.focusQuestionId)) {
        return false;
      }
      if (state.searchStudent.trim()) {
        const kw = state.searchStudent.trim().toUpperCase();
        if (!it.studentCode.toUpperCase().includes(kw) && !('Q' + it.questionId).includes(kw)) return false;
      }
      return true;
    });

    if (state.groupMode === 'by_question') {
      list.sort((a, b) => (a.questionId - b.questionId) || (a.studentNumber - b.studentNumber));
    } else {
      list.sort((a, b) => (a.studentNumber - b.studentNumber) || (a.questionId - b.questionId));
    }
    return list;
  }

  function ensureActiveItem(filtered) {
    const pool = getActivePool();
    let cur = filtered.find(x => x.reviewId === state.selectedReviewId)
      || pool.find(x => x.reviewId === state.selectedReviewId);
    if (!cur || (filtered.length > 0 && !filtered.includes(cur))) {
      cur = filtered[0] || pool[0] || null;
      if (cur) state.selectedReviewId = cur.reviewId;
    }
    return cur;
  }

  // 获取某个复核项在指定阶段的图像 URL（真实照片 + 真实 /correct OpenCV + 动态按 y 坐标切割图，或 Mock SVG）
  async function resolveStageImageUrl(item, stage) {
    if (item.isMock) {
      return Mock.renderMockHomeworkImage(stage, item);
    }
    const cacheKey = `${item.reviewId}::${stage}`;
    if (state.realImageCache.has(cacheKey)) return state.realImageCache.get(cacheKey);
    if (!item.fileHandle) return Mock.renderMockHomeworkImage(stage, item);

    try {
      if (stage === 'original') {
        const file = await item.fileHandle.getFile();
        const url = URL.createObjectURL(file);
        state.realImageCache.set(cacheKey, url);
        return url;
      }
      if (stage === 'aligned') {
        if (typeof corrected === 'function' && location.protocol !== 'file:') {
          const dataUrl = await corrected(item.fileHandle, item.page);
          state.realImageCache.set(cacheKey, dataUrl);
          return dataUrl;
        }
        // 未启动本地 Python OpenCV 服务时回退原图并提示
        const file = await item.fileHandle.getFile();
        return URL.createObjectURL(file);
      }
      if (stage === 'cropped') {
        // 前端基于矫正图/原图与 catalog.js 真实题目纵向比例 y 裁切出当前题作答条带（标注前端 ROI 预览切割）
        const baseSrc = await resolveStageImageUrl(item, (typeof corrected === 'function' && location.protocol !== 'file:') ? 'aligned' : 'original');
        const img = new Image();
        img.src = baseSrc;
        await img.decode();
        const canvas = document.createElement('canvas');
        const yCenter = Math.max(0.08, Math.min(0.88, Number(item.yRatio) || 0.45));
        const cropY = Math.max(0, Math.floor((yCenter - 0.04) * img.naturalHeight));
        const cropH = Math.min(img.naturalHeight - cropY, Math.floor(img.naturalHeight * 0.18));
        canvas.width = img.naturalWidth;
        canvas.height = Math.max(120, cropH);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, cropY, img.naturalWidth, canvas.height, 0, 0, canvas.width, canvas.height);
        const croppedUrl = canvas.toDataURL('image/jpeg', 0.92);
        state.realImageCache.set(cacheKey, croppedUrl);
        return croppedUrl;
      }
    } catch (_) {
      return Mock.renderMockHomeworkImage(stage, item);
    }
    return Mock.renderMockHomeworkImage(stage, item);
  }

  async function renderReviewWorkspace() {
    const container = document.getElementById('review');
    if (!container) return;

    if (state.dataSource === 'real') {
      await loadRealBatchQueue();
    }
    updateSidebarReviewBadge();

    const pool = getActivePool();
    const pendingTotal = pool.filter(x => x.status === 'pending').length;
    const reviewedTotal = pool.filter(x => x.status === 'reviewed').length;
    const filtered = getFilteredList();
    const activeItem = ensureActiveItem(filtered);

    // 统计各题号待复核数量（用于“按题号集中复核不同学生的同一道题”）
    const qCounts = new Map();
    for (const it of pool) {
      const entry = qCounts.get(it.questionId) || { pending: 0, total: 0, type: it.questionType };
      entry.total++;
      if (it.status === 'pending') entry.pending++;
      qCounts.set(it.questionId, entry);
    }
    const sortedQIds = [...qCounts.keys()].sort((a, b) => a - b);

    container.innerHTML = `
      <!-- 顶部复核控制栏：数据源显著区分、复核组织方式、剩余待复核计数 -->
      <section class="review-topbar">
        <div class="review-topbar-left">
          <div class="seg-switch" role="group" aria-label="复核数据源切换">
            <button type="button" class="${state.dataSource === 'mock' ? 'active' : ''}" data-src="mock">
              Mock 200人化学样本队列
            </button>
            <button type="button" class="${state.dataSource === 'real' ? 'active' : ''}" data-src="real">
              本机真实批改目录 ${typeof folder !== 'undefined' && folder ? '(已连接)' : '(未选目录)'}
            </button>
          </div>
          <span class="src-tag ${state.dataSource === 'mock' ? 'mock' : 'real'}">
            ${state.dataSource === 'mock' ? '当前展示：独立 Mock 模拟数据（不含真实学生）' : '当前展示：本机真实评阅记录（切割/采分点含 Mock 增强）'}
          </span>
        </div>

        <div class="review-topbar-right">
          <div class="seg-switch" role="group" aria-label="复核顺序模式">
            <button type="button" class="${state.groupMode === 'by_question' ? 'active' : ''}" data-gmode="by_question" title="集中批阅不同学生的同一道题，保证全班判分尺度一致">
              按题号集中复核
            </button>
            <button type="button" class="${state.groupMode === 'by_student' ? 'active' : ''}" data-gmode="by_student" title="按学生编号依次复核该生所有存疑题">
              按学生顺序复核
            </button>
          </div>

          <div class="remaining-counter-pill ${pendingTotal === 0 ? 'done' : ''}" id="reviewRemainingBadge">
            <span>剩余待复核</span>
            <strong>${pendingTotal}</strong>
            <span>题 <small style="display:inline;color:inherit;">(已复核 ${reviewedTotal}/${pool.length})</small></span>
          </div>
        </div>
      </section>

      <!-- 按题号集中复核快速选题条 -->
      ${state.groupMode === 'by_question' && sortedQIds.length > 0 ? `
        <section class="focus-question-strip" aria-label="按题号集中复核筛选条">
          <strong style="font-size:12px;color:#334155;">集中复核题号：</strong>
          <button type="button" class="fq-chip ${state.focusQuestionId === 'ALL' ? 'active' : ''}" data-fq="ALL">
            全部题号 (待复核 ${pendingTotal})
          </button>
          ${sortedQIds.map(qid => {
            const st = qCounts.get(qid);
            return `
              <button type="button" class="fq-chip ${Number(state.focusQuestionId) === qid ? 'active' : ''}" data-fq="${qid}">
                第 ${qid} 题 · ${escapeHtml(st.type)} (${st.pending}待核/${st.total}人)
              </button>
            `;
          }).join('')}
        </section>
      ` : ''}

      <!-- 三栏主体：左列表 + 中图片画布 + 右识别与判分分离详情 -->
      <section class="review-three-col">
        <!-- 左栏：待复核题目列表 -->
        <aside class="rev-col-list">
          <div class="rev-list-head">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong style="font-size:13px;">复核列表 (${filtered.length})</strong>
              <small style="font-size:11px;">${state.groupMode === 'by_question' ? '同题连续对比' : '按学号排序'}</small>
            </div>
            <div class="rev-list-filters">
              <select id="revStatusFilter" aria-label="复核状态筛选">
                <option value="pending" ${state.statusFilter === 'pending' ? 'selected' : ''}>仅待复核 (${pendingTotal})</option>
                <option value="all" ${state.statusFilter === 'all' ? 'selected' : ''}>全部记录 (${pool.length})</option>
                <option value="reviewed" ${state.statusFilter === 'reviewed' ? 'selected' : ''}>已确认 (${reviewedTotal})</option>
              </select>
              <input type="text" id="revStudentSearch" value="${escapeHtml(state.searchStudent)}" placeholder="搜 S018 / Q20" aria-label="搜索学生编号或题号">
            </div>
          </div>

          <div class="rev-list-body" id="revQueueListContainer">
            ${filtered.map(it => `
              <div class="rev-queue-card ${activeItem && it.reviewId === activeItem.reviewId ? 'active' : ''} ${it.status === 'reviewed' ? 'reviewed' : ''}"
                   role="button" tabindex="0" data-rid="${escapeHtml(it.reviewId)}">
                <div class="rev-qcard-row1">
                  <span class="rev-qcard-stu">${escapeHtml(it.studentCode)} · 第 ${it.questionId} 题</span>
                  <span class="rev-qcard-score">${it.score} / ${it.max} 分</span>
                </div>
                <div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;">
                  <span class="q-mini-tag type">${escapeHtml(it.questionType)}</span>
                  <span class="q-mini-tag ${it.status === 'reviewed' ? 'ok' : 'pending'}">${it.status === 'reviewed' ? '✓ 已复核' : '待复核'}</span>
                  <span class="q-mini-tag">${it.isMock ? 'Mock' : '真实'}</span>
                </div>
                <div class="rev-qcard-reason">${escapeHtml(it.triggerReason)}</div>
              </div>
            `).join('') || `
              <div style="padding:22px 12px;text-align:center;color:#64748b;font-size:12.5px;">
                ${state.dataSource === 'real' && (!folder || !pool.length)
                  ? '尚未读取到本机已批改记录。<br>请先在“作业录入工作台”选择批次文件夹并完成批改，或切换上方 <b>Mock 200人化学样本队列</b> 体验完整复核流程。'
                  : '🎉 当前筛选条件下已无待复核题目！可切换“全部记录”回看已确认结果。'}
              </div>
            `}
          </div>
        </aside>

        <!-- 中栏：作业图片查看器（原图 / OpenCV矫正图 / 答案切割图 / 三图同屏对比 + 缩放拖拽） -->
        <div class="rev-col-stage">
          <div class="rev-stage-toolbar">
            <div class="rev-stage-tabs" role="tablist" aria-label="图像阶段切换">
              <button type="button" class="${state.imageStage === 'original' ? 'active' : ''}" data-istage="original">1. 原始作业图</button>
              <button type="button" class="${state.imageStage === 'aligned' ? 'active' : ''}" data-istage="aligned">2. OpenCV矫正图</button>
              <button type="button" class="${state.imageStage === 'cropped' ? 'active' : ''}" data-istage="cropped">3. 答案切割图</button>
              <button type="button" class="${state.imageStage === 'triple' ? 'active' : ''}" data-istage="triple" title="同一画面并排对比原图、矫正图与切割图">⊞ 三图同屏对比</button>
            </div>
            ${state.imageStage !== 'triple' ? `
              <div class="rev-zoom-controls">
                <button type="button" id="btnRevZoomOut" aria-label="缩小图片">−</button>
                <span id="revZoomPct" style="font-family:var(--font-mono);font-size:12px;min-width:44px;text-align:center;">${Math.round(state.zoom * 100)}%</span>
                <button type="button" id="btnRevZoomIn" aria-label="放大图片">＋</button>
                <button type="button" id="btnRevZoomReset">复位</button>
              </div>
            ` : ''}
          </div>

          ${activeItem ? (
            state.imageStage === 'triple' ? `
              <div class="rev-triple-compare" id="revTripleStage">
                <div class="rev-triple-box">
                  <header><span>① 原始学生作业图片 (${escapeHtml(activeItem.studentCode)} · P${activeItem.page})</span><span class="src-tag ${activeItem.isMock ? 'mock' : 'real'}">${activeItem.isMock ? 'Mock原图' : '真实原图'}</span></header>
                  <img id="tripleImgOrig" alt="原始学生作业图片" data-jumpstage="original">
                </div>
                <div class="rev-triple-box">
                  <header><span>② OpenCV 透视矫正后图片</span><span class="src-tag ${activeItem.isMock ? 'mock' : 'real'}">${activeItem.isMock ? 'Mock矫正' : 'OpenCV /correct'}</span></header>
                  <img id="tripleImgAligned" alt="OpenCV矫正后的图片" data-jumpstage="aligned">
                </div>
                <div class="rev-triple-box crop-wide">
                  <header><span>③ 答案区域切割图片 (第 ${activeItem.questionId} 题 ROI 局部切片 + 2x 细节放大)</span><span class="src-tag mock">${activeItem.isMock ? 'Mock切割图' : '前端坐标切割预览'}</span></header>
                  <img id="tripleImgCrop" alt="答案区域切割图片" data-jumpstage="cropped">
                </div>
              </div>
            ` : `
              <div class="rev-canvas-viewport" id="revCanvasViewport">
                <div class="rev-pan-layer" id="revPanLayer" style="transform: translate(${state.panX}px, ${state.panY}px) scale(${state.zoom});">
                  <img id="revSingleStageImg" alt="学生作业图像">
                </div>
              </div>
            `
          ) : `
            <div class="rev-canvas-viewport"><span style="color:#94a3b8;">请从左侧列表选择一道题目</span></div>
          `}

          <div class="rev-stage-footer">
            <span>${activeItem ? `${escapeHtml(activeItem.studentCode)} · P${activeItem.page} · 第 ${activeItem.questionId} 题 (${escapeHtml(activeItem.questionType)})` : '未选题'}</span>
            <span>${state.imageStage === 'triple' ? '点击任意子图可进入单图无极缩放与拖拽模式' : '滚轮缩放 · 按住鼠标左键自由拖动平移'}</span>
          </div>
        </div>

        <!-- 右栏：识别层(4) 与 判分层(5~8) 严格分离展示及人工干预 -->
        <div class="rev-col-detail">
          ${activeItem ? `
            <div class="rev-detail-scroll">
              <!-- 【识别层】4. AI识别出的学生原始答案 + 多轮识别对比 -->
              <section class="sep-section ocr-layer">
                <div class="sep-title">
                  <span><span class="sep-index-badge">识别层 ④</span>AI 识别出的学生原始答案</span>
                  <div style="display:flex;gap:5px;align-items:center;">
                    <span class="src-tag ${activeItem.ocrModifiedByTeacher ? 'manual' : (activeItem.isMock ? 'mock' : 'real')}">
                      ${activeItem.ocrModifiedByTeacher ? '教师已修正文本' : `置信度 ${Math.round((activeItem.ocrConfidence || 0.85) * 100)}%`}
                    </span>
                    <button type="button" id="btnToggleOcrRounds" style="padding:2px 7px;font-size:11px;">
                      ${state.showRounds ? '收起多轮记录' : `查看各轮识别 (${activeItem.attempts.length})`}
                    </button>
                  </div>
                </div>

                ${state.showRounds ? `
                  <div class="ocr-rounds-list">
                    ${activeItem.attempts.map((att, idx) => `
                      <div class="ocr-round-item">
                        <div class="ocr-round-head">
                          <span>${escapeHtml(att.phase)} · 建议 ${att.score} 分</span>
                          <button type="button" class="btn-use-round" data-ridx="${idx}" style="padding:1px 7px;font-size:11px;">采用此轮文本</button>
                        </div>
                        <div style="color:#0f172a;font-family:var(--font-mono);word-break:break-all;">${escapeHtml(att.answer)}</div>
                        ${att.note ? `<small style="font-size:11px;color:#64748b;">说明：${escapeHtml(att.note)}</small>` : ''}
                      </div>
                    `).join('')}
                  </div>
                ` : ''}

                <div class="chem-symbol-bar" id="revChemSymBar">
                  <small style="display:inline;font-size:11px;margin-right:3px;">修正笔迹：</small>
                  ${QUICK_SYMS.map(s => `<button type="button" class="chem-sym-btn" data-sym="${escapeHtml(s)}">${escapeHtml(s)}</button>`).join('')}
                </div>
                <textarea id="revRecognizedInput" class="rev-ocr-textarea" rows="2" aria-label="修改AI识别出的学生答案">${escapeHtml(activeItem.recognizedAnswer)}</textarea>

                <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;gap:6px;flex-wrap:wrap;">
                  <small style="font-size:11px;">修改 OCR 误识字后可按规则重新计算得分</small>
                  <button type="button" id="btnRegradeModifiedAnswer" class="btn-chem-ai" style="padding:4px 10px;font-size:12px;">
                    ↻ 根据修改后的答案重新判分 (Mock)
                  </button>
                </div>
              </section>

              <!-- 【判分层】5. 参考答案 & 6. 实际使用的评分规则 -->
              <section class="sep-section grade-layer">
                <div class="sep-title">
                  <span><span class="sep-index-badge">判分层 ⑤⑥</span>参考答案 & 实际使用评分规则</span>
                  <span class="src-tag ${activeItem.useCustomRule ? 'manual' : 'real'}">
                    ${escapeHtml(activeItem.appliedRuleMode)} · ${activeItem.useCustomRule ? '逐题独立规则' : '题型通用规则'}
                  </span>
                </div>
                <div class="ref-rule-box" style="margin-bottom:5px;"><strong>⑤ 参考答案：</strong>${escapeHtml(activeItem.referenceAnswer)}</div>
                <div class="ref-rule-box"><strong>⑥ 实际评分规则：</strong>${escapeHtml(activeItem.appliedRuleText)}</div>
              </section>

              <!-- 【判分层】7. 各采分点得分明细（支持点击单点微调） -->
              <section class="sep-section grade-layer">
                <div class="sep-title">
                  <span><span class="sep-index-badge">判分层 ⑦</span>各采分点得分明细</span>
                  <small style="font-size:11px;font-weight:400;">可微调各点分值自动汇总</small>
                </div>
                <div class="point-breakdown-table">
                  ${activeItem.pointScores.map((pt, idx) => `
                    <div class="point-breakdown-row ${escapeHtml(pt.status || 'partial')}">
                      <strong style="font-family:var(--font-mono);text-align:center;">${escapeHtml(pt.id)}</strong>
                      <div>
                        <div style="font-weight:600;color:#0f172a;">${escapeHtml(pt.desc)}</div>
                        <small style="font-size:11px;color:#475569;">${escapeHtml(pt.reason || '')}</small>
                      </div>
                      <div style="display:flex;align-items:center;gap:3px;justify-content:flex-end;">
                        <input type="number" class="rev-pt-score-inp" data-pidx="${idx}" min="0" max="${pt.max}" step="0.5" value="${pt.score}" style="width:46px;padding:3px 4px;font-family:var(--font-mono);font-weight:700;">
                        <span style="font-size:11.5px;color:#64748b;">/${pt.max}</span>
                      </div>
                    </div>
                  `).join('')}
                </div>
              </section>

              <!-- 【判分层】8. 最终得分及扣分原因 + 人工直接改分 -->
              <section class="sep-section grade-layer">
                <div class="sep-title">
                  <span><span class="sep-index-badge">判分层 ⑧</span>最终得分及扣分原因</span>
                  ${activeItem.manualModified ? '<span class="src-tag manual">人工已核定分数</span>' : ''}
                </div>

                <div class="final-score-bar">
                  <div style="display:flex;align-items:center;gap:6px;">
                    <strong style="font-size:13px;">核定得分：</strong>
                    <input type="number" id="revDirectScoreInput" min="0" max="${activeItem.max}" step="1" value="${activeItem.score}"
                           style="width:66px;font:700 18px var(--font-mono);color:#1d4ed8;padding:4px 7px;">
                    <span style="font-weight:700;color:#475569;">/ ${activeItem.max} 分</span>
                  </div>
                  <div class="quick-score-pills" aria-label="快捷赋分按钮">
                    ${Array.from({ length: Math.min(activeItem.max + 1, 7) }, (_, val) => `
                      <button type="button" class="btn-quick-score ${activeItem.score === val ? 'active' : ''}" data-sval="${val}">${val}分</button>
                    `).join('')}
                  </div>
                </div>

                <label style="display:block;font-size:12px;font-weight:600;color:#334155;margin:7px 0 3px;">扣分原因与复核备注：</label>
                <textarea id="revDeductionInput" rows="2" style="width:100%;font:inherit;font-size:12px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;">${escapeHtml(activeItem.deductionReasons)}</textarea>
              </section>
            </div>

            <div class="rev-detail-footer">
              <button type="button" id="btnPrevReviewItem" style="font-size:12.5px;">← 上一题</button>
              <button type="button" id="btnConfirmAndNextReview" class="btn-chem-success" style="flex:1;padding:8px 12px;font-size:13.5px;">
                ✓ 确认核定 (${activeItem.score}分) 并进入下一道待复核题
              </button>
            </div>
          ` : '<div style="padding:24px;text-align:center;color:#64748b;">当前无选中复核项</div>'}
        </div>
      </section>
    `;

    bindReviewEvents(container, filtered, activeItem);
    if (activeItem) {
      loadActiveImagesIntoStage(container, activeItem);
    }
  }

  async function loadActiveImagesIntoStage(container, item) {
    if (state.imageStage === 'triple') {
      const imgO = container.querySelector('#tripleImgOrig');
      const imgA = container.querySelector('#tripleImgAligned');
      const imgC = container.querySelector('#tripleImgCrop');
      const [uO, uA, uC] = await Promise.all([
        resolveStageImageUrl(item, 'original'),
        resolveStageImageUrl(item, 'aligned'),
        resolveStageImageUrl(item, 'cropped')
      ]);
      if (imgO) imgO.src = uO;
      if (imgA) imgA.src = uA;
      if (imgC) imgC.src = uC;
    } else {
      const singleImg = container.querySelector('#revSingleStageImg');
      if (singleImg) {
        singleImg.src = await resolveStageImageUrl(item, state.imageStage);
      }
    }
  }

  function applyPanZoomTransform() {
    const layer = document.getElementById('revPanLayer');
    const pct = document.getElementById('revZoomPct');
    if (layer) {
      layer.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
    }
    if (pct) {
      pct.textContent = Math.round(state.zoom * 100) + '%';
    }
  }

  function bindReviewEvents(container, filtered, activeItem) {
    // 数据源切换 (Mock vs 本机真实)
    container.querySelectorAll('[data-src]').forEach(btn => {
      btn.onclick = () => {
        state.dataSource = btn.dataset.src;
        state.focusQuestionId = 'ALL';
        state.zoom = 1; state.panX = 0; state.panY = 0;
        renderReviewWorkspace();
      };
    });

    // 复核组织模式切换（按题号集中复核 vs 按学生顺序）
    container.querySelectorAll('[data-gmode]').forEach(btn => {
      btn.onclick = () => {
        state.groupMode = btn.dataset.gmode;
        renderReviewWorkspace();
      };
    });

    // 按题号集中复核芯片点击
    container.querySelectorAll('[data-fq]').forEach(btn => {
      btn.onclick = () => {
        state.focusQuestionId = btn.dataset.fq === 'ALL' ? 'ALL' : Number(btn.dataset.fq);
        renderReviewWorkspace();
      };
    });

    // 状态过滤与学号搜索
    const stFilter = container.querySelector('#revStatusFilter');
    if (stFilter) {
      stFilter.onchange = () => { state.statusFilter = stFilter.value; renderReviewWorkspace(); };
    }
    const searchInp = container.querySelector('#revStudentSearch');
    if (searchInp) {
      searchInp.oninput = () => {
        state.searchStudent = searchInp.value;
        renderReviewWorkspace();
        const nextInp = document.getElementById('revStudentSearch');
        if (nextInp) {
          nextInp.focus();
          nextInp.setSelectionRange(nextInp.value.length, nextInp.value.length);
        }
      };
    }

    // 左侧列表选卡
    container.querySelectorAll('.rev-queue-card').forEach(card => {
      const pick = () => {
        state.selectedReviewId = card.dataset.rid;
        state.zoom = 1; state.panX = 0; state.panY = 0;
        renderReviewWorkspace();
      };
      card.onclick = pick;
      card.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
    });

    // 图像阶段切换（原图 / 矫正图 / 切割图 / 三图同屏对比）
    container.querySelectorAll('[data-istage]').forEach(btn => {
      btn.onclick = () => {
        state.imageStage = btn.dataset.istage;
        state.zoom = 1; state.panX = 0; state.panY = 0;
        renderReviewWorkspace();
      };
    });

    // 三图同屏模式下点击任意一张子图进入单图缩放
    container.querySelectorAll('[data-jumpstage]').forEach(img => {
      img.onclick = () => {
        state.imageStage = img.dataset.jumpstage;
        state.zoom = 1.25; state.panX = 0; state.panY = 0;
        renderReviewWorkspace();
      };
    });

    // 图片放大、缩小、复位、滚轮缩放、鼠标拖动平移
    container.querySelector('#btnRevZoomIn')?.addEventListener('click', () => {
      state.zoom = Math.min(6, Number((state.zoom * 1.25).toFixed(2)));
      applyPanZoomTransform();
    });
    container.querySelector('#btnRevZoomOut')?.addEventListener('click', () => {
      state.zoom = Math.max(0.4, Number((state.zoom / 1.25).toFixed(2)));
      applyPanZoomTransform();
    });
    container.querySelector('#btnRevZoomReset')?.addEventListener('click', () => {
      state.zoom = 1; state.panX = 0; state.panY = 0;
      applyPanZoomTransform();
    });

    const viewport = container.querySelector('#revCanvasViewport');
    if (viewport) {
      viewport.onwheel = e => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.15 : (1 / 1.15);
        state.zoom = Math.max(0.4, Math.min(6, Number((state.zoom * factor).toFixed(2))));
        applyPanZoomTransform();
      };
      viewport.onmousedown = e => {
        if (e.button !== 0) return;
        state.isDragging = true;
        state.dragStartX = e.clientX - state.panX;
        state.dragStartY = e.clientY - state.panY;
        viewport.classList.add('dragging');
      };
      window.onmousemove = e => {
        if (!state.isDragging) return;
        state.panX = e.clientX - state.dragStartX;
        state.panY = e.clientY - state.dragStartY;
        applyPanZoomTransform();
      };
      window.onmouseup = () => {
        if (state.isDragging) {
          state.isDragging = false;
          viewport.classList.remove('dragging');
        }
      };
    }

    if (!activeItem) return;

    // 多轮识别显隐与一键采纳某轮结果
    container.querySelector('#btnToggleOcrRounds')?.addEventListener('click', () => {
      state.showRounds = !state.showRounds;
      renderReviewWorkspace();
    });

    container.querySelectorAll('.btn-use-round').forEach(btn => {
      btn.onclick = () => {
        const att = activeItem.attempts[Number(btn.dataset.ridx)];
        if (!att) return;
        activeItem.recognizedAnswer = att.answer;
        activeItem.ocrModifiedByTeacher = true;
        renderReviewWorkspace();
        notify(`已载入「${att.phase}」的识别文本，可点击“根据修改后的答案重新判分”更新得分`);
      };
    });

    // 修改 AI 识别出的答案 + 化学符号快捷插入
    const ocrInput = container.querySelector('#revRecognizedInput');
    if (ocrInput) {
      ocrInput.oninput = () => {
        activeItem.recognizedAnswer = ocrInput.value;
        activeItem.ocrModifiedByTeacher = true;
      };
    }
    container.querySelectorAll('#revChemSymBar .chem-sym-btn').forEach(btn => {
      btn.onclick = () => {
        if (!ocrInput) return;
        const sym = btn.dataset.sym;
        const st = ocrInput.selectionStart ?? ocrInput.value.length;
        const ed = ocrInput.selectionEnd ?? ocrInput.value.length;
        ocrInput.value = ocrInput.value.slice(0, st) + sym + ocrInput.value.slice(ed);
        activeItem.recognizedAnswer = ocrInput.value;
        activeItem.ocrModifiedByTeacher = true;
        ocrInput.focus();
        ocrInput.setSelectionRange(st + sym.length, st + sym.length);
      };
    });

    // 根据修改后的答案重新判分 (调用独立 Mock 语义重判逻辑 + 结合当前评分标准)
    container.querySelector('#btnRegradeModifiedAnswer')?.addEventListener('click', () => {
      const chap = (typeof chapters !== 'undefined' ? chapters.find(c => c.id === activeItem.chapterId) : null)
        || (typeof chapter !== 'undefined' ? chapter : null);
      const qRubric = chap ? RubricSvc.getChapterRubric(chap)?.questions?.find(q => q.id === activeItem.questionId) : null;

      const res = Mock.mockRegradeQuestion(activeItem, activeItem.recognizedAnswer, qRubric);
      activeItem.score = res.score;
      activeItem.pointScores = res.pointScores;
      activeItem.deductionReasons = `[修改答案重判 · Mock] ${res.deductionReasons}`;
      activeItem.feedbackNote = res.feedbackNote;
      TokenSvc.recordMockUsage(res.simulatedUsage, `${activeItem.studentCode} · Q${activeItem.questionId} 改答案重新判分 [Mock]`);

      renderReviewWorkspace();
      notify(`✓ [Mock 重新判分完成] ${activeItem.studentCode} 第 ${activeItem.questionId} 题新评得分：${res.score}/${res.max} 分`);
    });

    // 各采分点分值微调联动总分
    container.querySelectorAll('.rev-pt-score-inp').forEach(inp => {
      inp.onchange = () => {
        const idx = Number(inp.dataset.pidx);
        const pt = activeItem.pointScores[idx];
        if (!pt) return;
        const val = Math.max(0, Math.min(pt.max, Number(inp.value) || 0));
        pt.score = val;
        pt.status = val >= pt.max ? 'hit' : (val > 0 ? 'partial' : 'miss');
        const newSum = Math.min(activeItem.max, Math.round(activeItem.pointScores.reduce((s, p) => s + p.score, 0)));
        activeItem.score = newSum;
        activeItem.manualModified = true;
        renderReviewWorkspace();
      };
    });

    // 人工直接修改分数（数值输入 + 快捷按钮）
    const scoreInp = container.querySelector('#revDirectScoreInput');
    if (scoreInp) {
      scoreInp.onchange = () => {
        const val = Number(scoreInp.value);
        if (!Number.isFinite(val) || val < 0 || val > activeItem.max) {
          return notify(`请输入 0 至 ${activeItem.max} 之间的合法分数`, true);
        }
        activeItem.score = Math.round(val);
        activeItem.manualModified = true;
        renderReviewWorkspace();
      };
    }

    container.querySelectorAll('.btn-quick-score').forEach(btn => {
      btn.onclick = () => {
        activeItem.score = Number(btn.dataset.sval);
        activeItem.manualModified = true;
        renderReviewWorkspace();
      };
    });

    const dedInp = container.querySelector('#revDeductionInput');
    if (dedInp) {
      dedInp.oninput = () => {
        activeItem.deductionReasons = dedInp.value;
      };
    }

    // 上一题
    container.querySelector('#btnPrevReviewItem')?.addEventListener('click', () => {
      const idx = filtered.findIndex(x => x.reviewId === activeItem.reviewId);
      if (idx > 0) {
        state.selectedReviewId = filtered[idx - 1].reviewId;
        state.zoom = 1; state.panX = 0; state.panY = 0;
        renderReviewWorkspace();
      }
    });

    // 确认并进入下一道待复核题（支持本机真实文件持久化！）
    container.querySelector('#btnConfirmAndNextReview')?.addEventListener('click', async () => {
      const curIdxInFiltered = filtered.findIndex(x => x.reviewId === activeItem.reviewId);

      // 若为本机真实批次，同步写回学生目录 章节评阅.json
      if (!activeItem.isMock && activeItem.dirHandle && activeItem.rawRecord) {
        try {
          const m = activeItem.rawRecord.marks[activeItem.markIndex];
          if (m) {
            m.answer = activeItem.recognizedAnswer;
            m.score = activeItem.score;
            m.note = activeItem.deductionReasons;
            m.review = false;
            m.manual = true;
            await saveResult(activeItem.dirHandle, activeItem.rawRecord);
          }
        } catch (err) {
          return notify('写入本机评阅文件失败：' + err.message, true);
        }
      }

      activeItem.status = 'reviewed';
      activeItem.manualModified = true;
      activeItem.triggerReason = `✓ 教师已核定 ${activeItem.score}/${activeItem.max} 分`;

      // 查找下一道待复核题（优先同当前过滤队列向后找，若按题号集中复核当前题已清空则自动提示并切下一题）
      const pool = getActivePool();
      const nextList = getFilteredList();
      let nextTarget = null;

      if (state.statusFilter === 'pending') {
        nextTarget = nextList[Math.min(curIdxInFiltered, Math.max(0, nextList.length - 1))] || null;
      } else {
        nextTarget = nextList.slice(curIdxInFiltered + 1).find(x => x.status === 'pending')
          || nextList.find(x => x.status === 'pending')
          || nextList[curIdxInFiltered + 1]
          || null;
      }

      // 若按某单题号集中复核已经全部完成，自动跳转到下一个仍有待复核的题号
      if (!nextTarget && state.groupMode === 'by_question' && state.focusQuestionId !== 'ALL') {
        const finishedQ = state.focusQuestionId;
        const anyRemaining = pool.find(x => x.status === 'pending');
        if (anyRemaining) {
          state.focusQuestionId = anyRemaining.questionId;
          state.selectedReviewId = anyRemaining.reviewId;
          state.zoom = 1; state.panX = 0; state.panY = 0;
          updateSidebarReviewBadge();
          renderReviewWorkspace();
          notify(`✓ 第 ${finishedQ} 题已全部集中复核完毕！自动切入第 ${anyRemaining.questionId} 题待复核队列`);
          return;
        }
      }

      if (nextTarget) {
        state.selectedReviewId = nextTarget.reviewId;
      }
      state.zoom = 1; state.panX = 0; state.panY = 0;
      updateSidebarReviewBadge();
      renderReviewWorkspace();

      const rem = pool.filter(x => x.status === 'pending').length;
      notify(rem > 0
        ? `✓ 已确认 ${activeItem.studentCode} 第 ${activeItem.questionId} 题 (${activeItem.score}分) · 剩余待复核 ${rem} 题`
        : `🎉 已确认 ${activeItem.studentCode} 第 ${activeItem.questionId} 题 · 当前队列全部待复核题目已处理完毕！`);
    });
  }

  // 允许从外部（例如成绩明细页）直接定位打开三栏复核与分离对比
  function openQuestionInReview(sourceMode, studentNum, questionId) {
    state.dataSource = sourceMode;
    state.focusQuestionId = 'ALL';
    state.statusFilter = 'all';
    const pool = sourceMode === 'real' ? realQueue : mockQueue;
    const hit = pool.find(x => x.studentNumber === studentNum && x.questionId === questionId) || pool[0];
    if (hit) state.selectedReviewId = hit.reviewId;
    if (typeof route === 'function') route('review');
  }

  window.ReviewWorkbenchView = {
    render: renderReviewWorkspace,
    updateBadge: updateSidebarReviewBadge,
    openQuestionInReview
  };
})(window);
