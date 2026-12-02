"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const C = require("../core.js");
const V = require("../contract.js");
const S = require("../sync.js");
const config = C.clone(C.DEFAULT_CONFIG);
const empty = {schemaVersion:1,revision:0,updatedAt:null,papers:[],candidates:[],recommendationEvents:[],journalCache:[]};
const day = "2026-11-30";
const sha = character => character.repeat(40);
const full = { novelty: 4.5, relevance: 4.5, evidence: 4, inspiration: 4.5 };

function paper(doi = "10.1234/synthetic", track = "core", date = day) {
  return {
    doi, title: "Synthetic title", venue: "Synthetic Journal", authors: ["Synthetic Author"],
    keywords: ["fixture"], firstOnlineDate: "2026-01-01", sourceUrl: "https://example.org/source/" + doi,
    quality: {type: "journal", verified: true, casZone: 1, jif: null, dataYear: 2025,
      source: "https://example.org/quality", verifiedAt: "2026-01-01"},
    evaluations: {[track]: {level: "fulltext", scores: {...full}}}, originalAbstract: "Synthetic abstract",
    summaryZh: "合成测试".repeat(150), readingQuestions: {before: ["A", "B", "C"], after: ["D", "E", "F"]},
    events: [{id: doi + "-" + date, date, track, configVersion: 1, batchId: "batch-" + date, reason: "Synthetic reason"}]
  };
}
const load = (papers, current = empty, cfg = config, date = day) =>
  V.importPapers({schemaVersion: 1, papers}, current, cfg, date, S.equal);

