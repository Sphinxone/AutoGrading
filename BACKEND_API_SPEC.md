# 高中化学校本作业智能批改系统 — 后端配合接口文档 (`BACKEND_API_SPEC.md`)

## 1. 概述与设计原则

本文档面向本地 Python 后端（`local.py` / `correction.py` / `engine/*`）后续迭代开发，明确本次前端升级中各新增功能模块的接口契约。

- **现有已上线真实接口（保持向后兼容）**：
  - `POST /parse`：重新调用 Word 导出并构建教材章节与题号坐标索引（`material/catalog.js`）。
  - `POST /correct`：单页高拍仪照片 OpenCV 透视矫正。
  - `POST /policy`：按章节读写基础 `guidance` 与逐题 `{id, max, rule}`。
  - `POST /suggest`：整章评分约束草稿生成。
  - `POST /grade`：单名学生章节作业批改。
- **前端当前降级与桥接策略**：
  - 在以下新接口尚未由 Python 后端实现前，前端统一通过独立模块 `js/services/chemistry-mock.js` 提供 Mock 数据与仿真响应，并在界面显著标注 `Mock` 标签。
  - **安全约束**：所有涉及大模型调用的接口**严禁在前端持久化保存 API 密钥**；建议后端支持本机环境变量（如 `DEEPSEEK_API_KEY`）或单次会话内存托管，请求与落盘 JSON 中永不回显或写入密钥。
- **通用约定**：
  - 协议：`HTTP/1.1 POST`，`Origin` 与 `Host` 校验保持 `http://127.0.0.1:<port>` 本地同源限制。
  - 请求头：`Content-Type: application/json; charset=utf-8`
  - 统一错误响应结构（HTTP 200 业务错误或 4xx/5xx）：
    ```json
    {
      "error": "具体可读中文错误原因",
      "errorCode": "VALIDATION_FAILED",
      "usage": []
    }
    ```

---

## 2. 接口清单总览

| 序号 | 接口路径 | 功能说明 | 当前前端状态 |
| :--- | :--- | :--- | :--- |
| 2.1 | `POST /api/rubric/detail` | 读取或保存章节**结构化评分标准**（含评分模式、三类通用规则、逐题采分点与复核触发器） | 基础字段已桥接 `/policy`，扩展结构使用 Mock |
| 2.2 | `POST /api/rubric/generate` | DeepSeek 自动生成**整章或单题**结构化评分标准（含教材题目文本提取） | 使用独立 Mock 服务模拟 |
| 2.3 | `POST /api/opencv/crop-questions` | 获取单页 OpenCV 矫正图及**按题号切割的答案区域图片**（含 2x 细节放大带与 ROI 坐标） | 矫正图调真实 `/correct`，切割图使用 Mock / 前端坐标预览 |
| 2.4 | `POST /api/grade/separated` | **识别与判分分离**批改接口（返回多轮盲识答案、实际命中规则、各采分点得分明细、扣分原因与 6 阶段细分 Token） | 兼容现有 `/grade`，分离明细使用 Mock |
| 2.5 | `POST /api/review/regrade-text` | 人工复核页：**修改 AI 识别出的学生答案后重新语义判分**（无需重跑图片 OCR） | 使用独立 Mock 重判引擎 |
| 2.6 | `POST /api/review/confirm` | 人工复核确认提交（支持单题改分、采分点微调确认及审计日志归档） | 本机模式直接写 `章节评阅.json`，Mock 队列更新内存状态 |
| 2.7 | `POST /api/token/summary` | 查询批次 **6 阶段细分 Token 统计**与模型计价配置同步 | 真实会话由 `ledger` 归类，200人批次账单使用 Mock |

---

## 3. 详细接口定义与示例 JSON

### 3.1 读取 / 保存结构化评分标准：`POST /api/rubric/detail`

