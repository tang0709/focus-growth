(function (root) {
  "use strict";
  var C = typeof module === "object" && module.exports ? require("./core.js") : root.FGResearchCore;
  var tracks = ["core", "explore"];
  var own = (object, field) => Object.prototype.hasOwnProperty.call(object, field);
  var shape = (value, fields) => !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).every(key => fields.includes(key));
  var str = (value, max) => typeof value === "string" && value.length <= max;
  var nonempty = (value, max) => str(value, max) && !!value.trim();
  var list = (value, max, test) => Array.isArray(value) && value.length <= max && value.every(test);
  var integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
  var instant = value => typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
  var url = value => typeof value === "string" && /^https?:\/\//i.test(value) && !!C.safeUrl(value);
  var version = value => integer(value, 1, Number.MAX_SAFE_INTEGER);
  var stamp = value => value === null || instant(value);
  var identifier = value => nonempty(value, 200) && !/[\u0000-\u001f]/.test(value);
  var feedback = ["", "感兴趣", "不感兴趣", "值得精读"];
  function ensure(condition, path) { if (!condition) throw new Error(path + " 格式或业务规则不合法"); }

  function config(value) {
    ensure(shape(value, ["schemaVersion", "version", "updatedAt", "tracks", "specialAbstract",
      "journalVerificationMonths", "retryDays", "dailyTime", "snoozeMinutes", "interests", "glossaryRequired"]) &&
      (!own(value,"glossaryRequired") || typeof value.glossaryRequired === "boolean") &&
      value.schemaVersion === 1 && version(value.version) && stamp(value.updatedAt) &&
      shape(value.tracks, tracks), "config");
    for (var track of tracks) {
      var t = value.tracks[track];
      ensure(shape(t, ["label", "weights", "minOverall", "minEvidence"]) && nonempty(t.label, 100) &&
        shape(t.weights, C.DIMENSIONS) && C.validWeights(t.weights) && C.validHalf(t.minOverall) &&
        C.validHalf(t.minEvidence), "config.tracks." + track);
    }
    var a = value.specialAbstract;
    ensure(shape(a, ["minNovelty", "minRelevance", "perBatch"]) && C.validHalf(a.minNovelty) &&
      C.validHalf(a.minRelevance) && a.minNovelty >= 4.5 && a.minRelevance >= 4.5 && [0, 1].includes(a.perBatch) &&
      value.journalVerificationMonths === 12 && value.retryDays === 90 && value.dailyTime === "08:00" &&
      integer(value.snoozeMinutes, 10, 1440), "config.rules");
    ensure(list(value.interests, 200, item =>
      shape(item, ["id", "label", "keywords", "track", "enabled", "priority", "source"]) &&
      identifier(item.id) && nonempty(item.label, 100) && list(item.keywords, 20, word => nonempty(word, 200)) &&
      tracks.includes(item.track) && typeof item.enabled === "boolean" && integer(item.priority, 1, 5) &&
      ["user", "user-confirmed-web"].includes(item.source)), "config.interests");
    ensure(new Set(value.interests.map(i => i.id)).size === value.interests.length, "config.interests.id");
    return value;
  }

  function quality(q) {
    return shape(q, ["type", "verified", "casZone", "jif", "dataYear", "source", "verifiedAt",
      "tier", "tierSource", "topTierVerified"]) && ["journal", "conference", "preprint"].includes(q.type) && (q.type !== "preprint" || q.verified === false) &&
      typeof q.verified === "boolean" && (q.casZone == null || integer(q.casZone, 1, 4)) &&
      (q.jif == null || (Number.isFinite(q.jif) && q.jif >= 0)) &&
      (q.dataYear == null || integer(q.dataYear, 1900, 9999)) && (q.source == null || url(q.source)) &&
      (q.verifiedAt == null || C.dateOnly(q.verifiedAt)) && (q.tier == null || nonempty(q.tier, 100)) &&
      (q.tierSource == null || url(q.tierSource)) && (q.topTierVerified == null || typeof q.topTierVerified === "boolean") &&
      (!q.verified || (q.source && q.verifiedAt && q.dataYear && q.dataYear <= Number(q.verifiedAt.slice(0, 4)) &&
        (q.type !== "conference" || (q.topTierVerified && q.tierSource))));
  }

  function evaluation(e) {
    return shape(e, ["level", "scores", "reason"]) &&
      ["fulltext", "abstract-exception"].includes(e.level) && shape(e.scores, C.DIMENSIONS) &&
      C.DIMENSIONS.every(d => d === "evidence" && e.level === "abstract-exception" ?
        e.scores[d] === null : C.validHalf(e.scores[d])) &&
      (e.reason === undefined || str(e.reason, 5000));
  }

  var userFields = ["status", "feedback", "deletedAt", "notes", "thoroughlyReadAt", "answers"];
  var textFields = ["storyTitle", "venue", "summaryZh", "originalAbstract", "hook", "innovation", "limitations"];
  var paperFields = ["id", "doi", "sourceUrl", "title", "firstOnlineDate", "authors", "keywords",
    "quality", "evaluations", "readingQuestions", "events", "glossary", "review"].concat(textFields, userFields);
  function reviewValid(r,p) {
    return shape(r,["level","track","reviewedAt","scores","sources","origin"]) &&
      ["fulltext","related-fulltext","abstract","metadata"].includes(r.level) && tracks.includes(r.track) && !!C.dateOnly(r.reviewedAt) &&
      shape(r.scores,C.DIMENSIONS) && C.DIMENSIONS.every(d=>r.scores[d]===null||C.validHalf(r.scores[d])) &&
      (["fulltext","related-fulltext"].includes(r.level)?C.DIMENSIONS.every(d=>C.validHalf(r.scores[d])):r.scores.evidence===null) &&
      list(r.sources,20,url) && r.sources.length>0 &&
      shape(r.origin,["id","doi","sourceUrl","status","priority","addedAt","source","note"]) &&
      r.origin.id===C.keyOf(p) && r.origin.id===C.keyOf(r.origin) && url(r.origin.sourceUrl) &&
      C.CANDIDATE_STATUSES.includes(r.origin.status) && ["low","medium","high"].includes(r.origin.priority) &&
      instant(r.origin.addedAt) && nonempty(r.origin.source,100) && str(r.origin.note,1000);
  }
  function glossaryEntry(g) {
    return shape(g,["term","english","aliases","definition","example","sourceUrl"]) &&
      nonempty(g.term,120) && nonempty(g.english,200) && nonempty(g.definition,1500) &&
      list(g.aliases,20,a=>nonempty(a,120)) && (!own(g,"example") || str(g.example,1000)) &&
      (!own(g,"sourceUrl") || url(g.sourceUrl));
  }
  function paper(p, path, local) {
    ensure(shape(p, paperFields) && !!C.keyOf(p) &&
      (p.id === undefined || p.id === C.keyOf(p)) && (p.doi === undefined || p.doi === "" || !!C.normalizeDoi(p.doi)) &&
      (p.sourceUrl === undefined || url(p.sourceUrl)) && nonempty(p.title, 1000) &&
      (!!C.dateOnly(p.firstOnlineDate) || (p.review && p.firstOnlineDate===null && !(p.events||[]).length)) && quality(p.quality) && shape(p.evaluations, tracks) &&
      (Object.keys(p.evaluations).length || (p.review && !(p.events||[]).length)) && Object.values(p.evaluations).every(evaluation) &&
      (!own(p,"review") || reviewValid(p.review,p)), path);
    ensure(!(p.events||[]).length || (C.dateOnly(p.firstOnlineDate) && Object.keys(p.evaluations).length && p.quality.type!=="preprint"),path+".formal");
    ensure(textFields.every(key => !own(p, key) || str(p[key], 30000)) &&
      ["authors", "keywords"].every(key => !own(p, key) || list(p[key], 200, item => nonempty(item, 300))) &&
      (!own(p,"glossary") || (list(p.glossary,150,glossaryEntry) &&
        new Set(p.glossary.map(g=>g.term.trim().toLowerCase())).size===p.glossary.length)) &&
      (!own(p, "readingQuestions") || (shape(p.readingQuestions, ["before", "after"]) &&
        Object.values(p.readingQuestions).every(items => list(items, 3, item => nonempty(item, 1000))))) &&
      (!own(p, "status") || C.PAPER_STATUSES.includes(p.status)) &&
      (!own(p, "feedback") || feedback.includes(p.feedback)) &&
      (!own(p, "deletedAt") || stamp(p.deletedAt)) && (!own(p, "thoroughlyReadAt") || stamp(p.thoroughlyReadAt)) &&
      (!own(p, "answers") || (local && shape(p.answers, ["before", "after"]) &&
        Object.values(p.answers).every(items => list(items, 3, item => str(item, 10000))))) &&
      (!own(p, "notes") || list(p.notes, 200, n =>
        shape(n, ["origin", "text", "updatedAt"]) && (n.origin === "public" || local && n.origin === "local") &&
        str(n.text, 20000) && instant(n.updatedAt))) && (!own(p, "events") || Array.isArray(p.events)), path + ".fields");
  }

  function rulesFor(cfg, track) {
    var t = cfg.tracks[track];
    var rules = {weights: t.weights, minOverall: t.minOverall, minEvidence: t.minEvidence,
      minNovelty: cfg.specialAbstract.minNovelty, minRelevance: cfg.specialAbstract.minRelevance};
    // Old snapshots implicitly allowed one exception. Record the strict policy explicitly.
    if (cfg.specialAbstract.perBatch === 0) rules.perBatch = 0;
    return rules;
  }

  function archive(value, today, local) {
    ensure(shape(value, ["schemaVersion", "revision", "updatedAt", "papers", "candidates",
      "recommendationEvents", "journalCache"]) && value.schemaVersion === 1 &&
      integer(value.revision, 0, Number.MAX_SAFE_INTEGER) && (!own(value, "updatedAt") || stamp(value.updatedAt)) &&
      Array.isArray(value.papers) && Array.isArray(value.candidates) &&
      (!own(value, "recommendationEvents") || list(value.recommendationEvents, 0, Boolean)) &&
      (!own(value, "journalCache") || list(value.journalCache, 0, Boolean)), "archive");
    var papers = new Set(), candidates = new Set(), events = new Set(), batches = new Map();
    for (var [i, p] of value.papers.entries()) {
      var path = "papers[" + i + "]";
      paper(p, path, local);
      var key = C.keyOf(p);
      ensure(!papers.has(key), path + ".id");
      papers.add(key);
      var previous = null;
      for (var e of p.events || []) {
        ensure(shape(e, ["id", "date", "track", "configVersion", "batchId", "reason", "evaluation", "quality", "rules"]) &&
          identifier(e.id) && !events.has(e.id) && !!C.dateOnly(e.date) && e.date >= p.firstOnlineDate &&
          e.date <= today && tracks.includes(e.track) && version(e.configVersion) && identifier(e.batchId) &&
          nonempty(e.reason, 5000) && evaluation(e.evaluation) && quality(e.quality) &&
          (!p.sourceUrl || new URL(e.quality.source || p.sourceUrl).href !== new URL(p.sourceUrl).href) &&
          (!p.doi || new URL(e.quality.source || "https://doi.org/" + p.doi).href !== new URL("https://doi.org/" + C.normalizeDoi(p.doi)).href),
          path + ".events");
        var rules = e.rules;
        ensure(shape(rules, ["weights", "minOverall", "minEvidence", "minNovelty", "minRelevance", "perBatch"]) &&
          (!own(rules,"perBatch") || [0,1].includes(rules.perBatch)) &&
          shape(rules.weights, C.DIMENSIONS) && C.validWeights(rules.weights) && C.validHalf(rules.minOverall) &&
          C.validHalf(rules.minEvidence) && C.validHalf(rules.minNovelty) && C.validHalf(rules.minRelevance) &&
          rules.minNovelty >= 4.5 && rules.minRelevance >= 4.5, path + ".events.rules");
        var historical = C.clone(C.DEFAULT_CONFIG);
        historical.tracks[e.track] = rules;
        historical.specialAbstract = { minNovelty: rules.minNovelty, minRelevance: rules.minRelevance, perBatch: rules.perBatch ?? 1 };
        ensure(C.eligibility({quality: e.quality, evaluations: {[e.track]: e.evaluation}}, e.track, historical, e.date).ok,
          path + ".events.eligibility");
        ensure(!previous || (Date.parse(e.date) - Date.parse(previous)) / 86400000 >= 90, path + ".events.retryDays");
        previous = e.date;
        events.add(e.id);
        var limit = rules.perBatch ?? 1;
        var batch = batches.get(e.batchId) || {date: e.date, version: e.configVersion, slots: new Set(), exceptions: 0, limit};
        ensure(batch.date === e.date && batch.version === e.configVersion && batch.limit === limit && !batch.slots.has(e.track), path + ".events.batch");
        batch.slots.add(e.track);
        batch.exceptions += Number(e.evaluation.level === "abstract-exception");
        ensure(batch.exceptions <= batch.limit, path + ".events.abstractException");
        batches.set(e.batchId, batch);
      }
    }
    for (var c of value.candidates) {
      ensure(shape(c, ["id", "doi", "sourceUrl", "status", "priority", "addedAt", "source", "note"]) &&
        c.id === C.keyOf(c) && !candidates.has(c.id) && (c.doi === "" || !!C.normalizeDoi(c.doi)) &&
        url(c.sourceUrl) && C.CANDIDATE_STATUSES.includes(c.status) && ["low", "medium", "high"].includes(c.priority) &&
        instant(c.addedAt) && nonempty(c.source, 100) && str(c.note, 1000) &&
        (c.status !== "已推荐" || value.papers.some(p => C.keyOf(p) === c.id && p.events?.length)),
        "candidates");
      candidates.add(c.id);
    }
    return value;
  }

  function importPapers(bundle, current, cfg, today, equal) {
    ensure(shape(bundle, ["schemaVersion", "papers"]) && bundle.schemaVersion === 1 &&
      list(bundle.papers, 200, Boolean), "import");
    var existing = new Map(current.papers.map(p => [C.keyOf(p), p]));
    var seen = new Set();
    var incoming = bundle.papers.map((input, i) => {
      var path = "import.papers[" + i + "]";
      paper(input, path, false);
      var p = C.normalizePaper(input);
      ensure(!seen.has(p.id), path + ".id");
      seen.add(p.id);
      var previous = existing.get(p.id);
      var priorEvents = new Map((previous?.events || []).map(e => [e.id, e]));
      var newEvents = new Set();
      p.events = p.events.map(event => {
        ensure(!!event && typeof event === "object" && !newEvents.has(event.id), path + ".events.id");
        newEvents.add(event.id);
        if (priorEvents.has(event.id)) {
          ensure(equal(priorEvents.get(event.id), event), path + ".events.immutable");
          return event;
        }
        var e = p.evaluations[event.track];
        ensure(!previous?.deletedAt && previous?.status !== "已完成" && !previous?.thoroughlyReadAt &&
          event.configVersion === cfg.version && tracks.includes(event.track) && e &&
          !(previous?.events || []).some(old => old.date >= event.date),
          path + ".events.new");
        ensure(cfg.specialAbstract.perBatch !== 0 || e.level === "fulltext", path + ".events.fulltextRequired");
        ensure(!cfg.glossaryRequired || (Array.isArray(p.glossary) && p.glossary.length>0), path + ".events.glossaryRequired");
        var data = {evaluation: e, quality: p.quality, rules: rulesFor(cfg, event.track)};
        ensure(Object.keys(data).every(key => !own(event, key) || equal(data[key], event[key])), path + ".events.snapshot");
        ensure(nonempty(p.originalAbstract, 30000) && Array.from(p.summaryZh || "").length >= 600 &&
          Array.from(p.summaryZh || "").length <= 900 && p.readingQuestions?.before?.length === 3 &&
          p.readingQuestions?.after?.length === 3, path + ".events.readingMaterial");
        return Object.assign({}, event, C.clone(data));
      });
      for (var field of userFields) delete p[field];
      if (previous) for (var field of userFields) { if (own(previous, field)) p[field] = previous[field]; }
      return p;
    });
    // Reuse the DOI master merge after enforcing immutable event IDs and ownership.
    var papers = C.mergePapers(current.papers, incoming);
    var candidates = current.candidates.map(c => c.status !== "已排除" &&
      papers.some(p => C.keyOf(p) === c.id && p.events?.length) ? Object.assign({}, c, { status: "已推荐" }) : c);
    for (var p of incoming) {
      if (!p.review && !papers.find(record => record.id === p.id)?.events?.length && !candidates.some(c => c.id === p.id)) {
        candidates.push(C.createCandidate(p.doi || p.sourceUrl));
      }
    }
    candidates = candidates.filter(c=>!papers.some(p=>p.review && equal(p.review.origin,c)));
    return archive(Object.assign({}, current, { papers, candidates }), today, true);
  }

  function compatible(archiveValue, cfg, equal) {
    for (var p of archiveValue.papers) for (var e of p.events || []) {
      ensure(e.configVersion <= cfg.version &&
        (e.configVersion !== cfg.version || equal(e.rules, rulesFor(cfg, e.track))), "archive.events.configVersion");
    }
  }

  var api = { config, archive, importPapers, compatible };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FGResearchContract = api;
})(globalThis);
