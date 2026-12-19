/**
 * Token 用量分项统计与可配置模型价格计算服务
 * 支持：
 * 1. 严格区分 6 大阶段：教材解析、评分标准生成、图片识别、AI语义判分、二次复核、学生简评
 * 2. 真实会话记录（ledger / 本机评阅 JSON）与 Mock 演示记录严格分离，绝不混淆真实 #totals 首项输出
 * 3. 模型单价完全支持用户配置与预设切换，绝不写死，且不存储任何 API Key
 */
(function (window) {
  'use strict';

  const STORAGE_KEY_PRICING = 'cm1000_model_pricing_config_v1';

  const PHASE_CATEGORIES = [
    { id: '教材解析',     icon: '📘', desc: 'Word/PDF章节排版与题号结构解析' },
    { id: '评分标准生成', icon: '✎',  desc: '整章或单题采分点与化学规则生成' },
    { id: '图片识别',     icon: '🔍', desc: '手写化学式、角标与补写独立盲识转录' },
    { id: 'AI语义判分',   icon: '⚖',  desc: '对照采分点、等价表达与扣分条件赋分' },
    { id: '二次复核',     icon: '↻',  desc: '多轮分歧整页复评及修改答案后重判' },
    { id: '学生简评',     icon: '💬', desc: '逐题错因诊断反馈与订正建议生成' }
  ];

  // 参考价格预设（用户可任意修改单价并持久化到本地配置，不写死）
  const PRICING_PRESETS = {
    deepseek_default: {
      presetId: 'deepseek_default',
      name: 'DeepSeek (V3 / Flash 参考价)',
      currency: '¥',
      unitLabel: '百万 Tokens',
      inputPricePerM: 2.0,       // 常规输入（缓存未命中）元 / 1M tokens
      cachedInputPricePerM: 0.5, // 缓存命中输入 元 / 1M tokens
      outputPricePerM: 8.0       // 输出 元 / 1M tokens
    },
    gemini_flash: {
      presetId: 'gemini_flash',
      name: 'Gemini Flash (折算人民币参考)',
      currency: '¥',
      unitLabel: '百万 Tokens',
      inputPricePerM: 0.75,
      cachedInputPricePerM: 0.19,
      outputPricePerM: 3.0
    },
    custom: {
      presetId: 'custom',
      name: '教师自定义模型单价',
      currency: '¥',
      unitLabel: '百万 Tokens',
      inputPricePerM: 1.5,
      cachedInputPricePerM: 0.4,
      outputPricePerM: 6.0
    }
  };

  let currentPricing = loadPricingConfig();
  const mockActionRecords = []; // 本次会话中用户在前端点击 Mock 生成/Mock 重判产生的模拟记录

  function loadPricingConfig() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY_PRICING);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          Number.isFinite(Number(parsed.inputPricePerM)) &&
          Number.isFinite(Number(parsed.cachedInputPricePerM)) &&
          Number.isFinite(Number(parsed.outputPricePerM))
        ) {
          return {
            presetId: parsed.presetId || 'custom',
            name: String(parsed.name || '自定义模型单价'),
            currency: parsed.currency === '$' ? '$' : '¥',
            unitLabel: '百万 Tokens',
            inputPricePerM: Math.max(0, Number(parsed.inputPricePerM)),
            cachedInputPricePerM: Math.max(0, Number(parsed.cachedInputPricePerM)),
            outputPricePerM: Math.max(0, Number(parsed.outputPricePerM))
          };
        }
      }
    } catch (_) {}
    return structuredClone(PRICING_PRESETS.deepseek_default);
  }

  function savePricingConfig(nextConfig) {
    currentPricing = {
      presetId: nextConfig.presetId || 'custom',
      name: String(nextConfig.name || '自定义模型单价'),
      currency: nextConfig.currency === '$' ? '$' : '¥',
      unitLabel: '百万 Tokens',
      inputPricePerM: Math.max(0, Number(nextConfig.inputPricePerM) || 0),
      cachedInputPricePerM: Math.max(0, Number(nextConfig.cachedInputPricePerM) || 0),
      outputPricePerM: Math.max(0, Number(nextConfig.outputPricePerM) || 0)
    };
    try {
      window.localStorage.setItem(STORAGE_KEY_PRICING, JSON.stringify(currentPricing));
    } catch (_) {}
    return currentPricing;
  }

  function applyPricingPreset(presetId) {
    const base = PRICING_PRESETS[presetId] || PRICING_PRESETS.deepseek_default;
    return savePricingConfig(structuredClone(base));
  }

  function getPricingConfig() {
    return structuredClone(currentPricing);
  }

  // 将真实后端或 Mock 返回的 phase 名称归类到 6 大标准阶段
  function classifyPhase(record) {
    if (record.phaseCategory && PHASE_CATEGORIES.some(c => c.id === record.phaseCategory)) {
      return record.phaseCategory;
    }
    const p = String(record.phase || '');
    if (record.drafting || /生成|标准|约束|rubric|suggest/i.test(p)) return '评分标准生成';
    if (/解析|教材|parse|catalog/i.test(p)) return '教材解析';
    if (/独立识别|识别|转录|ocr/i.test(p) && !/评分/.test(p)) return '图片识别';
    if (/复评|复核|重判|二次/i.test(p)) return '二次复核';
    if (/简评|评语|反馈|feedback/i.test(p)) return '学生简评';
    return 'AI语义判分';
  }

  function recordMockUsage(usageObj, label) {
    if (!usageObj) return;
    mockActionRecords.push({
      ...usageObj,
      phaseCategory: classifyPhase(usageObj),
      label: label || 'Mock 模拟请求',
      isMock: true,
      timestamp: new Date().toLocaleTimeString('zh-CN', { hour12: false })
    });
    window.dispatchEvent(new CustomEvent('cm1000:token-updated'));
  }

  function calculateCost(inputTokens, outputTokens, cachedTokens, pricing = currentPricing) {
    const inp = Math.max(0, Number(inputTokens) || 0);
    const hit = Math.min(inp, Math.max(0, Number(cachedTokens) || 0));
    const miss = Math.max(0, inp - hit);
    const out = Math.max(0, Number(outputTokens) || 0);

    const cost =
      (miss / 1_000_000) * pricing.inputPricePerM +
      (hit / 1_000_000) * pricing.cachedInputPricePerM +
      (out / 1_000_000) * pricing.outputPricePerM;
    return cost;
  }

  /**
   * 聚合统计
   * @param {'real' | 'mock_batch'} viewMode
   */
  function getAggregatedMetrics(viewMode = 'real') {
    const targetBatchStudents = (typeof limit === 'number' && limit > 0) ? limit : 200;
    const pricing = getPricingConfig();

    let rows = [];
    let gradedStudentsCount = 0;
    let isMockView = viewMode === 'mock_batch';

    if (!isMockView) {
      // 真实本次打开软件会话记录（来自 policy.js 全局 ledger）
      const realLedger = (typeof ledger !== 'undefined' && Array.isArray(ledger)) ? ledger : [];
      rows = realLedger.map(r => ({
        phaseCategory: classifyPhase(r),
        phase: r.phase || '请求',
        tokens: Number.isFinite(r.tokens) ? r.tokens : ((Number(r.input) || 0) + (Number(r.output) || 0)),
        input: Number(r.input) || 0,
        output: Number(r.output) || 0,
        cached: Number(r.cached) || 0,
        calls: 1,
        isMock: false
      }));
      // 根据 label 中包含 S001 等唯一学生号统计本次真实已评学生数
      const stuSet = new Set();
      for (const r of realLedger) {
        const m = /\bS(\d{3,})\b/.exec(String(r.label || ''));
        if (m) stuSet.add(m[1]);
      }
      if (stuSet.size > 0) {
        gradedStudentsCount = stuSet.size;
      } else if (realLedger.some(r => !r.drafting)) {
        gradedStudentsCount = realLedger.filter(r => !r.drafting).length;
      }
    } else {
      // Mock 200人批次演示数据 + 本次交互触发的 Mock 操作记录
      const dataset = window.ChemistryMockService.createMockBatchTokenDataset();
      gradedStudentsCount = dataset.gradedStudents;
      rows = [
        ...dataset.records,
        ...mockActionRecords.map(r => ({
          phaseCategory: classifyPhase(r),
          phase: r.phase || 'Mock 操作',
          tokens: Number(r.tokens) || 0,
          input: Number(r.input) || 0,
          output: Number(r.output) || 0,
          cached: Number(r.cached) || 0,
          calls: 1,
          isMock: true
        }))
      ];
    }

    const byCategory = new Map();
    for (const cat of PHASE_CATEGORIES) {
      byCategory.set(cat.id, {
        ...cat,
        tokens: 0,
        input: 0,
        output: 0,
        cached: 0,
        calls: 0,
        cost: 0
      });
    }

    let totalTokens = 0;
    let totalInput = 0;
    let totalOutput = 0;
    let totalCached = 0;
    let totalCalls = 0;

    for (const r of rows) {
      const cat = byCategory.get(r.phaseCategory) || byCategory.get('AI语义判分');
      cat.tokens += r.tokens;
      cat.input += r.input;
      cat.output += r.output;
      cat.cached += r.cached;
      cat.calls += r.calls || 1;

      totalTokens += r.tokens;
      totalInput += r.input;
      totalOutput += r.output;
      totalCached += r.cached;
      totalCalls += r.calls || 1;
    }

    for (const cat of byCategory.values()) {
      cat.cost = calculateCost(cat.input, cat.output, cat.cached, pricing);
      cat.sharePct = totalTokens > 0 ? Math.round((cat.tokens / totalTokens) * 1000) / 10 : 0;
    }

    const totalCost = calculateCost(totalInput, totalOutput, totalCached, pricing);
    const cacheHitPct = totalInput > 0 ? Math.round((totalCached / totalInput) * 1000) / 10 : 0;

    // 计算平均每名学生消耗（排除一次性固定开销“教材解析”与“评分标准生成”来预测剩余学生增量更科学，同时也提供总摊销）
    const perStudentVariableTokens = ['图片识别', 'AI语义判分', '二次复核', '学生简评']
      .reduce((acc, id) => acc + byCategory.get(id).tokens, 0);
    const perStudentVariableCost = ['图片识别', 'AI语义判分', '二次复核', '学生简评']
      .reduce((acc, id) => acc + byCategory.get(id).cost, 0);

    const avgTokensPerStudent = gradedStudentsCount > 0
      ? Math.round(totalTokens / gradedStudentsCount)
      : 0;
    const avgCostPerStudent = gradedStudentsCount > 0
      ? totalCost / gradedStudentsCount
      : 0;

    const unitRemainingTokens = gradedStudentsCount > 0
      ? Math.round((perStudentVariableTokens || totalTokens) / gradedStudentsCount)
      : 0;
    const unitRemainingCost = gradedStudentsCount > 0
      ? (perStudentVariableCost || totalCost) / gradedStudentsCount
      : 0;

    const effectiveTotalStudents = isMockView ? Math.max(targetBatchStudents, 200) : targetBatchStudents;
    const remainingStudents = Math.max(0, effectiveTotalStudents - gradedStudentsCount);
    const estimatedRemainingTokens = remainingStudents * unitRemainingTokens;
    const estimatedRemainingCost = remainingStudents * unitRemainingCost;

    return {
      isMockView,
      pricing,
      totalTokens,
      totalInput,
      totalOutput,
      totalCached,
      cacheHitPct,
      totalCalls,
      totalCost,
      batchTotalStudents: effectiveTotalStudents,
      gradedStudentsCount,
      remainingStudents,
      avgTokensPerStudent,
      avgCostPerStudent,
      estimatedRemainingTokens,
      estimatedRemainingCost,
      mockActionCount: mockActionRecords.length,
      mockActionRecords: [...mockActionRecords],
      categories: [...byCategory.values()]
    };
  }

  window.TokenMeterService = {
    PHASE_CATEGORIES,
    PRICING_PRESETS,
    getPricingConfig,
    savePricingConfig,
    applyPricingPreset,
    classifyPhase,
    recordMockUsage,
    calculateCost,
    getAggregatedMetrics
  };
})(window);
