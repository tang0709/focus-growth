# Windows private research sync candidate

This Phase 2 branch builds a separate Windows companion for paper notes, reading status and interest feedback. Draft PR #17 remains the Phase 1 review branch.

## Data and authorization

- The fixed cloud target is the existing file `sync/research-v1.json` on `main` in the private repository `tang0709/focus-growth-data`. The native service verifies repository owner/name and privacy and rejects missing files, invalid contents, revisions that go backwards and removal of previously observed fields.
- The only private record fields are `note`, `status` and `feedback`, indexed by DOI or publication URL. Reading questions, workbench tasks, timers, email and public publication metadata use their existing stores.
- The separate Windows credential entry is `FocusGrowthResearch/GitHub`. The program never requests the task/mail credential entry. The research grant is bound to this installation and the fixed repository/file. Its native dialog grants scope while paused. The separate native enable action starts future cloud access.
- The independent browser trust lives under its own WebCrypto proof domain and IndexedDB database. Approve a research pairing in the native dialog. Short-lived bearers stay in memory. The research bridge listens only on loopback port 18431 and accepts the exact Pages origin. The legacy task and mail bridge keeps its own sessions and port.
- Browser data remains in its existing research store, including a durable outbox. Windows state, grant, in-flight request and checkpoints are protected by DPAPI CurrentUser. Backups are verified by decryption and digest. Local notes and fresh reading status/feedback are excluded from the public archive payload. Historical reading fields already public in Git history remain there.

## Scheduling and conflicts

Run the candidate according to the approved rollout. While it runs in the tray, it processes the due Windows-local 23:00 batch once per date. The most recent missed batch is caught up when the companion returns. The browser can close after its edits have reached Windows. If Windows was unavailable while an edit was saved, reopen a paired research tab to deliver the browser outbox.

The browser manual request is durable and stages local drafts before asking Windows to run. A native manual button processes edits that have already arrived. On a cloud conflict, review the per-field values and choose one explicitly. An unresolved field holds the batch. After all conflict choices are applied, the native queue retries. Scope revocation and pause keep local data and backups.

Cloud writes require the previously observed file SHA. The native transport verifies the new bytes, Git blob, commit, parent file SHA, sole changed path and main ancestry. An operation whose response is lost is recovered from private file history before retrying. A stale browser edit requires an explicit field choice even when the editor was open before a later pull.

## Build and tests

From the repository root, run `windows-sync/build-research.ps1 -OutputDirectory <isolated-directory>` on Windows. This produces `FocusGrowthResearch.exe`. The candidate entry requires `--candidate`. Compiling never starts the candidate or creates production permissions.

Pass `-BuildSyntheticTests` to compile `ResearchTests.exe` and `ResearchBrowserFixture.exe`. The native checks use synthetic states and an in-memory HTTP handler. The browser fixture exposes the native research bridge at port 18432 and uses a synthetic encrypted cloud. Run the native checks with an absolute scratch directory argument. Run `node research/tests/windows-native-browser.cjs` with `FG_RESEARCH_FIXTURE` set to the fixture executable and `FG_RESEARCH_TEST_DIR` to a scratch directory. The browser test requires Chrome, Edge and `playwright-core`. `FG_PLAYWRIGHT` may point to the installed package.

## Release acceptance

Production requires independently approved credential setup and pre-provisioning of the private file, starting from schema `{"schemaVersion":1,"revision":0,"operationId":null,"records":{}}` when there is no preexisting data. The candidate only updates an existing file. Before activation, verify real Pages-to-loopback browser policy and the separate authorization dialog. Approve production activation separately from grant issuance and any future PR merge.

Browser drafts use the browser profile's storage protections. Clearing that profile before a draft is delivered loses the browser-only copy. The companion needs to run to perform the 23:00 job. DPAPI backups are written to this Windows user account and are intentionally unsuitable for cross-device restore. The private document is limited to 220,000 UTF-8 bytes with a distinct native queue limit. Large outboxes remain staged in the browser when native limits are reached. Same-origin scripts on the Pages domain share the browser trust boundary. GitHub credentials operate at repository granularity even though this transport enforces the one-file allowlist.
