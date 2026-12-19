/**
 * CM1000 校本作业批改助手 - 前后端解耦服务层与硬件SDK适配器
 * 
 * 架构说明：
 * 1. CameraSDKAdapter    —— 预留本地 CM1000 高拍仪 C++/WebSocket/COM SDK 接口（支持真实 WebRTC 或高清仿真纸面生成）
 * 2. OpenCVPipelineService —— 预留后台异步图像畸变矫正、定位点检测、切题与清晰度/页码校验接口（绝不阻塞前台拍摄）
 * 3. DeepSeekGradingService —— 预留 DeepSeek API 异步批改队列、并发调度与 Token 计量接口
 * 4. StorageRepository    —— 预留本地 SQLite / IndexedDB 数据持久化接口
 * 
 * 安全约束：不包含任何真实 API Key，不使用任何真实学生姓名，全程采用匿名学生编号 (S001 - S200)。
 */

(function (window) {
  'use strict';

  // ==================== 1. 模拟数据生成器 ====================
  function createMockTextbooks() {
    return [
      {
        id: 'TB-2026-PHY-10',
        name: '高一物理《必修二·曲线运动与万有引力》校本课时练',
        subject: '物理',
        grade: '高一',
        chapter: '第4章 抛体运动与圆周运动综合 (P15 - P17)',
        pages: [15, 16, 17],
        questionCount: 8,
        totalScore: 100,
        anchorVersion: 'OpenCV-Aruco-v2.4',
        updatedAt: '2026-12-15 16:20',
        status: 'active',
        questions: [
          { qid: 'Q1', page: 15, type: '单选题', title: '1. 平抛运动初速度与落地速度方向夹角关系', fullScore: 6, avgScore: 5.4 },
          { qid: 'Q2', page: 15, type: '单选题', title: '2. 匀速圆周运动向心加速度矢量分析', fullScore: 6, avgScore: 5.1 },
          { qid: 'Q3', page: 15, type: '多选题', title: '3. 火车转弯临界速度与轨道倾角受力分析', fullScore: 8, avgScore: 5.8 },
          { qid: 'Q4', page: 16, type: '实验填空', title: '4. 频闪照片测定平抛初速度与当地重力加速度 g', fullScore: 16, avgScore: 12.6 },
          { qid: 'Q5', page: 16, type: '计算题', title: '5. 斜面平抛小球落点位移与最短距离极值推导', fullScore: 20, avgScore: 14.8 },
          { qid: 'Q6', page: 17, type: '计算题', title: '6. 竖直平面内轻杆与轻绳模型过最高点临界条件对比', fullScore: 22, avgScore: 15.2 },
          { qid: 'Q7', page: 17, type: '压轴综合', title: '7. 双星系统角速度演化与引力势能守恒推导', fullScore: 22, avgScore: 11.9 }
        ]
      },
      {
        id: 'TB-2026-MATH-11',
        name: '高二数学《选择性必修一·圆锥曲线》校本专题册',
        subject: '数学',
        grade: '高二',
        chapter: '专题09 椭圆与双曲线离心率及焦点三角形 (P29 - P31)',
        pages: [29, 30, 31],
        questionCount: 9,
        totalScore: 100,
        anchorVersion: 'OpenCV-Aruco-v2.4',
        updatedAt: '2026-12-12 09:40',
        status: 'ready',
        questions: []
      },
      {
        id: 'TB-2026-CHEM-12',
        name: '高三化学《一轮复习·化学反应原理》校本活页卷',
        subject: '化学',
        grade: '高三',
        chapter: '练习18 水溶液中的离子平衡与滴定曲线 (P41 - P42)',
        pages: [41, 42],
        questionCount: 6,
        totalScore: 100,
        anchorVersion: 'OpenCV-Aruco-v2.3',
        updatedAt: '2026-12-08 14:15',
        status: 'ready',
        questions: []
      }
    ];
  }

  // 生成模拟高拍仪纸质作业渲染 SVG DataURL（支持不同学生编号、页码、清晰/模糊/错页视觉效果）
  function generateWorksheetSVG(options) {
    const studentCode = options.studentCode || 'S143';
    const pageNo = options.pageNo || 15;
    const anomalyType = options.anomalyType || 'normal'; // normal | blur | wrong_page | skew
    const showAnnotations = !!options.showAnnotations;
    const textbookTitle = options.textbookTitle || '高一物理《必修二》校本课时练';

    const skewTransform = anomalyType === 'skew' ? 'rotate(-5.5 400 280)' : 'rotate(-0.4 400 280)';
    const blurFilter = anomalyType === 'blur' ? 'url(#motionBlur)' : 'none';
    const displayedPage = anomalyType === 'wrong_page' ? (pageNo + 4) : pageNo;

    // 模拟不同页码的手写公式与解答内容
    let handwritingBlocks = '';
    if (displayedPage % 3 === 0) { // P15
      handwritingBlocks = `
        <text x="115" y="168" fill="#1e293b" font-size="13" font-family="sans-serif" font-weight="600">一、选择题（本题共3小题，共20分）</text>
        <rect x="115" y="182" width="560" height="68" rx="4" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1"/>
        <text x="128" y="204" fill="#334155" font-size="12">1. 物体以初速度 v₀ 水平抛出，落地时速度方向与水平方向成 θ 角，则位移方向正切值 tan α = (   )</text>
        <text x="128" y="226" fill="#475569" font-size="12">A. tan θ        B. ½ tan θ        C. 2 tan θ        D. cot θ</text>
        <text x="615" y="208" fill="#1d4ed8" font-size="20" font-family="'Segoe Print', 'KaiTi', cursive" font-weight="bold">B</text>

        <rect x="115" y="264" width="560" height="68" rx="4" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1"/>
        <text x="128" y="286" fill="#334155" font-size="12">2. 关于匀速圆周运动的向心加速度 aₙ = v²/r = ω²r，下列说法正确的是 (   )</text>
        <text x="128" y="308" fill="#475569" font-size="12">A. aₙ 恒定不变    B. r 越大 aₙ 越小    C. 方向始终指向圆心    D. 改变线速度大小</text>
        <text x="615" y="290" fill="#1d4ed8" font-size="20" font-family="'Segoe Print', 'KaiTi', cursive" font-weight="bold">C</text>

        <rect x="115" y="346" width="560" height="92" rx="4" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1"/>
        <text x="128" y="368" fill="#334155" font-size="12">3. [多选] 铁路转弯处外轨高于内轨，倾角为 θ，设计临界速度 v₀ = √(gR tan θ)，当火车以 v &gt; v₀ 通过时 (   )</text>
        <text x="128" y="392" fill="#475569" font-size="12">A. 挤压外轨     B. 挤压内轨     C. 支持力大于 mg/cos θ     D. 合力水平指向弯道内侧</text>
        <text x="595" y="372" fill="#1d4ed8" font-size="19" font-family="'Segoe Print', 'KaiTi', cursive" font-weight="bold">A, C</text>
        <text x="135" y="424" fill="#1e40af" font-size="13" font-family="'KaiTi', cursive">手写演算：Fₙ sinθ + F_外 cosθ = mv²/R，v&gt;v₀ 时外轨有侧向弹力，漏选 D</text>
      `;
    } else if (displayedPage % 3 === 1) { // P16
      handwritingBlocks = `
        <text x="115" y="166" fill="#1e293b" font-size="13" font-weight="600">二、实验与计算题（本页共 36 分）</text>
        <rect x="115" y="178" width="560" height="98" rx="4" fill="#ffffff" stroke="#cbd5e1"/>
        <text x="126" y="198" fill="#334155" font-size="12">4. (16分) 频闪仪每隔 T = 0.05s 闪光一次，测得水平相邻间距 x = 15.0cm，竖直连续位移 y₁=11.2cm, y₂=13.7cm：</text>
        <text x="136" y="226" fill="#1e3a8a" font-size="15" font-family="'KaiTi', cursive">解：(1) 初速度 v₀ = x / T = 0.15 / 0.05 = 3.0 m/s</text>
        <text x="136" y="254" fill="#1e3a8a" font-size="15" font-family="'KaiTi', cursive">    (2) Δy = y₂ - y₁ = gT²  ⇒  g = 0.025 / (0.05)² = 10.0 m/s² (未保留三位有效数字)</text>

        <rect x="115" y="288" width="560" height="162" rx="4" fill="#ffffff" stroke="#cbd5e1"/>
        <text x="126" y="308" fill="#334155" font-size="12">5. (20分) 从倾角 θ = 37° 的斜面顶端以 v₀ = 10m/s 水平抛出小球，求小球离斜面的最大距离 H_max 及落回斜面时间 t。</text>
        <text x="136" y="338" fill="#1e3a8a" font-size="15" font-family="'KaiTi', cursive">解：将运动分解到沿斜面与垂直斜面方向：</text>
        <text x="136" y="365" fill="#1e3a8a" font-size="15" font-family="'KaiTi', cursive">v_y' = v₀ sin37° = 6 m/s，  a_y' = -g cos37° = -8 m/s²</text>
        <text x="136" y="392" fill="#1e3a8a" font-size="15" font-family="'KaiTi', cursive">当 v_y' = 0 时距离最大：H_max = (v₀ sin37°)² / (2g cos37°) = 36 / 16 = 2.25 m</text>
        <text x="136" y="420" fill="#1e3a8a" font-size="15" font-family="'KaiTi', cursive">落回斜面时 tan37° = ½gt / v₀  ⇒  t = 2v₀ tan37° / g = 2×10×0.75 / 10 = 1.5 s</text>
      `;
    } else { // P17
      handwritingBlocks = `
        <text x="115" y="166" fill="#1e293b" font-size="13" font-weight="600">三、综合解答题（本页共 44 分）</text>
        <rect x="115" y="178" width="560" height="132" rx="4" fill="#ffffff" stroke="#cbd5e1"/>
        <text x="126" y="198" fill="#334155" font-size="12">6. (22分) 质量 m=0.5kg 小球系于长 L=0.4m 轻杆一端在竖直面内圆周运动，最高点速率 v=1.0m/s，求杆的作用力。</text>
        <text x="136" y="226" fill="#1e3a8a" font-size="15" font-family="'KaiTi', cursive">解：临界速度 v_c = √(gL) = √(10×0.4) = 2.0 m/s</text>
        <text x="136" y="254" fill="#1e3a8a" font-size="15" font-family="'KaiTi', cursive">∵ v = 1.0 m/s &lt; v_c，设杆提供向上支持力 F_N：</text>
        <text x="136" y="282" fill="#1e3a8a" font-size="15" font-family="'KaiTi', cursive">mg - F_N = m v² / L  ⇒  5 - F_N = 0.5 × 1 / 0.4 = 1.25  ⇒  F_N = 3.75 N (方向竖直向上)</text>

        <rect x="115" y="320" width="560" height="130" rx="4" fill="#ffffff" stroke="#cbd5e1"/>
        <text x="126" y="340" fill="#334155" font-size="12">7. (22分) 双星系统质量分别为 m₁、m₂，相距 L，引力常量 G，求共同角速度 ω 与总动能 E_k。</text>
        <text x="136" y="368" fill="#1e3a8a" font-size="15" font-family="'KaiTi', cursive">解：G m₁m₂ / L² = m₁ ω² r₁ = m₂ ω² r₂，且 r₁ + r₂ = L</text>
        <text x="136" y="396" fill="#1e3a8a" font-size="15" font-family="'KaiTi', cursive">解得 ω = √[ G(m₁+m₂) / L³ ]</text>
        <text x="136" y="424" fill="#dc2626" font-size="14" font-family="'KaiTi', cursive">E_k = ½ m₁v₁² + ½ m₂v₂² = G m₁m₂ / L   (← 此处系数漏乘 1/2)</text>
      `;
    }

    const aiOverlay = showAnnotations ? `
      <g stroke-dasharray="5,3">
        <rect x="112" y="176" width="566" height="136" rx="6" fill="rgba(16,185,129,0.06)" stroke="#10b981" stroke-width="2"/>
        <rect x="572" y="182" width="100" height="24" rx="4" fill="#10b981"/>
        <text x="622" y="198" text-anchor="middle" fill="#fff" font-size="11" font-weight="bold">Q6 得分 22/22</text>

        <rect x="112" y="318" width="566" height="134" rx="6" fill="rgba(245,158,11,0.08)" stroke="#f59e0b" stroke-width="2"/>
        <rect x="536" y="324" width="136" height="24" rx="4" fill="#f59e0b"/>
        <text x="604" y="340" text-anchor="middle" fill="#fff" font-size="11" font-weight="bold">Q7 存疑 15/22 (待复核)</text>
      </g>
    ` : '';

    const wrongPageWarning = anomalyType === 'wrong_page' ? `
      <rect x="210" y="210" width="380" height="64" rx="8" fill="rgba(220,38,38,0.92)"/>
      <text x="400" y="238" text-anchor="middle" fill="#ffffff" font-size="15" font-weight="bold">OpenCV 页码特征码不匹配</text>
      <text x="400" y="260" text-anchor="middle" fill="#fecaca" font-size="12">期望页码 P${pageNo} · 实际识别二维码为 P${displayedPage}</text>
    ` : '';

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 540" width="800" height="540">
      <defs>
        <filter id="motionBlur" x="0" y="0">
          <feGaussianBlur in="SourceGraphic" stdDeviation="3.4,1.2" />
        </filter>
        <pattern id="matGrid" width="32" height="32" patternUnits="userSpaceOnUse">
          <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#1e293b" stroke-width="0.8"/>
        </pattern>
      </defs>
      <!-- 高拍仪黑色软垫底板 -->
      <rect width="800" height="540" fill="#0f172a"/>
      <rect width="800" height="540" fill="url(#matGrid)" opacity="0.7"/>
      <rect x="40" y="20" width="720" height="500" fill="none" stroke="#334155" stroke-width="1" stroke-dasharray="6,6"/>
      <text x="54" y="40" fill="#475569" font-size="11" font-family="monospace">CM1000 A4 SCAN MAT · 3264×2448 AF-CONTINUOUS</text>

      <!-- 纸质校本作业本页面 -->
      <g transform="${skewTransform}" filter="${blurFilter}">
        <rect x="85" y="48" width="630" height="444" rx="3" fill="#fcfcfd" stroke="#94a3b8" stroke-width="1.5"/>
        <!-- 四角 ArUco 定位黑块 -->
        <rect x="102" y="64" width="18" height="18" fill="#0f172a"/>
        <rect x="106" y="68" width="6" height="6" fill="#ffffff"/>
        <rect x="680" y="64" width="18" height="18" fill="#0f172a"/>
        <rect x="686" y="68" width="6" height="6" fill="#ffffff"/>
        <rect x="102" y="458" width="18" height="18" fill="#0f172a"/>
        <rect x="680" y="458" width="18" height="18" fill="#0f172a"/>

        <!-- 页眉信息与匿名条码区 -->
        <text x="134" y="80" fill="#0f172a" font-size="15" font-weight="bold" font-family="sans-serif">${textbookTitle}</text>
        <text x="134" y="99" fill="#64748b" font-size="11">第4章 曲线运动综合训练 · 匿名学号框（严禁填写姓名）</text>
        <rect x="520" y="62" width="146" height="40" rx="4" fill="#eff6ff" stroke="#3b82f6" stroke-width="1.2"/>
        <text x="532" y="79" fill="#64748b" font-size="10">匿名学生编号</text>
        <text x="532" y="96" fill="#1d4ed8" font-size="15" font-family="monospace" font-weight="bold">${studentCode}</text>
        <rect x="615" y="68" width="42" height="28" rx="3" fill="#1e293b"/>
        <text x="636" y="87" text-anchor="middle" fill="#ffffff" font-size="13" font-family="monospace" font-weight="bold">P${displayedPage}</text>

        <line x1="102" y1="114" x2="698" y2="114" stroke="#cbd5e1" stroke-width="1"/>
        <text x="115" y="136" fill="#475569" font-size="11">班级批次：高一(03)-(06)班联测 · 录入编号：${studentCode} · 页码特征码：#CM-${displayedPage}09</text>

        ${handwritingBlocks}
        ${aiOverlay}
      </g>

      <!-- OpenCV 绿框实时边缘锁定辅助线 -->
      <polygon points="84,47 716,45 717,493 83,491" fill="none" stroke="${anomalyType === 'normal' ? '#10b981' : '#f59e0b'}" stroke-width="2" stroke-opacity="0.85"/>
      <circle cx="84" cy="47" r="5" fill="#10b981"/>
      <circle cx="716" cy="45" r="5" fill="#10b981"/>
      <circle cx="717" cy="493" r="5" fill="#10b981"/>
      <circle cx="83" cy="491" r="5" fill="#10b981"/>
      ${wrongPageWarning}
    </svg>`;

    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }

  // 构建 200 名学生 × 3 页 (约 600 张) 的完整模拟状态矩阵
  function createInitialStudentsData() {
    const students = [];
    const targetPages = [15, 16, 17];

    // 设定默认演示进度：前 142 名学生已全部录入完成 (426 张)，S143 正在录入，同时预置典型异常样本供教师体验纠偏
    const presetAnomalies = {
      'S038-16': { status: 'anomaly', anomalyType: 'wrong_page', anomalyLabel: '错页 (扫入 P20)', opencvConf: 0.41 },
      'S074-17': { status: 'missing', anomalyType: 'missing', anomalyLabel: '漏拍缺页', opencvConf: 0 },
      'S109-15': { status: 'anomaly', anomalyType: 'blur', anomalyLabel: '运动模糊 (清晰度 42%)', opencvConf: 0.42 },
      'S118-16': { status: 'offset_suspect', anomalyType: 'offset', anomalyLabel: '疑似编号顺延错位', opencvConf: 0.78 },
      'S119-16': { status: 'offset_suspect', anomalyType: 'offset', anomalyLabel: '疑似编号顺延错位', opencvConf: 0.76 },
      'S136-17': { status: 'anomaly', anomalyType: 'skew', anomalyLabel: '倾角过大 (>15°)', opencvConf: 0.58 }
    };

    for (let i = 1; i <= 200; i++) {
      const code = 'S' + String(i).padStart(3, '0');
      const pageRecords = {};
      let baseScore = Math.min(98, Math.max(42, Math.round(74 + Math.sin(i * 0.7) * 16 + Math.cos(i * 1.3) * 8)));

      targetPages.forEach((p, idx) => {
        const key = `${code}-${p}`;
        if (i <= 142) {
          if (presetAnomalies[key]) {
            const preset = presetAnomalies[key];
            pageRecords[p] = {
              pageNo: p,
              captured: preset.status !== 'missing',
              captureTime: preset.status === 'missing' ? null : `19:${String(10 + (i % 45)).padStart(2, '0')}:${String((i * 7 + idx * 13) % 60).padStart(2, '0')}`,
              opencvStatus: preset.status === 'missing' ? 'missing' : 'warning',
              aiStatus: preset.status === 'missing' ? 'blocked' : 'paused',
              anomalyType: preset.anomalyType,
              anomalyLabel: preset.anomalyLabel,
              clarity: Math.round((preset.opencvConf || 0.5) * 100),
              retakeCount: 0
            };
          } else {
            const aiDone = i <= 132;
            const aiRunning = i > 132 && i <= 137;
            pageRecords[p] = {
              pageNo: p,
              captured: true,
              captureTime: `19:${String(10 + Math.floor(i / 4)).padStart(2, '0')}:${String((i * 3 + idx * 17) % 60).padStart(2, '0')}`,
              opencvStatus: i <= 140 ? 'done' : 'processing',
              aiStatus: aiDone ? 'done' : (aiRunning ? 'grading' : 'queued'),
              anomalyType: 'normal',
              anomalyLabel: '',
              clarity: 92 + (i + idx) % 7,
              retakeCount: i % 47 === 0 ? 1 : 0
            };
          }
        } else if (i === 143 && p === 15) {
          // 当前学生 S143 已拍完第一页 P15，正准备拍 P16
          pageRecords[p] = {
            pageNo: p,
            captured: true,
            captureTime: '20:45:12',
            opencvStatus: 'processing',
            aiStatus: 'queued',
            anomalyType: 'normal',
            anomalyLabel: '',
            clarity: 96,
            retakeCount: 0
          };
        } else {
          pageRecords[p] = {
            pageNo: p,
            captured: false,
            captureTime: null,
            opencvStatus: 'pending',
            aiStatus: 'pending',
            anomalyType: 'normal',
            anomalyLabel: '',
            clarity: 0,
            retakeCount: 0
          };
        }
      });

      students.push({
        index: i,
        code: code,
        pages: pageRecords,
        totalScore: i <= 132 ? baseScore : null,
        objectiveScore: i <= 132 ? (baseScore >= 75 ? 20 : 14) : null,
        subjectiveScore: i <= 132 ? Math.max(22, baseScore - (baseScore >= 75 ? 20 : 14)) : null,
        needsReview: i <= 132 && (i % 16 === 0 || i === 18 || i === 45 || i === 89 || i === 124),
        reviewed: i === 16 || i === 32
      });
    }
    return students;
  }

  // 构建人工复核队列（原图与 DeepSeek 评分依据对照）
  function createInitialReviewItems() {
    return [
      {
        id: 'REV-101',
        studentCode: 'S018',
        pageNo: 17,
        qid: 'Q7',
        questionTitle: '7. 双星系统角速度演化与引力势能守恒推导 (满分 22 分)',
        aiScore: 15,
        fullScore: 22,
        teacherScore: 15,
        confidence: 0.64,
        triggerReason: '低置信度 (64%) · 跨步骤公式跳步推导',
        status: 'pending', // pending | confirmed | modified
        standardAnswer: [
          '① 万有引力提供向心力：G·m₁m₂/L² = m₁ω²r₁ = m₂ω²r₂ （6分）',
          '② 轨道半径几何约束：r₁ + r₂ = L，联立解得 ω = √[G(m₁+m₂)/L³] （8分）',
          '③ 系统总动能推导：E_k = ½m₁(ωr₁)² + ½m₂(ωr₂)² = G·m₁m₂/(2L) （8分）'
        ],
        aiRubricBreakdown: [
          { step: '步骤① 向心力方程建立', max: 6, awarded: 6, comment: '公式书写清晰准确，角速度一致性成立' },
          { step: '步骤② 共同角速度 ω 求解', max: 8, awarded: 8, comment: '直接跳步写出正确根式结果，按校本赋分规则给满分' },
          { step: '步骤③ 系统总动能 E_k 化简', max: 8, awarded: 1, comment: '列出动能定义式得1分，但最终系数漏乘 1/2 写成 Gm₁m₂/L，扣7分（建议教师复核过程分）' }
        ],
        ocrLatex: 'G\\frac{m_1 m_2}{L^2} = m_1\\omega^2 r_1 \\Rightarrow \\omega = \\sqrt{\\frac{G(m_1+m_2)}{L^3}}, \\quad E_k = \\frac{G m_1 m_2}{L}',
        aiComment: '手写体对动能求和合并过程较简略，结果分母缺少因子 2。按严格结果扣7分，若按过程分标准可酌情给3~4分。'
      },
      {
        id: 'REV-102',
        studentCode: 'S045',
        pageNo: 16,
        qid: 'Q4',
        questionTitle: '4. 频闪照片测定平抛初速度与当地重力加速度 g (满分 16 分)',
        aiScore: 12,
        fullScore: 16,
        teacherScore: 12,
        confidence: 0.69,
        triggerReason: '有效数字规范争议 · 涂改痕迹识别存疑',
        status: 'pending',
        standardAnswer: [
          '① 水平匀速求初速度：v₀ = x / T = 3.00 m/s （8分，有效数字3位）',
          '② 逐差法求重力加速度：g = (y₂ - y₁)/T² = 10.0 m/s² （8分）'
        ],
        aiRubricBreakdown: [
          { step: '第一空：平抛初速度 v₀', max: 8, awarded: 6, comment: '数值 3.0 正确，但题干要求保留三位有效数字 (3.00)，扣 2 分' },
          { step: '第二空：重力加速度 g', max: 8, awarded: 6, comment: '手写存在涂改框，识别为 10 m/s² 缺少小数位，扣 2 分' }
        ],
        ocrLatex: 'v_0 = \\frac{0.15}{0.05} = 3.0\\text{ m/s}, \\quad g = \\frac{\\Delta y}{T^2} = 10.0\\text{ m/s}^2',
        aiComment: '第二空末尾“.0”墨迹较浅与涂改线重叠，请教师核对原图是否已写出 10.0。'
      },
      {
        id: 'REV-103',
        studentCode: 'S064',
        pageNo: 16,
        qid: 'Q5',
        questionTitle: '5. 斜面平抛小球落点位移与最短距离极值推导 (满分 20 分)',
        aiScore: 18,
        fullScore: 20,
        teacherScore: 20,
        confidence: 0.72,
        triggerReason: '替代解法识别 · 水平竖直正交分解法求极值',
        status: 'pending',
        standardAnswer: [
          '① 建立沿斜面与垂直斜面坐标系分解初速度与加速度 （8分）',
          '② 垂直斜面速度减为零时离斜面最远 H_max = 2.25 m （6分）',
          '③ 位移偏向角正切关系求落回斜面时间 t = 1.5 s （6分）'
        ],
        aiRubricBreakdown: [
          { step: '速度切线平行斜面法（非标答解法）', max: 14, awarded: 12, comment: '学生利用速度方向与斜面平行时距离最远求解，物理逻辑等价，二次函数配方法跳步扣2分' },
          { step: '落回斜面总时间 t', max: 6, awarded: 6, comment: 't = 1.5s 完全正确' }
        ],
        ocrLatex: '\\tan 37^\\circ = \\frac{g t_1}{v_0} \\Rightarrow t_1 = 0.75\\text{ s}, \\quad H_{\\max} = 2.25\\text{ m}, \\quad t = 1.5\\text{ s}',
        aiComment: '学生使用了几何切线法替代参考答案的坐标旋转法，结果完全正确，建议复核是否补满20分。'
      },
      {
        id: 'REV-104',
        studentCode: 'S089',
        pageNo: 17,
        qid: 'Q6',
        questionTitle: '6. 竖直平面内轻杆与轻绳模型过最高点临界条件对比 (满分 22 分)',
        aiScore: 14,
        fullScore: 22,
        teacherScore: 14,
        confidence: 0.61,
        triggerReason: '正负号与方向文字表述冲突 (置信度 61%)',
        status: 'pending',
        standardAnswer: [
          '① 判断最高点临界速度 v_c = √(gL) = 2.0 m/s （6分）',
          '② 列牛顿第二定律方程 mg - F_N = mv²/L 解得 F_N = 3.75 N （10分）',
          '③ 明确说明轻杆对小球作用力方向竖直向上 （6分）'
        ],
        aiRubricBreakdown: [
          { step: '临界速度计算', max: 6, awarded: 6, comment: 'v_c = 2m/s 正确' },
          { step: '弹力大小求解', max: 10, awarded: 8, comment: '假设向下拉力解出 F = -3.75N，大小正确' },
          { step: '力的方向判断', max: 6, awarded: 0, comment: '负号代表向上，但末尾结论文字疑似误写为“竖直向下”' }
        ],
        ocrLatex: 'mg + F = m\\frac{v^2}{L} \\Rightarrow F = -3.75\\text{ N}',
        aiComment: '学生假设拉力向下算出负值，结尾箭头符号与文字存在歧义，需人工裁定方向分。'
      },
      {
        id: 'REV-105',
        studentCode: 'S124',
        pageNo: 15,
        qid: 'Q3',
        questionTitle: '3. [多选] 火车转弯临界速度与轨道倾角受力分析 (满分 8 分)',
        aiScore: 4,
        fullScore: 8,
        teacherScore: 4,
        confidence: 0.58,
        triggerReason: '多选题括号选项涂改识别 (A,C,D / A,C)',
        status: 'pending',
        standardAnswer: [
          '标准答案：ACD （全部选对得8分，选对不全得4分，有选错得0分）'
        ],
        aiRubricBreakdown: [
          { step: '填涂与手写字母识别', max: 8, awarded: 4, comment: '字母 D 上方有斜线划除痕迹，按最终保留 A、C 判为漏选得 4 分' }
        ],
        ocrLatex: '\\text{Choice: } A, C, \\cancel{D}',
        aiComment: '手写字母 D 带有划改线，请教师确认学生意图是划掉还是连笔。'
      },
      {
        id: 'REV-106',
        studentCode: 'S016',
        pageNo: 17,
        qid: 'Q7',
        questionTitle: '7. 双星系统角速度演化与引力势能守恒推导 (满分 22 分)',
        aiScore: 19,
        fullScore: 22,
        teacherScore: 20,
        confidence: 0.94,
        triggerReason: '已人工确认 · 等价量纲表达式赋分',
        status: 'modified',
        standardAnswer: ['已由教师复核确认给 20 分'],
        aiRubricBreakdown: [
          { step: '人工复核归档记录', max: 22, awarded: 20, comment: '教师微调 +1 分：中间代数变形虽未约分但物理意义准确' }
        ],
        ocrLatex: '\\omega = \\sqrt{G(m_1+m_2)L^{-3}}',
        aiComment: '复核已完成并同步至班级成绩总表。'
      }
    ];
  }

  // ==================== 2. 硬件与后端解耦适配器 ====================

  /**
   * 本地摄像头 / CM1000 高拍仪 SDK 适配器
   * 预留接口：connectDevice(), captureHighResFrame(), setLEDLevel(), switchWebRTC()
   */
  class CameraSDKAdapter {
    constructor() {
      this.deviceModel = 'CM1000 Pro 800W 高速文档高拍仪 (USB 3.0)';
      this.resolution = '3264 × 2448 (8MP)';
      this.fps = 30;
      this.connected = true;
      this.useRealWebRTC = false;
      this.mediaStream = null;
      this.ledLightOn = true;
      this.autoDeskew = true;
    }

    async connectRealCamera(videoElement) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('当前环境不支持 WebRTC 摄像头调用，已保持 CM1000 硬件仿真流。');
      }
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false
      });
      if (videoElement) {
        videoElement.srcObject = this.mediaStream;
      }
      this.useRealWebRTC = true;
      return { ok: true, mode: 'webrtc' };
    }

    disconnectRealCamera(videoElement) {
      if (this.mediaStream) {
        this.mediaStream.getTracks().forEach(t => t.stop());
        this.mediaStream = null;
      }
      if (videoElement) {
        videoElement.srcObject = null;
      }
      this.useRealWebRTC = false;
    }

    /**
     * 触发拍照（< 40ms 内存快照返回，绝不等待 OpenCV 或 AI）
     */
    captureFrameSnapshot(context) {
      return {
        frameId: 'FRM-' + Date.now() + '-' + Math.floor(Math.random() * 900 + 100),
        timestamp: new Date().toTimeString().slice(0, 8),
        studentCode: context.studentCode,
        pageNo: context.pageNo,
        previewSvg: generateWorksheetSVG({
          studentCode: context.studentCode,
          pageNo: context.pageNo,
          anomalyType: context.simulatedAnomaly || 'normal',
          textbookTitle: context.textbookTitle
        })
      };
    }
  }

  /**
   * 后台异步流水线（OpenCV 图像预处理 + DeepSeek 批改任务队列）
   * 保证与前台 UI 完全异步解耦
   */
  class AsyncGradingPipeline {
    constructor(store) {
      this.store = store;
      this.timer = null;
    }

    startDaemon() {
      if (this.timer) return;
      this.timer = setInterval(() => {
        this.tickPipeline();
      }, 2400);
    }

    stopDaemon() {
      if (this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    }

    // 推入新拍图片进入后台异步队列
    enqueueCapture(task) {
      this.store.bgQueue.unshift({
        id: task.frameId,
        studentCode: task.studentCode,
        pageNo: task.pageNo,
        captureTime: task.timestamp,
        stage: 'opencv_processing', // opencv_processing -> ai_queued -> ai_grading -> completed | warning
        simulatedAnomaly: task.simulatedAnomaly || 'normal',
        tokensUsed: 0,
        latencyMs: 0
      });
      if (this.store.bgQueue.length > 40) {
        this.store.bgQueue.pop();
      }
    }

    tickPipeline() {
      if (this.store.aiJobState.paused) return;

      let changed = false;
      // 1. 推进后台实时拍图队列
      for (let item of this.store.bgQueue) {
        if (item.stage === 'opencv_processing') {
          if (item.simulatedAnomaly && item.simulatedAnomaly !== 'normal') {
            item.stage = 'warning';
            this.markStudentPageAnomaly(item.studentCode, item.pageNo, item.simulatedAnomaly);
          } else {
            item.stage = 'ai_grading';
            this.updateStudentPageStage(item.studentCode, item.pageNo, 'done', 'grading');
          }
          changed = true;
          break;
        } else if (item.stage === 'ai_grading') {
          item.stage = 'completed';
          const promptTok = 1150 + Math.floor(Math.random() * 280);
          const compTok = 380 + Math.floor(Math.random() * 140);
          item.tokensUsed = promptTok + compTok;
          item.latencyMs = 1850 + Math.floor(Math.random() * 900);

          this.store.tokenMetrics.promptTokens += promptTok;
          this.store.tokenMetrics.completionTokens += compTok;
          this.store.tokenMetrics.cachedTokens += Math.floor(promptTok * 0.62);
          this.store.tokenMetrics.completedImages += 1;

          this.updateStudentPageStage(item.studentCode, item.pageNo, 'done', 'done');
          changed = true;
          break;
        }
      }

      // 2. 推进历史排队中的学生图片 (S133 ~ S142)
      if (!changed) {
        for (let stu of this.store.students) {
          for (let p of this.store.activeTextbook.pages) {
            const rec = stu.pages[p];
            if (rec && rec.captured && rec.anomalyType === 'normal') {
              if (rec.opencvStatus === 'processing') {
                rec.opencvStatus = 'done';
                rec.aiStatus = 'grading';
                changed = true;
                break;
              } else if (rec.aiStatus === 'grading') {
                rec.aiStatus = 'done';
                this.store.tokenMetrics.promptTokens += 1240;
                this.store.tokenMetrics.completionTokens += 410;
                this.store.tokenMetrics.cachedTokens += 780;
                this.store.tokenMetrics.completedImages += 1;
                // 若该生三页均完成，计算总分
                const allDone = this.store.activeTextbook.pages.every(pg => stu.pages[pg] && stu.pages[pg].aiStatus === 'done');
                if (allDone && stu.totalScore === null) {
                  stu.objectiveScore = 18;
                  stu.subjectiveScore = 58 + (stu.index % 17);
                  stu.totalScore = stu.objectiveScore + stu.subjectiveScore;
                }
                changed = true;
                break;
              } else if (rec.aiStatus === 'queued') {
                rec.aiStatus = 'grading';
                changed = true;
                break;
              }
            }
          }
          if (changed) break;
        }
      }

      if (changed && typeof this.store.notifyListeners === 'function') {
        this.store.notifyListeners('pipeline_tick');
      }
    }

    updateStudentPageStage(studentCode, pageNo, opencvStatus, aiStatus) {
      const stu = this.store.students.find(s => s.code === studentCode);
      if (!stu || !stu.pages[pageNo]) return;
      stu.pages[pageNo].opencvStatus = opencvStatus;
      stu.pages[pageNo].aiStatus = aiStatus;
      if (aiStatus === 'done') {
        const allDone = this.store.activeTextbook.pages.every(pg => stu.pages[pg] && stu.pages[pg].aiStatus === 'done');
        if (allDone && stu.totalScore === null) {
          stu.objectiveScore = 20;
          stu.subjectiveScore = 56 + (stu.index % 19);
          stu.totalScore = stu.objectiveScore + stu.subjectiveScore;
        }
      }
    }

    markStudentPageAnomaly(studentCode, pageNo, anomalyType) {
      const stu = this.store.students.find(s => s.code === studentCode);
      if (!stu || !stu.pages[pageNo]) return;
      const labels = {
        wrong_page: `错页 (非 P${pageNo} 特征码)`,
        blur: '运动模糊 (清晰度 45%)',
        skew: '倾角过大 (>15°)'
      };
      stu.pages[pageNo].opencvStatus = 'warning';
      stu.pages[pageNo].aiStatus = 'paused';
      stu.pages[pageNo].anomalyType = anomalyType;
      stu.pages[pageNo].anomalyLabel = labels[anomalyType] || '图像异常';
      stu.pages[pageNo].clarity = 45;
    }
  }

  // ==================== 3. 全局状态仓库 Store ====================
  const textbooks = createMockTextbooks();
  const activeTextbook = textbooks[0];
  const students = createInitialStudentsData();

  const AppStore = {
    currentRoute: 'capture', // capture | rounds | progress | tasks | review | analytics | textbooks | settings
    uiStateMode: 'normal',   // normal | loading | empty | error  (顶部演示状态机切换器，方便验收各类边界状态)

    textbooks: textbooks,
    activeTextbook: activeTextbook,
    students: students,
    reviewItems: createInitialReviewItems(),

    // 录入工作台与单双页轮次核心配置
    captureSession: {
      batchName: '2026高一物理第16周校本统练 (S001 - S200)',
      totalStudents: 200,
      currentStudentIndex: 143, // S143
      currentPageNo: 16,        // 当前待拍页码 P16
      captureMode: 'continuous', // 'continuous' (逐人连拍 P15->P16->P17) | 'odd_even' (单双页分轮录入)
      oddEvenRound: 1,           // 1: 第一轮正面/奇数页 (P15, P17) | 2: 第二轮反面/偶数页 (P16)
      orderDirection: 'asc',     // 'asc' (正序 S001→S200) | 'desc' (反序 S200→S001，适配成摞翻面后倒序高拍)
      autoAdvancePage: true,
      autoSwitchStudent: true,
      soundFeedback: true,
      nextSimulatedAnomaly: 'normal', // 供原型演示触发错页/模糊异常拍摄
      retakeTarget: null,             // 若处于定点重拍补拍模式: { studentCode, pageNo, returnAfter: true }
      recentCaptures: [
        { frameId: 'FRM-9904', studentCode: 'S143', pageNo: 15, timestamp: '20:45:12', status: 'processing', clarity: 96 },
        { frameId: 'FRM-9903', studentCode: 'S142', pageNo: 17, timestamp: '20:45:07', status: 'done', clarity: 95 },
        { frameId: 'FRM-9902', studentCode: 'S142', pageNo: 16, timestamp: '20:45:03', status: 'done', clarity: 94 },
        { frameId: 'FRM-9901', studentCode: 'S142', pageNo: 15, timestamp: '20:44:59', status: 'done', clarity: 97 },
        { frameId: 'FRM-9900', studentCode: 'S141', pageNo: 17, timestamp: '20:44:53', status: 'done', clarity: 93 }
      ]
    },

    // AI 批改任务与 DeepSeek Token 统计
    aiJobState: {
      paused: false,
      concurrency: 6,
      modelName: 'deepseek-chat (DeepSeek-V3.2 校本批改微调路由)',
      visionFallbackModel: 'OpenCV-OCR + DeepSeek-Reasoner (R1 复杂推导复核)',
      avgLatencySec: 2.1,
      failedTasks: [
        { taskId: 'JOB-E402', studentCode: 'S092', pageNo: 17, errorCode: 'RATE_LIMIT_429', msg: '并发速率瞬时超限，等待自动退避重试', retries: 1 },
        { taskId: 'JOB-E389', studentCode: 'S038', pageNo: 16, errorCode: 'PAGE_QR_MISMATCH', msg: 'OpenCV 页码校验失败 (扫入 P20)，已挂起等待重拍', retries: 0 }
      ]
    },

    tokenMetrics: {
      promptTokens: 486200,
      completionTokens: 158400,
      cachedTokens: 312000,
      completedImages: 398,
      budgetLimitRMB: 30.00,
      // DeepSeek-V3 参考单价：缓存命中 0.5元/百万，未命中输入 2元/百万，输出 8元/百万
      calculateCostRMB() {
        const uncachedPrompt = Math.max(0, this.promptTokens - this.cachedTokens);
        const cost = (this.cachedTokens / 1e6) * 0.5 + (uncachedPrompt / 1e6) * 2.0 + (this.completionTokens / 1e6) * 8.0;
        return cost.toFixed(2);
      }
    },

    bgQueue: [
      { id: 'FRM-9904', studentCode: 'S143', pageNo: 15, captureTime: '20:45:12', stage: 'opencv_processing', tokensUsed: 0, latencyMs: 0 },
      { id: 'FRM-9903', studentCode: 'S142', pageNo: 17, captureTime: '20:45:07', stage: 'ai_grading', tokensUsed: 0, latencyMs: 0 },
      { id: 'FRM-9902', studentCode: 'S142', pageNo: 16, captureTime: '20:45:03', stage: 'completed', tokensUsed: 1620, latencyMs: 1940 },
      { id: 'FRM-9901', studentCode: 'S142', pageNo: 15, captureTime: '20:44:59', stage: 'completed', tokensUsed: 1480, latencyMs: 1720 }
    ],

    // 系统设置（严禁真实密钥，采用脱敏占位符）
    settings: {
      cameraDevice: 'CM1000-USB3-8MP-01',
      captureShortcut: 'F8',
      footPedalMapping: 'F8 (USB 脚踏开关已映射)',
      autoExposure: true,
      ledBrightness: 80,
      opencvAutoDeskew: true,
      opencvBlurThreshold: 60,
      apiEndpoint: 'https://api.deepseek.com/v1',
      maskedApiKey: 'sk-mock-•••••••••••••••••••••••• (本地安全凭据库托管)',
      maxConcurrency: 6,
      confidenceReviewThreshold: 75,
      localDataDir: 'D:\\CM1000_Workspace\\2026_Fall_Physics\\',
      anonymousModeLocked: true
    },

    listeners: [],
    subscribe(fn) {
      this.listeners.push(fn);
    },
    notifyListeners(reason) {
      this.listeners.forEach(fn => fn(reason));
    },

    // 获取当前轮次应当拍摄的有效页码序列
    getActiveRoundPages() {
      const allPages = this.activeTextbook.pages; // [15, 16, 17]
      if (this.captureSession.captureMode === 'continuous') {
        return allPages;
      }
      // 单双页分轮模式：第1轮拍第1、3页 (纸张正面 P15, P17)；第2轮整摞翻面反序拍第2页 (纸张背面 P16)
      if (this.captureSession.oddEvenRound === 1) {
        return allPages.filter((_, idx) => idx % 2 === 0); // [15, 17]
      } else {
        return allPages.filter((_, idx) => idx % 2 === 1); // [16]
      }
    },

    // 统计汇总指标
    getGlobalStats() {
      const pages = this.activeTextbook.pages;
      const totalExpected = this.students.length * pages.length; // 600
      let capturedCount = 0;
      let opencvDoneCount = 0;
      let aiDoneCount = 0;
      let aiGradingCount = 0;
      let anomalyCount = 0;
      let missingInScannedRange = 0;

      for (let stu of this.students) {
        for (let p of pages) {
          const rec = stu.pages[p];
          if (!rec) continue;
          if (rec.captured) capturedCount++;
          if (rec.opencvStatus === 'done') opencvDoneCount++;
          if (rec.aiStatus === 'done') aiDoneCount++;
          if (rec.aiStatus === 'grading') aiGradingCount++;
          if (rec.anomalyType && rec.anomalyType !== 'normal') {
            anomalyCount++;
          }
          if (stu.index < this.captureSession.currentStudentIndex && !rec.captured) {
            missingInScannedRange++;
          }
        }
      }

      const pendingReviewCount = this.reviewItems.filter(r => r.status === 'pending').length;

      return {
        totalExpected,
        capturedCount,
        opencvDoneCount,
        aiDoneCount,
        aiGradingCount,
        anomalyCount,
        missingInScannedRange,
        pendingReviewCount
      };
    },

    // 核心交互动作：执行一次高拍仪快门拍照 (F8 或点击按钮)
    triggerCapture(cameraAdapter, pipeline) {
      const sess = this.captureSession;
      const stu = this.students.find(s => s.index === sess.currentStudentIndex);
      if (!stu) return null;

      const targetCode = sess.retakeTarget ? sess.retakeTarget.studentCode : stu.code;
      const targetPage = sess.retakeTarget ? sess.retakeTarget.pageNo : sess.currentPageNo;
      const anomaly = sess.nextSimulatedAnomaly || 'normal';

      // 1. 立即同步生成快照并更新本地矩阵（0 阻塞）
      const snapshot = cameraAdapter.captureFrameSnapshot({
        studentCode: targetCode,
        pageNo: targetPage,
        simulatedAnomaly: anomaly,
        textbookTitle: this.activeTextbook.name
      });

      const targetStudentObj = this.students.find(s => s.code === targetCode);
      if (targetStudentObj && targetStudentObj.pages[targetPage]) {
        const prev = targetStudentObj.pages[targetPage];
        targetStudentObj.pages[targetPage] = {
          pageNo: targetPage,
          captured: true,
          captureTime: snapshot.timestamp,
          opencvStatus: 'processing',
          aiStatus: 'queued',
          anomalyType: 'normal',
          anomalyLabel: '',
          clarity: anomaly === 'blur' ? 45 : (94 + Math.floor(Math.random() * 5)),
          retakeCount: prev.captured ? (prev.retakeCount + 1) : prev.retakeCount
        };
      }

      sess.recentCaptures.unshift({
        frameId: snapshot.frameId,
        studentCode: targetCode,
        pageNo: targetPage,
        timestamp: snapshot.timestamp,
        status: anomaly === 'normal' ? 'processing' : 'warning',
        clarity: anomaly === 'blur' ? 45 : 96,
        isRetake: !!sess.retakeTarget
      });
      if (sess.recentCaptures.length > 18) sess.recentCaptures.pop();

      // 重置单次异常模拟开关
      sess.nextSimulatedAnomaly = 'normal';

      // 2. 投递后台异步 OpenCV + DeepSeek 队列
      pipeline.enqueueCapture({
        frameId: snapshot.frameId,
        studentCode: targetCode,
        pageNo: targetPage,
        timestamp: snapshot.timestamp,
        simulatedAnomaly: anomaly
      });

      // 3. 若是定点补拍/重拍，完成后自动恢复原连续录入游标
      if (sess.retakeTarget) {
        const finishedTarget = { ...sess.retakeTarget };
        sess.retakeTarget = null;
        this.notifyListeners('retake_completed');
        return { snapshot, retakeCompleted: finishedTarget };
      }

      // 4. 自动推进页码与自动切换学生（支持正序/反序、连续/单双页轮次）
      const activePages = this.getActiveRoundPages();
      const idxInRound = activePages.indexOf(sess.currentPageNo);

      if (sess.autoAdvancePage) {
        if (idxInRound !== -1 && idxInRound < activePages.length - 1) {
          sess.currentPageNo = activePages[idxInRound + 1];
        } else {
          // 当前学生的本轮页码已拍完
          if (sess.autoSwitchStudent) {
            const step = sess.orderDirection === 'asc' ? 1 : -1;
            const nextStudentIdx = sess.currentStudentIndex + step;
            if (nextStudentIdx >= 1 && nextStudentIdx <= sess.totalStudents) {
              sess.currentStudentIndex = nextStudentIdx;
              sess.currentPageNo = activePages[0];
            }
          }
        }
      }

      this.notifyListeners('capture_triggered');
      return { snapshot, retakeCompleted: null };
    },

    // 切换单双页轮次预设方案
    applyRoundPreset(mode, round, direction, startStudentIdx) {
      const sess = this.captureSession;
      sess.captureMode = mode;
      sess.oddEvenRound = round || 1;
      sess.orderDirection = direction || 'asc';
      const activePages = this.getActiveRoundPages();
      sess.currentPageNo = activePages[0];
      if (startStudentIdx) {
        sess.currentStudentIndex = startStudentIdx;
      }
      this.notifyListeners('round_changed');
    },

    // 批量编号错位纠偏（例如：漏了一本没扫导致从 S118 到 S125 整体顺延平移 +1 或 -1）
    shiftStudentCodes(fromIdx, toIdx, offsetDelta) {
      if (fromIdx > toIdx || offsetDelta === 0) return { moved: 0 };
      const pages = this.activeTextbook.pages;
      const snapshotClone = {};
      for (let i = fromIdx; i <= toIdx; i++) {
        const s = this.students.find(st => st.index === i);
        if (s) snapshotClone[i] = JSON.parse(JSON.stringify(s.pages));
      }

      let movedCount = 0;
      for (let i = fromIdx; i <= toIdx; i++) {
        const targetIdx = i + offsetDelta;
        if (targetIdx >= 1 && targetIdx <= 200) {
          const destStu = this.students.find(st => st.index === targetIdx);
          if (destStu && snapshotClone[i]) {
            destStu.pages = snapshotClone[i];
            // 清除错位嫌疑标记
            pages.forEach(p => {
              if (destStu.pages[p] && destStu.pages[p].anomalyType === 'offset') {
                destStu.pages[p].anomalyType = 'normal';
                destStu.pages[p].anomalyLabel = '';
                destStu.pages[p].opencvStatus = 'done';
                destStu.pages[p].aiStatus = 'done';
              }
            });
            movedCount++;
          }
        }
      }

      // 空出的源头位置标记为待补拍缺页
      const vacatedIdx = offsetDelta > 0 ? fromIdx : toIdx;
      const vacatedStu = this.students.find(st => st.index === vacatedIdx);
      if (vacatedStu) {
        pages.forEach(p => {
          vacatedStu.pages[p] = {
            pageNo: p,
            captured: false,
            captureTime: null,
            opencvStatus: 'missing',
            aiStatus: 'pending',
            anomalyType: 'missing',
            anomalyLabel: '错位平移后空出 · 待补拍',
            clarity: 0,
            retakeCount: 0
          };
        });
      }

      this.notifyListeners('offset_corrected');
      return { moved: movedCount, vacatedCode: vacatedStu ? vacatedStu.code : '' };
    }
  };

  const cameraAdapter = new CameraSDKAdapter();
  const asyncPipeline = new AsyncGradingPipeline(AppStore);

  window.CM1000 = {
    store: AppStore,
    camera: cameraAdapter,
    pipeline: asyncPipeline,
    generateWorksheetSVG: generateWorksheetSVG
  };
})(window);