用于“评分标准管理页面”和“逐题评分标准编辑器”持久化保存完整的化学学科规则、9 大题型通用规则与逐题多采分点结构（替代原仅存单字符串 `rule` 的 `/policy`，建议落盘为 `material/<version>-<chapter>-rubric-v2.json`，同时自动同步旧版 `-policy.json`）。

#### 请求参数

| 字段名 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `action` | `string` | 是 | `"get"`（读取）或 `"save"`（保存） |
| `version` | `string` | 是 | 教材版本哈希（如 `"8def3b091350b597"`） |
| `chapter` | `string` | 是 | 章节 ID（如 `"2.2.1.3"`） |
| `rubric` | `object` | `action="save"` 时必填 | 完整结构化评分标准对象（服务端需校验每题 `sum(points.score) == max`） |

#### 请求示例 JSON（保存）

```json
{
  "action": "save",
  "version": "8def3b091350b597",
  "chapter": "2.2.1.3",
  "rubric": {
    "scoringMode": "smart",
    "globalOcrRules": "按印刷原题号定位，保留横线下方有效补写，明确划掉内容不计入，空白记0分，禁止按标答脑补。",
    "chemistryRules": "严格区分大小写与上下角标（Fe²⁺/Fe³⁺、SO₄²⁻）；离子电荷数字在前正负在后；核查配平、反应条件及↑↓⇌符号。",
    "typeRules": {
      "单选题": "仅提取最终唯一大写选项字母，多填或错选0分。",
      "多选题": "全对得满分，漏选得一半分，错选0分。",
      "普通填空题": "按空独立给分，化学专有名词错别字不得分。",
      "数值题": "等价小数与分数均可得分，写错单位不得分。",
      "化学方程式": "化学式错0分，未配平扣1分，漏条件或↑↓扣1分。",
      "原因解释题": "按微观变化到宏观结论因果链采分。",
      "实验设计题": "按操作、试剂与用量、现象、结论四要素分点给分。",
      "计算题": "按守恒关系式、中间物质的量、最终结果含单位分步给分。",
      "开放性试题": "符合氧化还原原理与绿色化学要求均可给分，新颖方案触发复核。"
    },
    "questions": [
      {
        "id": 17,
        "page": 56,
        "y": 0.3649,
        "type": "化学方程式",
        "max": 4,
        "useCustomRule": true,
        "source": "教师手动修改",
        "confirmed": true,
        "stemPreview": "按要求书写离子方程式：(1) 向 FeCl₂ 溶液中通入足量 Cl₂；(2) 酸性 KMnO₄ 溶液氧化 FeSO₄ 溶液。",
        "referenceAnswer": "(1) 2Fe²⁺ + Cl₂ = 2Fe³⁺ + 2Cl⁻\n(2) 5Fe²⁺ + MnO₄⁻ + 8H⁺ = 5Fe³⁺ + Mn²⁺ + 4H₂O",
        "points": [
          { "id": "P1", "desc": "(1) 式反应物与生成物离子符号准确", "score": 1 },
          { "id": "P2", "desc": "(1) 式电荷与原子配平正确 (2,1,2,2)", "score": 1 },
          { "id": "P3", "desc": "(2) 式微粒符号完整准确", "score": 1 },
          { "id": "P4", "desc": "(2) 式电子与电荷守恒配平 (5,1,8,5,1,4)", "score": 1 }
        ],
        "equivalents": "等号写 = 或 === 均可；反应物加号顺序可互换",
        "rejectConditions": "写成化学方程式该小题0分；电荷写反为 Fe+2 扣1分",
        "ocrConstraints": "重点区分 Fe 右上角 2+ 与 3+，留意横线下补写",
        "reviewTriggers": "右上角电荷数字粘连或涂改模糊时触发人工复核"
      }
    ]
  }
}
```

#### 响应示例 JSON

