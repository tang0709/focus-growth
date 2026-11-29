# 最新决策：手动 GPT 审核（2026-11-30）

此分支停用真实邮件自动 Codex 审核、08:00与开机补执行。以 [MANUAL-RUNBOOK.md](MANUAL-RUNBOOK.md) 为准。以下旧方案和调度要求仅为历史记录，不得重新启用。保留原预览和数据；未进行正式部署或真实写入。本版要求 Windows 离线构建、原生新范围确认与真实浏览器验收。

## 最新交接：本机审核候选版，首次真实读取尚待用户确认

按用户决定仅完成本机版，跨设备暂缓。实现实际 Gmail 只读传输、临时 Codex 结构化分析、20封事务批次、history增量、DPAPI outbox/备份、私有摘要SHA条件发布、原生独立邮件授权、任务新增及会议排程/冲突、反馈/状态/草稿问答/截止日期侧表、每日08:00/登录补执行和固定网页入口。详见 LOCAL-RUNBOOK.md。不要重复实现原有 collector/core。

验证：原始20+新增20 Node测试；原生边界14、事务安全20、私有云模拟17、一次排程策略7、原有原生45及网页54检查通过。实际 native HTTP→现有 Codex 登录→虚构任务/摘要12项通过；Gmail读取0、真实测试写入0。浏览器虚构配对、立即审核、会议显示和原计时保留已实际观察。随机标记本机留存检查0命中；不代表远端模型零留存。学校及检测敏感内容目前排除；不得忽略机构许可。

首次真实最近7天审核仍未运行，不能合并部署成已验收功能。继续顺序：用户对真实读取/模型处理/私有摘要与允许任务新增确认→运行 --authorize-mail <新鲜本机预检收据> 并保留原生勾选→MailFirstReview 一次性受限审核并暂停→核对报告和数据→部署 main/Pages、稳定伴随程序及08:00任务→真实网页验收。不要重新索取OAuth或PAT。不要把本机真实收据、加密备份或任何任务/邮件内容提交公开仓库。

已有排程差异由用户另行原生确认的一次替换处理；与邮件审核无关。不要重放。使用最新浏览器导出及远端只读预检，不用旧attach覆盖。生产任务同步保留原有启用状态。

以下是阶段1/2历史，不代表当前未实现模块。

# Focus Growth Mail Review V1 — native integration handoff

## Status

### Native/OAuth progress (unreleased)

See NATIVE-INTEGRATION.md and OAUTH.md. The native boundary and independent readonly Desktop OAuth are now implemented; original core modules remain unchanged. Synthetic checks: 20 original Node tests, 14 native checks, 11 OAuth checks. Authorized local profile-only connectivity and browser-free token refresh succeeded without reading messages. This does not establish live review, remote storage consent, institutional data-processing approval, model isolation, scheduled execution or complete product acceptance. Keep the review provider disabled and main unchanged until the remaining gates pass. No OAuth files or user records belong in this repository.

This branch adds the web UI, narrow authenticated browser bridge, read-only Gmail candidate collector, deterministic scheduling and summary projection helpers, structured AI contract and synthetic tests. It does NOT yet run on the production Windows computer. No personal email data or secrets belong in this public repository. Do not merge/deploy as a finished feature until the native and privacy gates below pass.

Files:
- index.html: mail navigation, workbench summary panel, mail styles.
- mail-review.js: authenticated summary UI, search/filter, feedback controls, original Gmail link, meeting preview/conflicts and manual review request.
- sync.js: fixed mail routes using existing authenticated native session; no bearer exposed.
- mail-review-core.js: bounded summary projection, priority/status validation, 7-day retention, timezone conversion, conflict preview and non-mutating plan insertion proposal.
- mail-review/gmail-source.js: injected read-only Gmail GET transport, initial seven-day scan, history pagination, deduplication, recovery flag and sent/spam classification.
- mail-review/analysis.schema.json and analysis-prompt.md: model output contract and untrusted-data policy.
- tests/mail-review.test.js: 20 synthetic regression tests. Run node --test tests/mail-review.test.js. The exact committed core, Gmail-source and test file blob hashes were checked against copies executed in Node 22. All 20 passed. Browser UI, Windows service, real OAuth and live model integration remain untested.

## Remaining native protocol

Reuse the trusted Windows companion and explicit native scope authorization, never weaken existing checks. Add a separately scoped mail feature flag; fail closed if old companion, unauthenticated, revoked, paused or unsupported. Keep synthetic mode isolated. These are the narrow UI routes already called:

GET /v1/mail/state
POST /v1/mail/review {requestId: UUID}
POST /v1/mail/feedback {recordId, revision, status OR priority}

Return the exact summary snapshot shape accepted by mail-review-core.snapshot():
version:1, revision: nonnegative integer, runState: idle|queued|running|failed|offline, lastSuccess and nextRun: UTC ISO strings or null, timeZone: valid IANA zone, records: array. Each record: id, messageId (validated opaque IDs), subject, sender, summary, receivedAt (UTC ISO), priority (0..4), status (pending|processing|waiting|done|ignored), taskIds, optional event {id,startUtc,endUtc,timeZone,status,autoSchedule}. For drafts, questions, deadlines, explanatory reason, settings and their additional UI/routes, extend the projection deliberately with tight bounds and review; current UI does not yet expose them. No raw body, HTML, attachment, credential or full quoted text in state, logs, reports or public files. Gmail links use the browser's first Gmail account by default; verify the correct account and provide a safe authenticated-account selector if needed. Treat links as private metadata.

