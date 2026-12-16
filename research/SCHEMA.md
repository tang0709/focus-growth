# Focus & Growth Research Data Contract V1

This research module is an addition to the existing public Focus & Growth GitHub Pages website. Do not create a second site, change the task/timer storage, or use the existing Windows task-sync grant for academic data.

## Files and ownership

- research/data/config.json: versioned recommendations, weights, thresholds and confirmed interests.
- research/data/papers.json: canonical paper records, recommendation events and candidate pool, initially EMPTY.
- research/core.js: pure DOI/quality/scoring/import/prompt rules.
- research/app.js: independent browser UI, prompts, candidate collection, local draft journal.
- research/style.css: scoped UI styles matching the current Outlook-inspired dashboard.
- [Configuration Schema](data/config.schema.json) and [public archive Schema](data/papers.schema.json) describe the JSON structure. `contract.js` enforces cross-record and temporal rules, including normalized identity, weight totals and eligibility.

Local-only key: fg-research-v1 (fg-research-v1-test in syncTest=1), separate from start-workbench-v1. The paper module must not write the workbench store.

The repository and GitHub Pages are public. Never upload secrets, native tokens, private backups, real personal task/health/financial/visa information or PDFs that are not cleared for publication. Public research notes may remain accessible in Git history after removal.

## JSON examples

The committed research/data/papers.json is an empty archive; the following is SYNTHETIC SCHEMA ILLUSTRATION, not a real journal article:

~~~json
{
  "schemaVersion": 1,
  "revision": 0,
  "papers": [{
    "id": "doi:10.1234/demo.0001",
    "doi": "10.1234/demo.0001",
    "title": "Synthetic demonstration title",
    "storyTitle": "Example story hook",
    "sourceUrl": "https://doi.org/10.1234/demo.0001",
    "firstOnlineDate": "2026-01-01",
    "venue": "Synthetic Journal",
    "authors": ["A. Example"],
    "quality": {
      "type": "journal", "verified": false, "casZone": null, "jif": null,
      "dataYear": null, "source": null, "verifiedAt": null
    },
    "evaluations": {
      "core": {"level": "fulltext", "scores": {
        "novelty": 4.5, "relevance": 4, "evidence": 3.5, "inspiration": 4
      }, "reason": "Demonstration only"}
    },
    "summaryZh": "Demonstration only",
    "events": [],
    "status": "未阅读", "feedback": "", "notes": [], "deletedAt": null
  }],
  "candidates": []
}
~~~

The synthetic paper is explicitly NOT eligible for formal recommendations because its venue quality is unverified.

- DOI is normalized to lowercase and prefixed with doi: for canonical keys. If DOI is unavailable, only a stable official HTTPS/HTTP article URL is eligible as a key. Never fabricate a DOI.
- A paper has one master record and multiple append-only recommendation events. Each event needs an immutable `id`, `date` (YYYY-MM-DD), `track`, `configVersion`, `reason` and `batchId`. One batch can fill at most one core and one explore slot. A batch can leave a slot empty when no paper qualifies.
- Scores use novelty, relevance, evidence, inspiration, each 1–5 in 0.5 increments; two track-specific weighted overall ratings are computed, not stored as replacements for evidence.
- Configuration v3 (2026-12-02) restores full-text-first recommendations with up to one qualified abstract exception per batch (novelty and relevance ≥4.5, evidence and overall N/A); v2 historical strict events remain valid. Try lawful RMIT subscription access when available. When full text cannot be read, apply the explicit abstract-exception rule or keep a candidate without a recommendation event; slots may remain empty. Lawfully accessible RMIT Library subscription resources via the user's own signed-in session may be used subject to licence terms; do not store credentials, restricted PDFs or full text in the public archive. Record public source URL, reviewed sections/figure evidence and access limitations in the evaluation. Legacy v1 abstract-exception events remain immutable: evidence and overall are null, novelty/relevance >=4.5 and maximum one per batch. Historical rules without `perBatch` implicitly mean one; new strict snapshots include `perBatch:0`.
- To qualify for formal recommendation, journal must have independently confirmed CAS zone 1 or 2 or JIF >=10, or a conference must have verifiable recognized top tier. Include authoritative source, data year, checked date, and invalidate after 12 months.
- Missing quality evidence leaves a candidate without a recommendation event. Lead entries accept a DOI or an article URL. The browser checks the presence, age and separation of the supporting link. The researcher or retrieval workflow must independently verify the linked evidence.
- status: 未阅读 / 已浏览摘要 / 阅读中 / 已完成.
- feedback: 感兴趣 / 不感兴趣 / 值得精读.
- Deleted records remain with deletedAt set. Never automatically re-recommend until restored. Re-recommend only after >=90 days, still relevant and not thoroughly read.
- Each recommendation keeps immutable snapshots of the track `evaluation` (including raw scores), `quality` and scoring `rules`. During import the browser fills these fields from the paper and the verified active configuration, and rejects supplied snapshots that differ. A new recommendation also includes a shareable `originalAbstract`, a 600–900 character `summaryZh`, and three `readingQuestions.before` and `readingQuestions.after` items each. Current card scores use current weights. The archived event retains its historical scoring rules.