```json
{
  "ok": true,
  "version": "8def3b091350b597",
  "chapter": "2.2.1.3",
  "totalScore": 60,
  "questionCount": 23,
  "updatedAt": "2026-12-19T18:30:00+08:00",
  "rubric": {
    "scoringMode": "smart",
    "globalOcrRules": "...",
    "chemistryRules": "...",
    "typeRules": {},
    "questions": []
  }
}
```

---

### 3.2 DeepSeek 自动生成评分标准（整章 / 单题）：`POST /api/rubric/generate`

支持整章批量生成以及逐题编辑器中的“单题 AI 生成 / 重新生成”，同时从教材 PDF 对应坐标提取该题印刷题干预览文本。

#### 请求参数

| 字段名 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `version` | `string` | 是 | 教材版本号 |
| `chapter` | `string` | 是 | 章节 ID |
| `scope` | `string` | 是 | `"chapter"`（整章生成）或 `"question"`（单题生成/重新生成） |
| `questionId` | `number` | `scope="question"` 时必填 | 目标题号（如 `20`） |
| `scoringMode` | `string` | 是 | `"basic"` / `"smart"` / `"fine"` |
| `wish` | `string` | 否 | 教师补充要求（如“实验题严格控制少量/过量用词采分”） |
| `key` | `string` | 否 | 单次请求内存透传的 API 密钥（若后端已配置环境变量则无需传，前端绝不存储） |

#### 请求示例 JSON（单题重新生成）

```json
{
  "version": "8def3b091350b597",
  "chapter": "2.2.1.3",
  "scope": "question",
  "questionId": 20,
  "scoringMode": "smart",
  "wish": "明确要求少量新制氯水，且横线下方补写内容有效"
}
```

#### 响应示例 JSON

```json
{
  "chapter": "2.2.1.3",
  "scope": "question",
  "questions": [
    {
      "id": 20,
      "page": 56,
      "type": "实验设计题",
      "max": 4,
      "useCustomRule": true,
      "source": "DeepSeek生成",
      "confirmed": false,
      "stemPreview": "设计实验证明还原性：Fe²⁺ > Br⁻（可供选择试剂：FeBr₂ 溶液、新制氯水、KSCN 溶液、CCl₄）。",
      "referenceAnswer": "取少量 FeBr₂ 溶液滴加少量新制氯水，加 CCl₄ 振荡下层无橙红色，上层滴加 KSCN 变血红色，证明还原性 Fe²⁺ > Br⁻。",
      "points": [
        { "id": "P1", "desc": "滴加“少量”新制氯水控制反应限度", "score": 1 },
        { "id": "P2", "desc": "滴加 KSCN 溶液水层呈血红色", "score": 1 },
        { "id": "P3", "desc": "加入 CCl₄ 萃取下层无橙红色", "score": 1 },
        { "id": "P4", "desc": "得出还原性 Fe²⁺ > Br⁻ 结论", "score": 1 }
      ],
      "equivalents": "红色与血红色等价",
      "rejectConditions": "加足量/过量氯水最多得1分",
      "ocrConstraints": "区分手写“含”与“Mg”，包含横线下补写区",
      "reviewTriggers": "多轮识别分差或选用题外试剂时触发复核"
    }
  ],
  "usage": [
    {
      "phaseCategory": "评分标准生成",
      "phase": "单题评分标准生成 Q20",
      "tokens": 680,
      "input": 510,
      "output": 170,
      "cached": 320,
      "seconds": 2.15
    }
  ]
}
```

---

### 3.3 单页矫正与逐题答案区域切割接口：`POST /api/opencv/crop-questions`

在不修改现有 OpenCV 核心定位算法的前提下，将 `correction.py` / `engine/Page54/flow.py` 在批改过程中生成的整页矫正图（`aligned.jpg`）及各题切割框图片（`Q17.png`、`detail20.png` 等）封装为结构化图像响应，供前端“识别与判分分离展示”和“三栏人工复核”切换查看原图、矫正图、切割图。

#### 请求参数

