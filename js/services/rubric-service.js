/**
 * 评分标准管理服务层（真实 /policy 数据与结构化采分点扩展双向桥接）
 * 约束：不保存任何 API 密钥；明确区分真实本机已存字段与前端 Mock 扩展字段。
 */
(function (window) {
  'use strict';

  const Mock = window.ChemistryMockService;
  const chapterRubricMap = new Map();

  function getTextbookMeta() {
    const lib = window.libraryData || { version: 'offline', chapters: [] };
    return {
      textbookName: '2026 级高一上 · 化学校本教材',
      version: lib.version,
      isRealCatalog: !!window.libraryData
    };
  }

  function createDefaultChapterRubric(chapterObj, existingPolicy) {
    const totalCount = chapterObj.questions.length;
    const questions = chapterObj.questions.map((q, idx) => {
      const base = Mock.buildDefaultQuestionRubric(chapterObj, q, idx, totalCount);
      // 若已有真实 /policy 规则覆盖过该题，优先合并真实 max 与 rule
      const savedQ = existingPolicy?.rules?.find(r => r.id === q.id);
      if (savedQ && (savedQ.max !== q.max || savedQ.rule !== q.rule)) {
        base.max = savedQ.max;
        base.referenceAnswer = savedQ.rule;
        base.points = [{ id: 'P1', desc: savedQ.rule, score: savedQ.max }];
        base.source = '本机已存设置 (真实)';
        base.sourceKind = 'real_policy';
        base.confirmed = true;
      }
      return base;
    });

    return {
      chapterId: chapterObj.id,
      chapterCode: chapterObj.code,
      chapterTitle: chapterObj.title,
      pages: [...chapterObj.pages],
      scoringMode: 'smart', // 默认：智能模式
      globalOcrRules: existingPolicy?.guidance || Mock.DEFAULT_GLOBAL_OCR_RULES,
      chemistryRules: Mock.DEFAULT_CHEMISTRY_RULES,
      typeRules: structuredClone(Mock.DEFAULT_TYPE_RULES),
      questions,
      dirty: false,
      lastSavedAt: null,
      syncStatus: existingPolicy?.rules ? 'real_loaded' : 'default'
    };
  }

  function getChapterRubric(chapterObj) {
    if (!chapterObj) return null;
    if (!chapterRubricMap.has(chapterObj.id)) {
      const cachedPolicy = (typeof policyCache !== 'undefined') ? policyCache.get(chapterObj.id) : null;
      chapterRubricMap.set(chapterObj.id, createDefaultChapterRubric(chapterObj, cachedPolicy));
    }
    return chapterRubricMap.get(chapterObj.id);
  }

  function resetChapterRubric(chapterObj) {
    const fresh = createDefaultChapterRubric(chapterObj, null);
    fresh.dirty = true;
    fresh.syncStatus = 'reset_unsaved';
    chapterRubricMap.set(chapterObj.id, fresh);
    return fresh;
  }

  function checkQuestionPoints(q) {
    const points = Array.isArray(q.points) ? q.points : [];
    const sum = points.reduce((acc, p) => acc + (Number(p.score) || 0), 0);
    const max = Number(q.max) || 0;
    return {
      sum,
      max,
      diff: sum - max,
      valid: points.length > 0 && Number.isInteger(max) && max >= 1 && max <= 100 && Math.abs(sum - max) < 1e-6
    };
  }

  function computeChapterSummary(rubric) {
    if (!rubric) return { questionCount: 0, totalScore: 0, confirmedCount: 0, customCount: 0, invalidPointsCount: 0 };
    let totalScore = 0;
    let confirmedCount = 0;
    let customCount = 0;
    let invalidPointsCount = 0;
    for (const q of rubric.questions) {
      totalScore += Number(q.max) || 0;
      if (q.confirmed) confirmedCount++;
      if (q.useCustomRule) customCount++;
      if (!checkQuestionPoints(q).valid) invalidPointsCount++;
    }
    return {
      questionCount: rubric.questions.length,
      totalScore,
      confirmedCount,
      customCount,
      invalidPointsCount
    };
  }

  // 将结构化评分标准编译为现有 Python 后端 /policy 与 /grade 兼容的紧凑文本格式
  function compileToLegacyPolicy(rubric) {
    const modeObj = Mock.SCORING_MODES.find(m => m.id === rubric.scoringMode) || Mock.SCORING_MODES[1];
    const combinedGuidance = [
      `【评分模式：${modeObj.name}】`,
      `【全局识别规则】${rubric.globalOcrRules.trim()}`,
      `【化学学科规则】${rubric.chemistryRules.trim()}`
    ].join('\n').slice(0, 3950);

    const compiledRules = rubric.questions.map(q => {
      const ptsText = q.points.map((p, idx) => `(${idx + 1})${p.desc}[${p.score}分]`).join('；');
      const typeRule = rubric.typeRules[q.type] || '';
      const segments = [
        `[${q.type}] 参考答案：${q.referenceAnswer}`,
        `采分点：${ptsText}`
      ];
      if (q.useCustomRule) {
        if (q.equivalents) segments.push(`等价表达：${q.equivalents}`);
        if (q.rejectConditions) segments.push(`不得分：${q.rejectConditions}`);
        if (q.ocrConstraints) segments.push(`识别约束：${q.ocrConstraints}`);
        if (q.reviewTriggers) segments.push(`复核条件：${q.reviewTriggers}`);
      } else if (typeRule) {
        segments.push(`通用规则：${typeRule}`);
      }
      return {
        id: q.id,
        page: q.page,
        y: q.y,
        max: Math.max(1, Math.min(100, Math.round(Number(q.max) || 1))),
        rule: segments.join(' ｜ ')
      };
    });

    return {
      guidance: combinedGuidance,
      rules: compiledRules
    };
  }

  // 同步到现有真实全局 policy（#guidance, rules, drawRules, /policy）
  async function saveChapterRubric(chapterObj) {
    const rubric = getChapterRubric(chapterObj);
    const summary = computeChapterSummary(rubric);
    if (summary.invalidPointsCount > 0) {
      throw new Error(`存在 ${summary.invalidPointsCount} 道题的采分点分值之和不等于题目满分，请先修正分值。`);
    }

    const legacy = compileToLegacyPolicy(rubric);

    // 同步更新原页面真实状态（保证切回“AI 批改任务”时完全一致）
    if (typeof applySettings === 'function') {
      applySettings(legacy, '已同步评分标准管理设置');
    }

    let persistedToBackend = false;
    if (location.protocol !== 'file:' && typeof post === 'function') {
      try {
        await post('/policy', {
          chapter: chapterObj.id,
          version: window.libraryData?.version,
          guidance: legacy.guidance,
          rules: legacy.rules
        });
        persistedToBackend = true;
        if (typeof policyCache !== 'undefined') {
          policyCache.set(chapterObj.id, {
            chapter: chapterObj.id,
            version: window.libraryData?.version,
            ...legacy,
            state: '已保存到本机'
          });
        }
        const st = document.getElementById('policyState');
        if (st) st.textContent = '已保存到本机';
      } catch (_) {
        persistedToBackend = false;
      }
    }

    rubric.dirty = false;
    rubric.lastSavedAt = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    rubric.syncStatus = persistedToBackend ? 'saved_backend_and_session' : 'saved_session_only';
    return { persistedToBackend, savedAt: rubric.lastSavedAt };
  }

  // 导出 JSON（绝不包含任何密钥）
  function exportRubricJSON(chapterObj) {
    const rubric = getChapterRubric(chapterObj);
    const meta = getTextbookMeta();
    return JSON.stringify({
      schemaVersion: 'cm1000-chemistry-rubric-v2',
      exportedAt: new Date().toISOString(),
      textbook: meta.textbookName,
      version: meta.version,
      chapter: {
        id: rubric.chapterId,
        code: rubric.chapterCode,
        title: rubric.chapterTitle,
        pages: rubric.pages
      },
      scoringMode: rubric.scoringMode,
      globalOcrRules: rubric.globalOcrRules,
      chemistryRules: rubric.chemistryRules,
      typeRules: rubric.typeRules,
      questions: rubric.questions
    }, null, 2);
  }

  // 导入 JSON 并校验题号与采分点结构
  function importRubricJSON(chapterObj, jsonText) {
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch (_) {
      throw new Error('JSON 文件格式解析失败，请检查文件内容。');
    }
    if (!parsed || !Array.isArray(parsed.questions)) {
      throw new Error('缺少 questions 数组，不是有效的评分标准文件。');
    }

    const current = getChapterRubric(chapterObj);
    const incomingById = new Map(parsed.questions.map(q => [Number(q.id), q]));
    let matched = 0;

    for (const q of current.questions) {
      const inc = incomingById.get(q.id);
      if (!inc) continue;
      matched++;
      if (Mock.QUESTION_TYPES.includes(inc.type)) q.type = inc.type;
      if (Number.isInteger(Number(inc.max)) && Number(inc.max) >= 1 && Number(inc.max) <= 100) {
        q.max = Number(inc.max);
      }
      q.useCustomRule = Boolean(inc.useCustomRule);
      q.confirmed = Boolean(inc.confirmed);
      if (typeof inc.referenceAnswer === 'string') q.referenceAnswer = inc.referenceAnswer;
      if (typeof inc.stemPreview === 'string' && inc.stemPreview.trim()) q.stemPreview = inc.stemPreview;
      if (Array.isArray(inc.points) && inc.points.length) {
        q.points = inc.points.map((p, idx) => ({
          id: p.id || ('P' + (idx + 1)),
          desc: String(p.desc || ''),
          score: Number(p.score) || 0
        }));
      }
      if (typeof inc.equivalents === 'string') q.equivalents = inc.equivalents;
      if (typeof inc.rejectConditions === 'string') q.rejectConditions = inc.rejectConditions;
      if (typeof inc.ocrConstraints === 'string') q.ocrConstraints = inc.ocrConstraints;
      if (typeof inc.reviewTriggers === 'string') q.reviewTriggers = inc.reviewTriggers;
      q.source = '外部导入';
      q.sourceKind = 'imported';
    }

    if (matched === 0) {
      throw new Error('导入文件中的题号与当前所选章节没有任何匹配项，请核对章节。');
    }

    if (parsed.scoringMode && Mock.SCORING_MODES.some(m => m.id === parsed.scoringMode)) {
      current.scoringMode = parsed.scoringMode;
    }
    if (typeof parsed.globalOcrRules === 'string') current.globalOcrRules = parsed.globalOcrRules;
    if (typeof parsed.chemistryRules === 'string') current.chemistryRules = parsed.chemistryRules;
    if (parsed.typeRules && typeof parsed.typeRules === 'object') {
      for (const t of Mock.QUESTION_TYPES) {
        if (typeof parsed.typeRules[t] === 'string') current.typeRules[t] = parsed.typeRules[t];
      }
    }
    current.dirty = true;
    current.syncStatus = 'imported_unsaved';
    return { matched, total: current.questions.length };
  }

  // 当真实 /policy 或“AI 批改任务”里的 #suggest 生成草稿更新后，同步刷新结构化缓存
  function syncFromLegacyRules(chapterObj, legacyGuidance, legacyRules, sourceLabel) {
    if (!chapterObj || !Array.isArray(legacyRules)) return;
    const rubric = getChapterRubric(chapterObj);
    if (typeof legacyGuidance === 'string' && legacyGuidance.trim()) {
      rubric.globalOcrRules = legacyGuidance.trim();
    }
    for (const r of legacyRules) {
      const target = rubric.questions.find(q => q.id === r.id);
      if (!target) continue;
      const sumBefore = target.points.reduce((s, p) => s + (Number(p.score) || 0), 0);
      target.max = r.max;
      if (target.points.length === 1 || sumBefore !== r.max) {
        target.points = [{ id: 'P1', desc: r.rule, score: r.max }];
      }
      target.legacyRule = r.rule;
      if (sourceLabel) {
        target.source = sourceLabel;
        target.sourceKind = 'real_policy';
      }
    }
  }

  window.RubricService = {
    getTextbookMeta,
    getChapterRubric,
    resetChapterRubric,
    checkQuestionPoints,
    computeChapterSummary,
    compileToLegacyPolicy,
    saveChapterRubric,
    exportRubricJSON,
    importRubricJSON,
    syncFromLegacyRules
  };
})(window);