Paste `{"schemaVersion":1,"papers":[...]}` in the import dialog. Imports can supply publication metadata, evaluations and events. They preserve user-owned status, feedback, deletion, completion, notes and answers. Candidate entries become recommended only when a valid event is present. A validation error rejects the entire batch. Existing local data is retained if its historical events lack the snapshots required for public sync. Such records require an evidence-backed migration before publication.

## Direct recommendation return (2026-12-01)

A recommendation instruction explicitly authorizes the connected ChatGPT to append verified public recommendations to `research/data/papers.json` on `main` only. Read and compare the current configuration and archive, validate with `contract.js` and public projection, preserve prior records and events, use conditional blob SHA update, and verify the exact commit/readback before reporting success. Never publish private reading data or change tasks, credentials, configuration, or other files. Stop on mismatch or concurrent modification. Manual JSON import is retained only as a fallback when a verified recommendation cannot be written by the connector. Browser refresh remains independently validated; the idle, visible Today/Library view polls Pages for a changed archive and then invokes the existing coherent GitHub refresh. Pending local edits or conflicts defer automatic refresh. This is not an autonomous scheduler or an AI API.

## Data synchronization and trust

1. Refresh remote data. The browser reads a coherent GitHub `main` snapshot pinned to a commit and reads both Pages files independently. Failed or invalid reads keep validated local data and the last verified Pages snapshot. Without a GitHub baseline, validated Pages can populate a clean local view.
2. Resolve any overlapping field changes. The browser rebases disjoint changes on the latest blob, retains records omitted by the other side, and lets the user select a value for each overlapping field. Altered historical events require manual review. The four linked weights are selected as one group to preserve their total.
3. Copy an instruction. The browser stores a fixed operation ID, expected file blob SHA and exact target JSON. Use the **separately authorized** GitHub connector in the user's ChatGPT conversation. Read the current blob, perform an exact conditional update of that one file on `main`, then read it back at the new commit. On a different blob SHA, stop before writing. Refresh the browser, resolve any conflicts, and recreate the operation if the old one was never committed.
4. Paste the returned `{"operationId":"…","commitSha":"…","blobSha":"…"}`. Browser verification checks the one changed file, previous blob, resulting blob, exact JSON content and `main` ancestry. Pending operations survive refresh or offline use. Browser edits made after the snapshot stay pending. New recommendations require a verified current GitHub configuration and a resolved configuration queue.
5. Check the separate Pages version/revision and content comparison. Pages can lag an independently verified GitHub commit.

Personal notes, reading status and interest feedback use the separate [Windows private sync candidate](../windows-sync/RESEARCH-SYNC.md). Reading answers stay in the browser. The public projection preserves historical reading fields already present on the remote, but cannot update them from the browser. Publication metadata, public notes, research preferences, candidate leads and tombstones can appear in an explicit public operation. Review any legacy pending public snapshot before recreating it. Page rendering escapes imported text and validates outbound HTTP(S) links. Opening the original abstract can advance unread status to abstract browsed. Completion is manual.

## Next phase

The Windows academic scope, encrypted backups and 23:00 schedule are implemented in a separate candidate executable. Production authorization, activation and release remain separate decisions. The legacy Windows companion and its permissions remain independent.

## Shared research glossary (configuration v3)

`glossaryRequired: true` requires a nonempty per-paper `glossary` array on each new formal recommendation. Existing papers/events stay unchanged. Each entry has `term`, `english`, `aliases` (array), `definition` (plain Chinese), optional `example` and optional public `sourceUrl`. Include every necessary specialist term used in the analysis, short hook, abstract excerpt, titles and questions; never fabricate a reference. The website combines built-in common entries and paper-specific entries into a deduplicated searchable dictionary, matching literal text in paper cards and opening an accessible explanation dialog. No private reading data or account information belongs in glossary entries. A schema validator verifies format, not the scientific accuracy or semantic completeness of a definition.

## Unified literature archive (2026-12-16)

Existing public literature leads may be evaluated and stored as ordinary paper master records using the optional `review` object: `level` (fulltext, related-fulltext, abstract, metadata), `track`, `reviewedAt`, four `scores` (null for unassessable dimensions), `sources` (public URLs), and `origin` (exact original candidate snapshot). Incomplete records with review and no recommendation events may have null firstOnlineDate and empty evaluations. Preprints have quality.type=preprint and verified=false. Fulltext assessments may use ordinary evaluations even if venue/score eligibility fails. Related-version and preliminary reviews do not create formal evaluations or recommendation events; their composite score remains N/A. Formal recommendation event validation remains unchanged and still requires verified eligibility, a real firstOnlineDate, ordinary evaluation, and all previously required reading materials. A same-identity candidate matching the preserved origin is removed as redundant on import and merge; differing candidate edits are retained for reconciliation. All master records share the ordinary library card, status, notes, feedback, knowledge and filtering controls. Do not invent unverified DOI, dates, evidence, scores or abstracts. Preserve history and never treat these archival assessments as completion of today's recommendation task.
