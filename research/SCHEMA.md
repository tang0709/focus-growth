# Focus & Growth Research Data Contract V1

This research module is an addition to the existing public Focus & Growth GitHub Pages website. Do not create a second site, change the task/timer storage, or use the existing Windows task-sync grant for academic data.

## Files and ownership

- research/data/config.json: versioned recommendations, weights, thresholds and confirmed interests.
- research/data/papers.json: canonical paper records, recommendation events and candidate pool, initially EMPTY.
- research/core.js: pure DOI/quality/scoring/import/prompt rules.
- research/app.js: independent browser UI, prompts, candidate collection, local draft journal.
- research/style.css: scoped UI styles matching the current Outlook-inspired dashboard.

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
- A paper has one master record and multiple append-only recommendation events with immutable event IDs, dates, track, configuration version, reason and optional batch ID. It may be scored under core and explore but occupy only one slot per batch.
- Scores use novelty, relevance, evidence, inspiration, each 1–5 in 0.5 increments; two track-specific weighted overall ratings are computed, not stored as replacements for evidence.
- For level=abstract-exception, evidence MUST be null, overall MUST be null, novelty and relevance must each be >=4.5. At most one such paper in each two-recommendation batch.
- To qualify for formal recommendation, journal must have independently confirmed CAS zone 1 or 2 or JIF >=10, or a conference must have verifiable recognized top tier. Include authoritative source, data year, checked date, and invalidate after 12 months.
- Missing quality evidence is a candidate, not formally qualified. User-added leads can enter candidates regardless of quality.
- status: 未阅读 / 已浏览摘要 / 阅读中 / 已完成.
- feedback: 感兴趣 / 不感兴趣 / 值得精读.
- Deleted records remain with deletedAt set. Never automatically re-recommend until restored. Re-recommend only after >=90 days, still relevant and not thoroughly read.
- Each recommendation keeps its historical configuration version. Changing weights may recalculate the displayed aggregate from existing four scores, preserving historical raw scores.

## Data synchronization and trust

The public static webpage has no GitHub PAT and cannot silently write to GitHub. The initial UI copies a complete ChatGPT instruction. In that authorized conversation, ChatGPT should fetch the latest GitHub blobs, compare versions and SHA, merge owned fields without erasing user notes/deletions, commit with a conditional SHA and read back the result. A copy action is NOT a success receipt. If configuration is dirty, it must be committed and confirmed before new paper recommendations are generated, otherwise stop. GitHub committed and published Pages-visible are different states; query freshness separately.

Remote read must never erase local unsent edits or infer deletion from empty JSON. Browser Markdown is displayed as escaped plain text; outbound URLs require validated HTTP(S) protocols. A Windows academic sync scope, 23:00 write-back, conflict UX and automatic sync receipts need further native implementation and user approval. Do not silently reuse the existing task-sync authorization.

## Next phase

Phase 1 branch implements standalone research tab, data structures, candidate add, local DOI archive import, reading statuses, interest signals, versioned local weights, 08:00 reminder, DOI-aware ChatGPT prompts and visible remote refresh. Further work: explicit Github sync receipts/field conflict handling, richer metadata and filtering, native academic sync, full-text PDF/figure study, notes time versions, task links and cross-paper graph.