test("public defaults pass strict validation and unknown fields fail", () => {
  assert.equal(V.config(config), config);
  assert.equal(V.archive(empty, day), empty);
  assert.throws(() => V.config({...config, auth: "SYNTHETIC"}), /config/);
  assert.throws(() => V.config({...config, retryDays: 89}), /rules/);
  assert.throws(() => load([null]), /import/);
  assert.throws(() => load([{...paper(), authors: "<img src=x>"}]), /fields/);
});
test("batch slots, exception limit and dates are checked transactionally", () => {
  const first = paper(), second = paper("10.1234/second", "explore");
  assert.equal(load([first, second]).papers.length, 2);
  assert.throws(() => load([first, paper("10.1234/second")]), /batch/);
  assert.throws(() => load([paper("DOI:10.1234/SYNTHETIC"), first]), /\.id/);
  for (const item of [first, second]) {
    const entry = Object.values(item.evaluations)[0];
    entry.level = "abstract-exception"; entry.scores.evidence = null;
  }
  assert.throws(() => load([first, second]), /abstractException/);
  assert.throws(() => load([first, second], empty, config, "2026-11-29"), /events/);
  const current = load([first]);
  assert.throws(() => load([second], current), /abstractException/);
  assert.equal(current.papers.length, 1);
});
test("quality must be recent and separately sourced; recommendation requires reading material", () => {
  const draft = paper();
  assert.throws(() => load([{...draft, quality: {...draft.quality, source: draft.sourceUrl}}]), /events/);
  assert.throws(() => load([{...draft, quality: {...draft.quality, dataYear: 2027}}]), /papers/);
  assert.throws(() => load([{...draft, summaryZh: "短"}]), /readingMaterial/);
  assert.throws(() => load([{...draft, quality: {...draft.quality, dataYear: 2023, verifiedAt: "2024-01-01"}}]), /eligibility/);
});
test("history snapshots are immutable; 90 days and completion are enforced", () => {
  const original = paper(undefined, "core", "2026-08-31");
  const saved = load([original]);
  const newer = paper();
  assert.throws(() => load([paper(undefined, "core", "2026-11-28")], saved), /retryDays/);
  const rerun = load([newer], saved);
  assert.equal(rerun.papers[0].events.length, 2);
  assert.deepEqual(rerun.papers[0].events[0], saved.papers[0].events[0]);
  const tampered = C.clone(saved.papers[0]);
  tampered.events[0].reason = "Altered";
  assert.throws(() => load([tampered], saved), /immutable/);
  saved.papers[0].status = "已完成";
  assert.throws(() => load([newer], saved), /events.new/);
  saved.papers[0].status = "未阅读";
  saved.papers[0].deletedAt = "2026-11-29T00:00:00.000Z";
  assert.throws(() => load([newer], saved), /events.new/);
});
test("import ownership, candidate promotion, and private projection", () => {
  const first = paper(undefined, "core", "2026-08-31");
  const candidate = C.createCandidate(first.doi, "2026-08-20T00:00:00.000Z");
  const saved = load([{...first, status: "已完成", feedback: "感兴趣"}], {...empty, candidates: [candidate]});
  assert.equal(saved.papers[0].status, "未阅读");
  assert.equal(saved.papers[0].feedback, "");
  assert.equal(saved.candidates[0].status, "已推荐");
  saved.papers[0].notes = [{origin: "local", text: "private", updatedAt: "2026-11-29T00:00:00.000Z"}];
  saved.papers[0].answers = {before: ["private"]};
  const synced = S.project(saved.papers, saved.candidates, saved);
  assert.equal(JSON.stringify(synced).includes("private"), false);
  assert.equal(saved.papers[0].notes.length, 1);
  assert.throws(() => V.archive(saved, day, false), /fields/);
  assert.throws(() => V.archive({...empty, candidates: [{...candidate, status: "已推荐"}]}, day), /candidates/);
  const lead = load([{...first, events: []}]);
  assert.equal(lead.candidates[0].status, "待推荐");
  assert.deepEqual(lead.papers[0].events, []);
});
test("three-way merge preserves unrelated records and prompts only on overlapping fields", () => {
  const base = load([paper()]);
  const local = C.clone(base), remote = C.clone(base);
  local.papers[0].status = "阅读中";
  remote.papers[0].title = "Remote title";
  const merged = S.merge("papers", base, local, remote);
  assert.equal(merged.conflicts.length, 0);
  assert.equal(merged.value.papers[0].status, "阅读中");
  assert.equal(merged.value.papers[0].title, "Remote title");
  remote.papers[0].status = "已完成";
  const clash = S.merge("papers", base, local, remote);
  assert.equal(clash.conflicts.length, 1);
  assert.equal(S.merge("papers", base, local, remote, {[clash.conflicts[0].key]: "remote"}).value.papers[0].status, "已完成");
  assert.equal(S.merge("papers", base, local, empty).value.papers.length, 1);
  remote.papers[0].events[0].reason = "replaced";
  assert.equal(S.merge("papers", base, local, remote).conflicts.some(c => c.immutable), true);
});
test("public research snapshots exclude current private reading fields", () => {
  const current = load([paper()]);
  const local = current.papers[0];
  local.status = "阅读中";
  local.feedback = "值得精读";
  local.thoroughlyReadAt = "2026-11-29T00:00:00.000Z";
  const fresh = S.project(current.papers, [], empty).papers[0];
  for (const field of ["status", "feedback", "thoroughlyReadAt"]) assert.equal(Object.hasOwn(fresh, field), false);
  const previous = {...fresh, status: "已浏览摘要", feedback: ""};
  const updated = S.project(current.papers, [], {...empty, papers: [previous]}).papers[0];
  assert.equal(updated.status, previous.status);
  assert.equal(updated.feedback, previous.feedback);
  assert.equal(Object.hasOwn(updated, "thoroughlyReadAt"), false);
});
test("receipt verifies commit, parent blob, content, fixed path and branch reachability", async () => {
  const operation = {id: "test", kind: "config", baseSha: sha("a"), value: {...config, version: 2}};
  const receipt = {operationId: "test", commitSha: sha("c"), blobSha: sha("b")};
  const path = "research/data/config.json";
  const file = (blob, value) => ({sha: blob, type: "file", encoding: "base64",
    content: Buffer.from(JSON.stringify(value)).toString("base64")});
  const mocks = {
    ["/commits/" + sha("c")]: {sha: sha("c"), parents: [{sha: sha("d")}], files: [{filename: path, status: "modified", sha: sha("b")}]},
    ["/contents/" + path + "?ref=" + sha("d")]: file(sha("a"), config),
    ["/contents/" + path + "?ref=" + sha("c")]: file(sha("b"), operation.value),
    ["/compare/" + sha("c") + "...main"]: {merge_base_commit: {sha: sha("c")}, status: "ahead"}
  };
  const fetch = async url => ({ok: true, json: async () => mocks[url.split("focus-growth")[1]]});
  assert.deepEqual((await S.verify(operation, receipt, fetch)).value, operation.value);
  await assert.rejects(S.verify(operation, {...receipt, operationId: "wrong"}, fetch), /不匹配/);
  mocks["/contents/" + path + "?ref=" + sha("c")] = file(sha("b"), config);
  await assert.rejects(S.verify(operation, receipt, fetch), /回读/);
  mocks["/contents/" + path + "?ref=" + sha("c")] = file(sha("b"), operation.value);
  mocks["/compare/" + sha("c") + "...main"].status = "diverged";
  await assert.rejects(S.verify(operation, receipt, fetch), /回读/);
});


