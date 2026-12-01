"use strict";
const assert = require("node:assert/strict");
const C = require("../core.js");
const cfg = C.clone(C.DEFAULT_CONFIG);
const full = { novelty: 4, relevance: 5, evidence: 3, inspiration: 4 };
const abstract = { novelty: 5, relevance: 4.5, evidence: null, inspiration: 4.5 };
const quality = { type: "journal", verified: true, casZone: 1, jif: null,
  source: "https://example.org/journal-facts", dataYear: 2026, verifiedAt: "2026-11-01" };
function article(level, scores) {
  return { doi: "DOI:10.1234/FOO", title: "Synthetic demonstration",
    firstOnlineDate: "2026-11-20", quality: quality,
    evaluations: { core: { level: level, scores: scores } }, status: "未阅读" };
}
assert.equal(C.normalizeDoi("https://doi.org/10.1000/Foo."), "10.1000/foo");
assert.equal(C.normalizeDoi("javascript:alert(1)"), "");
assert.equal(C.keyOf({doi:"10.1000/BAR"}), C.keyOf({doi:"https://doi.org/10.1000/bar"}));
assert.equal(C.safeUrl("javascript:alert(1)"), "");
assert.equal(C.safeUrl("https://example.com/example").startsWith("https://"), true);
assert.equal(C.weightedScore(full, cfg.tracks.core.weights, "fulltext"), 4.1);
assert.equal(C.weightedScore(full, cfg.tracks.explore.weights, "fulltext"), 3.95);
assert.equal(C.weightedScore(abstract, cfg.tracks.core.weights, "abstract-exception"), null);
assert.equal(C.eligibility(article("fulltext",full), "core",cfg,"2026-11-30").ok, true);
assert.equal(C.eligibility(article("abstract-exception",abstract), "core",cfg,"2026-11-30").ok, true);
assert.equal(C.eligibility(article("abstract-exception",{...abstract,novelty:4}),"core",cfg,"2026-11-30").ok,false);
assert.equal(C.qualityValid({...quality, casZone:3, jif:9},cfg,"2026-11-30"),false);
assert.equal(C.qualityValid({...quality, verifiedAt:"2024-01-01"},cfg,"2026-11-30"),false);
assert.equal(C.dateOnly("2026-02-30"),null);
assert.equal(C.validatePaper(article("fulltext",full)).length,0);
assert.ok(C.validatePaper(article("abstract-exception",{...abstract,evidence:4})).length);
const original = C.normalizePaper({...article("fulltext",full),feedback:"感兴趣",status:"阅读中",notes:[{text:"Local"}],events:[{id:"e1",date:"2026-11-20"}],deletedAt:"2026-11-29"});
const update = C.normalizePaper({...article("fulltext",full),title:"New title",events:[{id:"e1",date:"2026-11-20"},{id:"e2",date:"2026-11-30"}]});
const merged = C.mergePapers([original],[update])[0];
assert.equal(merged.title,"New title");
assert.equal(merged.status,"阅读中");
assert.equal(merged.feedback,"感兴趣");
assert.equal(merged.notes[0].text,"Local");
assert.equal(merged.deletedAt,"2026-11-29");
assert.equal(merged.events.length,2);
assert.equal(C.importBundle({schemaVersion:1,papers:[article("fulltext",full),article("fulltext",full)]},[]).ok,false);
assert.equal(C.importBundle({schemaVersion:1,papers:[article("fulltext",full)]},[]).ok,true);
assert.equal(C.importBundle({schemaVersion:2,papers:[]},[]).ok,false);
assert.equal(C.createCandidate("10.1000/example").status,"待推荐");
assert.equal(C.shouldRemind({},new Date(2026,10,30,7,59),cfg),false);
assert.equal(C.shouldRemind({},new Date(2026,10,30,8,0),cfg),true);
assert.equal(C.shouldRemind({mutedDate:"2026-11-30"},new Date(2026,10,30,8,0),cfg),false);
assert.equal(C.shouldRemind({lastPromptedDate:"2026-11-30",snoozeUntil:new Date(2026,10,30,9,0).getTime()},new Date(2026,10,30,8,30),cfg),false);
const prompt = C.recommendationPrompt(cfg,[original],"default","",true);
assert.ok(prompt.includes("必须先写入并验证"));
assert.ok(prompt.includes("10.1234/foo"));
assert.ok(prompt.includes("不得改动网页任务数据"));
const directPrompt = C.recommendationPrompt(cfg,[original],"default","",false);
assert.ok(directPrompt.includes("无须用户复制 JSON 或再次确认"));
assert.ok(directPrompt.includes("仅允许通过 GitHub 连接器更新 tang0709/focus-growth 的 main 分支 research/data/papers.json"));
assert.ok(directPrompt.includes("blob SHA 条件写入"));
assert.ok(directPrompt.includes("严禁公开个人笔记"));
assert.ok(directPrompt.includes("手动导入备用"));
assert.ok(!directPrompt.includes("用户将从网页确认所需公开写入"));
console.log("Research Phase 1 core tests passed: DOI, URL, scores, threshold, exception, expiry, merge, delete, import, reminder and prompt");