| 字段名 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `version` | `string` | 是 | 教材版本号 |
| `chapter` | `string` | 是 | 章节 ID |
| `page` | `number` | 是 | 页码（如 `56`） |
| `photo` | `string` | 是 | 原始拍摄照片 Base64 编码（JPEG） |
| `questionIds` | `number[]` | 否 | 指定需返回切割图的题号数组；不传则返回本页全部题目切割图 |

#### 响应示例 JSON

```json
{
  "page": 56,
  "alignedImage": "<Base64_JPEG_整页OpenCV矫正图>",
  "alignedWidth": 1620,
  "alignedHeight": 2280,
  "crops": [
    {
      "questionId": 20,
      "box": [208, 1336, 1430, 1496],
      "status": "CHECK",
      "cropImage": "<Base64_PNG_第20题答案区域切割图>",
      "detailImage": "<Base64_PNG_2倍放大笔迹细节图_可选>"
    }
  ]
}
```

---

### 3.4 识别与判分分离批改接口：`POST /api/grade/separated`

升级版学生章节批改接口，明确分离 **阶段 A（多轮盲识转录 OCR，不提供参考答案防止脑补）** 与 **阶段 B（基于结构化采分点的化学语义判分 + 学生简评）**，并返回 6 阶段细分的 Token 统计数据。

#### 请求参数

| 字段名 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `version` | `string` | 是 | 教材版本号 |
| `chapter` | `string` | 是 | 章节 ID |
| `studentCode` | `string` | 是 | 匿名学生编号（如 `"S018"`，不含真实姓名） |
| `provider` | `string` | 是 | `"deepseek"` 或 `"gemini"` |
| `model` | `string` | 否 | 模型名称（如 `"deepseek-chat"`） |
| `photos` | `string[]` | 是 | 按 `chapter.pages` 顺序排列的原始照片 Base64 数组 |
| `rubric` | `object` | 是 | `3.1` 定义的本章结构化评分标准对象 |
| `key` | `string` | 否 | 单次请求内存透传密钥（不落盘） |

#### 响应示例 JSON

```json
{
  "studentCode": "S018",
  "chapter": "2.2.1.3",
  "provider": "deepseek",
  "model": "deepseek-chat",
  "scoringMode": "smart",
  "marks": [
    {
      "id": 20,
      "page": 56,
      "questionType": "实验设计题",
      "max": 4,
      "recognizedAnswer": "取FeBr₂溶液滴少量新制氯水，加CCl₄下层无色，上层加KSCN变血红色，故Fe²⁺>Br⁻",
      "ocrConfidence": 0.74,
      "attempts": [
        {
          "round": 1,
          "phase": "拼图初评识别",
          "answer": "取FeBr₂溶液加氯水，加CCl₄下层无色",
          "score": 2,
          "note": "未包含横线下补写区"
        },
        {
          "round": 2,
          "phase": "独立盲识转录",
          "answer": "取FeBr₂溶液滴少量新制氯水，加CCl₄下层无色，上层加KSCN变血红色，故Fe²⁺>Br⁻",
          "score": 4,
          "note": "扩展ROI完整转录补写内容"
        }
      ],
      "referenceAnswer": "取少量 FeBr₂ 溶液于试管中，滴加少量新制氯水...",
      "useCustomRule": true,
      "appliedRuleText": "逐题独立规则（Q20 实验设计题 4采分点）",
      "pointScores": [
        { "id": "P1", "desc": "滴加少量新制氯水", "max": 1, "score": 0, "status": "miss", "reason": "补写“少量”贴近下题题头待复核" },
        { "id": "P2", "desc": "滴加 KSCN 变血红色", "max": 1, "score": 1, "status": "hit", "reason": "命中现象" },
        { "id": "P3", "desc": "加 CCl₄ 下层无色", "max": 1, "score": 1, "status": "hit", "reason": "命中现象" },
        { "id": "P4", "desc": "结论 Fe²⁺ > Br⁻", "max": 1, "score": 0, "status": "partial", "reason": "依赖 P1 用量前提待人工核定" }
      ],
      "score": 2,
      "deductionReasons": "两轮识别分值不一致（2分 vs 4分），横线下补写“少量”位置贴近下题，移交教师复核。",
      "note": "注意控制氯水为少量，尽量在答题线内作答。",
      "review": true,
      "triggerReason": "多轮分差 · 横线下补写笔迹"
    }
  ],
  "usage": [
    { "phaseCategory": "图片识别",   "phase": "独立盲识转录", "tokens": 2640, "input": 2250, "output": 390, "cached": 1350, "seconds": 3.4 },
    { "phaseCategory": "AI语义判分", "phase": "采分点语义赋分", "tokens": 3180, "input": 2580, "output": 600, "cached": 1980, "seconds": 2.9 },
    { "phaseCategory": "二次复核",   "phase": "整页上下文复评", "tokens": 1420, "input": 1180, "output": 240, "cached": 860,  "seconds": 2.1 },
    { "phaseCategory": "学生简评",   "phase": "错因简评生成",   "tokens": 620,  "input": 410,  "output": 210, "cached": 320,  "seconds": 1.1 }
  ]
}
```