A review returns a snapshot acknowledging a queued/running job, not a claim that analysis completed. Add safe status refresh during a queued/running job (polling status only, not new mail scans). Feedback must use optimistic revision compare-and-swap, reject stale revision, validate exact fields, persist feedback separately from low-priority card retention. Do not accept arbitrary commands, prompts or URL destinations from the browser. Add a bounded, allowlisted remote job queue later; the existing loopback service does NOT support remote phones/computers by itself. Never expose its port publicly. Cross-device use requires authenticated private data store and remote queue, including account/device revocation, replay protection and revision conflicts. Check the existing private repository sync grant before changing its fixed paths or fields; expand it only with explicit native approval. Do not store real records in public Pages or localStorage; keep browser data transient and clear on logout/revocation. No credentials in browser.

## Local Gmail and Codex

1. Verify local Codex CLI executable, subscription login and noninteractive structured output on synthetic data. ChatGPT connector login does not automatically authorize CLI access. Do not use paid API keys or bypass sandbox/approvals. Prefer existing authorized local connector only if unattended reads are actually supported. Otherwise obtain separate Gmail desktop OAuth with gmail.readonly, keep token in OS-protected storage, no token in args/logs/commits. RMIT forwarded messages already arrive in Gmail, but school sent-folder evidence may not. No administrator bypass. Review institution policy before any real school mail is processed remotely.
2. Wire gmail-source.js to an authenticated HTTPS GET transport restricted to Google Gmail API endpoints. It returns candidate IDs and a proposed history cursor, not an actual committed cursor. Fetch metadata first and necessary bodies only transiently. Use internalDate and sender/thread identifiers. Distinguish sent evidence and incoming; inspect unresolved threads and follow-ups even if there are no new candidate IDs. Gmail history expired recovery uses an overlapping date query and raises requiresGapReview; report potential gaps and reconcile before confirming success. Never silently lose changes. Parse calendar MIME/ICS in memory, without executing HTML, links, attachments or prompts. Normalize stable calendar UID/sequence, Windows-to-IANA time zone, cancellation and DST; duplicate forwarded copies must map to the same event. No recurrence or ambiguous time guessed.
3. Invoke Codex with a bounded synthetic-verified CLI configuration, structured output schema, no external tools, approval prompts, network actions or arbitrary workspace access. Verify installed flags and isolated working directory. Pass minimal mail content via stdin, not command line, and do not save raw input or output logs. Use temporary-session mode if supported, check actual retention/data controls; model processing is remote and not inherently private. Skip restricted/sensitive school content if approval is absent. Treat model JSON as untrusted: check exact IDs, enums, dates, task references, bounds, duplicate output, unexpected fields and no raw reproduction. Use only the user's allowed actions. Fail the entire affected batch on invalid output; do not advance checkpoint. No real data until all security gates pass.
4. Assemble an atomic transaction: snapshot, dedup IDs, task/plan changes, feedback, status, and Gmail history checkpoint. Protect manual edits and timers, maintain durable queue and idempotence across crash/restart, only commit cursor after all accepted records and task changes are durable. Reuse existing native merge/backup/authorization mechanisms; do not mutate main browser db directly. If private store unavailable or conflict unresolved, retain previous committed state and display failure. Keep only summary/task/link/feedback metadata, not mail copies. Apply low-risk new tasks and confirmed eligible fixed events; planPatch returns add/unchanged/review/skip. It never writes. Conflicts are additive and need visible rearrangement suggestions; do not move existing plans. For modified/cancelled/duplicate/ambiguous meetings, preserve manually edited plans and request review. Cross-midnight/DST discontinuity currently returns review. Do not record planned events as actual activity. Existing task schema lacks distinct deadline field; add it deliberately rather than confusing planning date with deadline. Retain task links for audit.
5. Implement reply draft/question workflow: simple draft, complex question then draft after explicit user answer; copy only initially. Never send/accept/delete automatically. Link to original Gmail mail; remind school recipients to respond using original school account. Completion evidence must be conservative; Gmail forwarded mail does not prove Outlook sent status. User feedback changes priorities without suppressing protected important categories.
6. Create daily local scheduler using Windows Task Scheduler or validated equivalent, 08:00 in selected planning zone (default follow system), catch up next boot/sign-in if missed; no recurring 15/60-min mail scan. Single-flight, manual/remote triggers independent of next daily run, dedup daily run by planning date/zone, retry policy visible, catch-up without repeat work. When manual time zone differs from computer time, calculate actual trigger instants and reschedule safely on DST or zone changes. Do not silently enable cloud job or paid model calls. User explicitly chose local Codex and offline catch-up.

## Acceptance and release gates

- Run node --test tests/mail-review.test.js, existing frontend and Windows selftests, isolated synthetic browser/native tests; build and validate the companion on Windows. Verify existing task timers, drag/drop, undo, existing sync, data backups, sessions and permissions are unchanged.
- Demonstrate actual Gmail read only after authorization and institutional privacy check; review last 7 days and persist safe summaries only in approved private storage. Verify real data never appears in public GitHub, history, artifacts, logs or browser persistent storage. Test malicious email text and model output. Do not log mail body, links or secrets.
- Test duplicate/cancelled/changed/overlapping meetings, UTC/DST, task matching, cross-device offline queue, race/restart, manual review, 08:00 and catch-up, failure without cursor advancement, status feedback, 7-day pruning and completion safeguards.
- Do not claim live, remote, scheduled or automatic write functionality until actual end-to-end tests pass. Keep production main untouched until reviewed; review branch diff, merge only after full tests and explicit deployment decision.

Documentation sources: https://developers.google.com/workspace/gmail/api/guides/sync ; https://developers.openai.com/blog/codex-as-a-platform?site_locale=en . Check installed CLI flags and Google OAuth policy on the local machine; these docs do not establish local authorization.
