# Codex handoff: Focus & Growth 研究文献 Phase 1

## 2026-11-30 接续开发状态

- 已合入当日最新 `main` 到本开发分支。工作台的指标展开、长期项目归档和邮件入口随基线保留。
- 已实现在现有科研页内的严格验证、不可变推荐历史、字段冲突选择、离线待提交快照、GitHub 提交回执回读和独立 Pages 状态。记笔记和阅读前后问答只用科研本地存储。
- 隔离的 Windows Chrome 和 Edge 已验证新旧页面交互。合成数据覆盖离线恢复、过期配置拦截、冲突与回执、08:00 提醒和多标签页。浏览器测试入口为 `node research/tests/windows-browser.cjs`，需要本机 Chrome、Edge 和 `playwright-core`。
- 正式 Pages 未发布科研文件。仍需单独确认后验证真实 GitHub connector 写入和 Pages 发布；P2 Windows 学术同步、23:00 定时写回及加密备份，以及 P3 精读、规划联动和关系网络继续待办。

以下是开发分支初次交接记录。

日期：2026-11-30
仓库：tang0709/focus-growth
待审查分支：feat/research-literature-phase1-20261130
目标：在原 GitHub Pages 工作台中加入科研文献模块，绝不另建第二个工作台。

## 已由 ChatGPT 写入开发分支的真实代码

1. index.html：新增原生导航“科研文献”，沿用原 fullview 模式。只增加少量导航、section、renderPage 分支及外部 CSS/JS 标签。现有任务与计时 JS 的逻辑不作重构。
2. research/core.js：独立数据引擎。DOI 规范化，HTTPS/HTTP URL 检验，四维评分，核心与探索独立权重及最低分，摘要级例外 N/A，期刊质量 12 个月过期判定，基础论文导入全批校验，DOI 合并与事件去重、软删除保护、08:00提醒判断、完整 GPT 检索指令构造。
3. research/app.js：浏览器“今日推荐、文献库、候选、研究兴趣、回收站”界面；合格论文卡片；阅读状态、明确兴趣反馈、本地笔记；新增 DOI/网址候选；JSON 粘贴校验导入；研究方向新增及暂停；配置权重调整与历史恢复；固定 ChatGPT 对话 URL；剪贴板导出明确 GitHub 同步指令；GitHub Pages JSON 拉取合并；08:00 网页提醒、稍后和当日静音。
4. research/style.css：作用域隔离的 Outlook 风格界面。
5. research/data/config.json 与 papers.json：前者保存已确认的初始规则，后者为空白文献库，未填任何虚构论文。
6. research/SCHEMA.md：数据定义、公开仓库隐私警示、真实同步边界和扩展点。
7. research/tests/core.test.cjs：全合成的核心规则测试。

本次开发中的关键安全约束：不触碰旧 start-workbench-v1，不使用旧任务/日历同步授权，不在浏览器放 PAT，不向公共 GitHub 提交用户现有个人数据，GitHub 成功提交与 Pages 可见状态分别处理，无法读取本地科研存储时拒绝覆盖。

## 已做过的验证

- 新增 core.js 和 app.js 与 index.html 既有内联 JavaScript 均通过语法解析。
- 33 条独立合成行为断言通过（在隔离 JavaScript 环境使用 URL shim）；检查 DOI、权重、摘要例外、资格阈值、质量过期、软删除合并、整批导入、提醒和 prompt。
- 使用最小 DOM 和公开 JSON 的 mock 进行初始研究面板烟雾测试，通过。
- 这些不是 Windows 浏览器、真实 GitHub Pages 部署、生产数据或本地原生桥的端到端验证。不得宣称部署完成。

## Codex 优先待办（按顺序）

P0. 拉取目标分支最新提交与 main，读取 AGENTS.md 和 windows-sync/README.md。对照本 PR 审查差异。运行已有测试和 node research/tests/core.test.cjs，并在真实 Chrome/Edge 中验证“科研文献”导航。特别测试 import modal、粘贴指令、长摘要、XSS、候选状态、配置修改及恢复、08:00 reminder、浏览器刷新与多标签页编辑；不使用真实工作记录测试。

P1. 完成真正可核验的 GitHub 研究数据同步闭环：新学术数据范围、SHA 条件写入、冲突解决、保存回执、角色字段所有权与离线队列。需复用现有安全原则，但不能默认复用任务同步授权。配置 dirty 时推荐前先同步，收不到确认必须停止；用户已确定这一规则。网页版静态前端不能无凭据主动 push。通过用户明确授权的 ChatGPT GitHub connector 或另行授权的 Windows 原生桥实现。

P1. 为 papers.json / config.json 添加严格 Schema 和导入后复核。要保证候选与正式推荐区分、单批摘要例外最多1篇、核心/探索各占一个位置、重荐至少90天（未精读）、期刊质量独立来源与年份。支持多次推荐的 Append-only events 与历史分数版本。前端目前做了基础校验，尚非完整的业务事务验证。

P1. 增加 UI 的日期范围、期刊/作者/主题组合筛选，明确当前 Pages revision 与已提交 commit SHA；定义拉取失败回退；展示真实 journal verification source、original abstract、中文约600–900字摘要、阅读前/后问题独立可编辑答案；增加自动阅读状态但不得将浏览等同于精读。

P2. Windows 23:00 已授权学术笔记同步与手动同步、加密本地备份、离线队列、来源修订和 field-level conflicts。默认不要立即启用真实写权限，单独取得确认。可选择 GitHub 应用授权方式替代新 PAT，但绝不在公开 JS 中放令牌。

P3. 深度精读本地 PDF/Markdown（文献图片须注意版权）、研究问题与时间规划联动、论文关系网络和统计。

## 已知局限

- 本分支暂未合并 main，因此正式 Pages 尚看不到新模块。浏览器里的科研远程文件只有合并发布后才可读取。
- 网站按钮复制 GPT 推荐/同步提示词并可打开固定对话，但不能直接替用户向 ChatGPT 发送消息，不应描述成自动推荐。
- 初版笔记、评分偏好和本地科研档案仅本地持久化；无法直接 GitHub 写入。复制指令不是云端写入的成功回执。
- 学术质量和全文的真实性需要 ChatGPT 实际检索核实，代码不能凭空创造论文。
- 现有邮箱功能与科研模块应互不影响，注意全局事件和页面渲染的回归测试。
- 只保留短期候选/文献零初始库。不得批量虚构历史论文。

## 完成标准与交付

提供测试报告、浏览器截图或录像、真实只读配置/论文拉取记录（不能包含用户私有数据）、安全评估、差异说明和可回滚方案。未确认正式站点稳定前不得将此 PR 自动合并，不覆盖正在进行的其他开发分支。功能合并、Windows 桥接授权及生产数据迁移要分别审批。