---

### 3.5 修改识别答案后重新判分接口：`POST /api/review/regrade-text`

在“三栏人工复核页面”中，当教师发现 AI 图像识别误读了手写化学符号（如将手写中文“含”误识为 `"Mg"`，或将右上角 `"Fe³⁺"` 误识为 `"Fe²⁺"`），手动修改识别文本后调用本接口。后端**仅发送纯文本（题干 + 修改后的学生答案 + 该题结构化评分标准）进行二次语义判分**，不重复发送图片，速度快且 Token 消耗极低。

#### 请求参数

| 字段名 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `version` | `string` | 是 | 教材版本号 |
| `chapter` | `string` | 是 | 章节 ID |
| `studentCode` | `string` | 是 | 匿名学生编号（如 `"S112"`） |
| `questionId` | `number` | 是 | 题号（如 `20`） |
| `modifiedAnswer` | `string` | 是 | 教师修正后的学生识别答案文本 |
| `questionRubric` | `object` | 是 | 该题当前生效的结构化评分规则（含 `points`、`equivalents`、`rejectConditions`） |
| `chemistryRules` | `string` | 否 | 本章化学学科通用规范 |
| `provider` | `string` | 否 | 默认 `"deepseek"` |
| `key` | `string` | 否 | 单次内存透传密钥 |

#### 请求示例 JSON

```json
{
  "version": "8def3b091350b597",
  "chapter": "2.2.1.3",
  "studentCode": "S112",
  "questionId": 20,
  "modifiedAnswer": "取少量含FeBr₂溶液滴少量氯水，加KSCN变红，加CCl₄无色，则Fe²⁺>Br⁻",
  "questionRubric": {
    "id": 20,
    "type": "实验设计题",
    "max": 4,
    "referenceAnswer": "取少量 FeBr₂ 溶液滴加少量新制氯水，加 CCl₄ 下层无色，加 KSCN 变血红色，则 Fe²⁺ > Br⁻。",
    "points": [
      { "id": "P1", "desc": "滴加少量新制氯水且无干扰物", "score": 1 },
      { "id": "P2", "desc": "滴加 KSCN 溶液变（血）红色", "score": 1 },
      { "id": "P3", "desc": "加入 CCl₄ 下层无色/无橙红色", "score": 1 },
      { "id": "P4", "desc": "得出结论 Fe²⁺ > Br⁻", "score": 1 }
    ],
    "equivalents": "变红与变血红色等价",
    "rejectConditions": "过量氯水或引入金属Mg干扰不得P1/P4分"
  }
}
```

#### 响应示例 JSON

