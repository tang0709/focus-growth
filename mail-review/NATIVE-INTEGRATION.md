## 最新实现

原生流水线和合成验收已实现，参阅 LOCAL-RUNBOOK.md 与 HANDOFF.md 顶部；以下是早期阶段记录。真实邮箱首读、生产部署仍未进行。新增 MailRuntime/MailEnvelope/MailTaskSink/MailCloud/MailGrant/MailPreflight 与受限一次性 MailFirstReview 工具；禁止通过原有任务授权自动扩大邮件范围。

# Native integration progress — stage 2

The original core, Gmail collector and20 tests are unchanged. This stage adds MailReviewService and the three fixed /v1/mail routes behind existing authentication, trusted-device checks and a separate native mail-feature scope. Production remains fail-closed; no mail consent issuer or real provider has been enabled.

Mail summary, feedback and request ledger are persisted in one DPAPI-protected transaction file. Feedback uses snapshot revision CAS. Review request IDs deduplicate; concurrent jobs are refused. Unfinished jobs recover as failed rather than falsely successful. A missing provider refuses review before enqueue; no Gmail checkpoint is advanced. Raw body/attachment/credential fields are not accepted in the native summary projection.

Build succeeded with the Windows Framework compiler.14 synthetic native boundary checks pass; original20 Node tests pass unchanged. Real HTTP/browser integration and existing native/frontend end-to-end regression remain release gates. No existing running executable, production state.json or deployed main was changed.

Local Codex0.171.0-alpha.13.2 reports ChatGPT login; an ephemeral read-only structured synthetic call returned {ok:true} with gpt-6.2-sol. A first sandboxed invocation failed accessing the global state directory, while a normal-permission invocation succeeded without bypassing the child sandbox. Even ephemeral execution initialized global state and loaded user skills, so retention/tool isolation is NOT yet proven for real email. Do not process bodies until those gates pass. Local MCP inventory does not establish an unattended Gmail connector: current configured servers were codex_app(disabled), cua_repl, node_repl, rhino. Chat-side Gmail profile works, but is not a Windows scheduler authorization.

Next: Gmail Desktop OAuth readonly/DPAPI storage, synthetic-only tool-isolated CLI runner, transactional worker/cursor/task commit, scheduler08:00/catch-up, draft/question workflow, authenticated private mail store and cross-device queue, then live/privacy/browser acceptance. Existing grant scope does not cover new mail repository paths; obtain separate native scoped consent before real persistence. Do not send/archive/delete/accept invitations.
