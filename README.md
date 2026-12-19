# AutoGrading

面向高中化学校本作业的 Windows 录入与评阅助手。支持 Word 章节解析、匿名批量拍摄、单双页分轮、缺页补拍、DeepSeek 批改和人工改分。

## 本地运行

1. 安装 Windows 桌面版 Microsoft Word、Python 3.11 或 3.12（含 py 启动器）和 Edge 或 Chrome。
2. 在仓库根目录创建「校本答案」文件夹，放入一份文件名含「习题」和一份含「答案」的可信 DOCX。解析器按本校教材的数字章节标题、页眉页码和题号布局设计。其他版式需调整 catalog.py。
3. 双击「启动批改助手.cmd」。首次启动会联网安装 Python 依赖，并通过 Word 在本机生成教材索引和 PDF。运行时保留控制台窗口。
4. 进入教材与章节管理，核对题号、页码和参考答案。选择章节、人数及批次根目录，连接摄像头后按 F8 拍照。前端使用浏览器摄像头接口。
5. 批改前核对每题分值。默认整页模式暂定每题 1 分。点击开始批改并确认后，学生作业和参考材料将发送至 DeepSeek，可能产生费用。请确保有权处理这些数据。评分结果在对应学生目录保存。

直接打开 prototype.html 可查看模拟数据界面。真实批改需要启动本地服务。

## 数据与可选配置

教材、答案、学生照片、成绩和 API 密钥不随仓库分发。请勿将这些数据提交到 Git。批次目录建议选在仓库之外。

原版 2.2.1.3 的局部切题模式需要匹配的教材版本和本地文件 engine/rubric.txt、engine/Page54/context.json、engine/Page54/ref.png、engine/Page54/ref55.png、engine/Page54/ref56.png。准备好后重新解析。缺少这些材料时使用整页模式。

## 测试

生成教材索引后运行 python test_local.py。前端测试需要 Node.js、Playwright 和 Edge，分别运行 node station.test.cjs 和 node work.test.cjs。测试使用模拟评分，不调用付费模型。