```json
{
  "questionId": 20,
  "score": 4,
  "max": 4,
  "pointScores": [
    { "id": "P1", "desc": "滴加少量新制氯水且无干扰物", "max": 1, "score": 1, "status": "hit", "reason": "已修正OCR误识，明确少量氯水且无干扰试剂" },
    { "id": "P2", "desc": "滴加 KSCN 溶液变（血）红色", "max": 1, "score": 1, "status": "hit", "reason": "命中 KSCN 变红" },
    { "id": "P3", "desc": "加入 CCl₄ 下层无色/无橙红色", "max": 1, "score": 1, "status": "hit", "reason": "命中 CCl₄ 无色" },
    { "id": "P4", "desc": "得出结论 Fe²⁺ > Br⁻", "max": 1, "score": 1, "status": "hit", "reason": "因果逻辑与结论完整" }
  ],
  "deductionReasons": "满分（4/4 分）：修正 OCR“含/Mg”形近误识后，四个采分点全部命中。",
  "note": "实验操作、现象与结论完整准确。",
  "usage": [
    {
      "phaseCategory": "二次复核",
      "phase": "修改识别答案重新判分",
      "tokens": 386,
      "input": 298,
      "output": 88,
      "cached": 210,
      "seconds": 0.92
    }
  ]
}
```

---

### 3.6 人工复核结果确认归档（可选服务端审计接口）：`POST /api/review/confirm`

注：当前前端支持通过浏览器 File System Access API 直接更新学生本地目录中的 `章节评阅.json`。若后端后续统一接管批次目录读写，可实现本接口以保证多题并发确认的原子写入与修订历史备份。

#### 请求示例 JSON

```json
{
  "batchPathHint": "2.2.1.3",
  "studentCode": "S112",
  "questionId": 20,
  "confirmedAnswer": "取少量含FeBr₂溶液滴少量氯水，加KSCN变红，加CCl₄无色，则Fe²⁺>Br⁻",
  "finalScore": 4,
  "pointScores": [
    { "id": "P1", "score": 1 },
    { "id": "P2", "score": 1 },
    { "id": "P3", "score": 1 },
    { "id": "P4", "score": 1 }
  ],
  "deductionReasons": "教师修正OCR识别并重判确认满分",
  "reviewMode": "by_question"
}
```

#### 响应示例 JSON

```json
{
  "ok": true,
  "studentCode": "S112",
  "questionId": 20,
  "review": false,
  "manual": true,
  "remainingPendingCount": 11
}
```

---

### 3.7 Token 6 阶段统计规范说明（供后端返回 `usage` 数组统一遵循）

前端 `TokenMeterService` 已支持自动解析后端每次响应中的 `usage` 数组。为确保 6 大业务阶段精确归集，请后端在 `client.stats` 记录每次大模型调用时，统一携带 `phaseCategory` 枚举值：

| `phaseCategory` 标准枚举值 | 触发环节 |
| :--- | :--- |
| `"教材解析"` | 若后续引入视觉/大模型辅助解析复杂化学结构式教材题干时记录 |
| `"评分标准生成"` | `/suggest` 或 `/api/rubric/generate` 整章/单题生成评分标准 |
| `"图片识别"` | 独立盲识转录学生手写化学式、角标与补写区域（不含判分逻辑的纯识别调用） |
| `"AI语义判分"` | 初评或对照结构化采分点、等价表达进行语义赋分 |
| `"二次复核"` | 多轮分歧整页上下文复评，或人工复核页修改识别文本后的重判请求 |
| `"学生简评"` | 独立生成或批量润色学生个性化错因诊断简评 |

单条 `usage` 标准结构示例：

```json
{
  "phaseCategory": "图片识别",
  "phase": "P56 独立盲识转录",
  "ids": [17, 19, 20, 23],
  "tokens": 2640,
  "input": 2250,
  "output": 390,
  "cached": 1350,
  "seconds": 3.42
}
```