test("strict fulltext policy rejects new abstract events and preserves historical snapshots", () => {
  const strict = {...config, version:2, specialAbstract:{...config.specialAbstract,perBatch:0}};
  assert.equal(V.config(strict),strict);
  const historical = paper("10.1234/old-abstract");
  historical.evaluations.core.level="abstract-exception";
  historical.evaluations.core.scores.evidence=null;
  const saved = load([historical]);
  V.archive(saved,day,true);
  V.compatible(saved,strict,S.equal);
  const fresh = paper("10.1234/new-abstract","core","2026-12-02");
  fresh.events[0].configVersion=2;
  fresh.evaluations.core.level="abstract-exception";
  fresh.evaluations.core.scores.evidence=null;
  assert.throws(()=>load([fresh],saved,strict,"2026-12-02"),/fulltextRequired/);
  const candidate = {...fresh,events:[]};
  assert.equal(load([candidate],saved,strict,"2026-12-02").candidates.length,1);
  fresh.evaluations.core.level="fulltext"; fresh.evaluations.core.scores.evidence=4;
  const next=load([fresh],saved,strict,"2026-12-02");
  assert.deepEqual(next.papers[0].events[0],saved.papers[0].events[0]);
  assert.equal(next.papers[1].events[0].rules.perBatch,0);
  V.compatible(next,strict,S.equal);
  next.papers[1].events[0].evaluation.level="abstract-exception";
  next.papers[1].events[0].evaluation.scores.evidence=null;
  assert.throws(()=>V.archive(next,"2026-12-02",true),/eligibility/);
});


test("v3 permits qualified abstract exception, requires glossary, retains strict history",()=>{
 const cfg={...config,version:3,glossaryRequired:true,specialAbstract:{...config.specialAbstract,perBatch:1}};
 V.config(cfg);
 const entry=paper("10.1234/glossary","core","2026-12-02");entry.events[0].configVersion=3;
 entry.evaluations.core.level="abstract-exception";entry.evaluations.core.scores.evidence=null;
 assert.throws(()=>load([entry],empty,cfg,"2026-12-02"),/glossaryRequired/);
 entry.glossary=[{term:"应变",english:"Strain",aliases:["strain"],definition:"相对变形程度。"}];
 const result=load([entry],empty,cfg,"2026-12-02");assert.equal(result.papers[0].glossary.length,1);
 V.compatible(result,cfg,S.equal);
 const malformed=C.clone(entry);malformed.glossary[0].sourceUrl="javascript:alert(1)";
 assert.throws(()=>load([malformed],empty,cfg,"2026-12-02"),/fields/);
 const duplicated=C.clone(entry);duplicated.glossary.push(duplicated.glossary[0]);
 assert.throws(()=>load([duplicated],empty,cfg,"2026-12-02"),/fields/);
});
