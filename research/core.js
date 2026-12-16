(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.FGResearchCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var VERSION = 1;
  var PAPER_STATUSES = ["未阅读", "已浏览摘要", "阅读中", "已完成"];
  var CANDIDATE_STATUSES = ["待推荐", "优先推荐", "暂缓推荐", "已推荐", "已排除"];
  var DIMENSIONS = ["novelty", "relevance", "evidence", "inspiration"];
  var DEFAULT_CONFIG = {
    schemaVersion: VERSION,
    version: 1,
    updatedAt: null,
    tracks: {
      core: { label: "核心研究", weights: { novelty: 0.25, relevance: 0.35, evidence: 0.25, inspiration: 0.15 }, minOverall: 3.5, minEvidence: 3 },
      explore: { label: "跨学科探索", weights: { novelty: 0.35, relevance: 0.15, evidence: 0.20, inspiration: 0.30 }, minOverall: 3.5, minEvidence: 3 }
    },
    specialAbstract: { minNovelty: 4.5, minRelevance: 4.5, perBatch: 1 },
    journalVerificationMonths: 12,
    retryDays: 90,
    dailyTime: "08:00",
    snoozeMinutes: 60,
    interests: [
      { id: "meta", label: "4D打印机械超材料", keywords: ["4D printing", "mechanical metamaterials", "programmable structures"], track: "core", enabled: true, priority: 5, source: "user" },
      { id: "manufacturing", label: "材料与先进制造", keywords: ["additive manufacturing", "smart materials", "mechanics"], track: "core", enabled: true, priority: 4, source: "user" },
      { id: "explore", label: "仿生与冲击防护", keywords: ["biomimetics", "impact protection", "adaptive structures"], track: "explore", enabled: true, priority: 4, source: "user" }
    ]
  };
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function dateOnly(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    var dt = new Date(value + "T12:00:00Z");
    return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === value ? value : null;
  }
  function localDate(date) {
    var d = date || new Date();
    return String(d.getFullYear()) + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function normalizeDoi(raw) {
    if (typeof raw !== "string") return "";
    var value = raw.trim();
    try { value = decodeURIComponent(value); } catch (_) {}
    value = value.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "").replace(/^doi\s*:\s*/i, "").trim();
    value = value.replace(/[.,;\s]+$/g, "").toLowerCase();
    return /^10\.\d{4,9}\/\S+$/.test(value) ? value : "";
  }
  function safeUrl(raw) {
    if (typeof raw !== "string" || raw.length > 2048) return "";
    try {
      var url = new URL(raw);
      if (url.protocol !== "https:" && url.protocol !== "http:") return "";
      if (url.username || url.password) return "";
      return url.href;
    } catch (_) { return ""; }
  }
  function keyOf(input) {
    if (!input || typeof input !== "object") return "";
    var doi = normalizeDoi(input.doi || input.identifier || "");
    if (doi) return "doi:" + doi;
    var url = safeUrl(input.sourceUrl || input.url || "");
    if (!url) return "";
    return "url:" + url.replace(/[?#].*$/, "").replace(/\/$/, "").toLowerCase();
  }
  function validHalf(value) { return typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 5 && Number.isInteger(value * 2); }
  function validWeights(weights) {
    return !!weights && DIMENSIONS.every(function (d) { return typeof weights[d] === "number" && weights[d] >= 0 && weights[d] <= 1; }) &&
      Math.abs(DIMENSIONS.reduce(function (sum, d) { return sum + weights[d]; }, 0) - 1) < 0.000001;
  }
  function weightedScore(scores, weights, level) {
    if (level === "abstract-exception") return null;
    if (!validWeights(weights) || !scores || !DIMENSIONS.every(function (d) { return validHalf(scores[d]); })) return null;
    var sum = DIMENSIONS.reduce(function (total, d) { return total + scores[d] * weights[d]; }, 0);
    return Math.round((sum + Number.EPSILON) * 100) / 100;
  }
  function qualityValid(quality, config, atDate) {
    if (!quality || quality.verified !== true || !dateOnly(quality.verifiedAt) || !safeUrl(quality.source) || !quality.dataYear) return false;
    var months = (config && config.journalVerificationMonths) || 12;
    var ref = new Date((atDate || localDate()) + "T12:00:00Z");
    var checked = new Date(quality.verifiedAt + "T12:00:00Z");
    var expiry = new Date(checked.getTime());
    expiry.setUTCMonth(expiry.getUTCMonth() + months);
    if (ref.getTime() > expiry.getTime() || checked.getTime() > ref.getTime()) return false;
    if (quality.type === "conference") return quality.topTierVerified === true && !!quality.tierSource;
    if (quality.type !== "journal") return false;
    return quality.casZone === 1 || quality.casZone === 2 || (typeof quality.jif === "number" && quality.jif >= 10);
  }
  function scoreFor(paper, track, config) {
    var cfg = (config || DEFAULT_CONFIG).tracks[track];
    var evals = paper && paper.evaluations;
    var evaluation = evals && evals[track];
    return cfg && evaluation ? weightedScore(evaluation.scores, cfg.weights, evaluation.level) : null;
  }
  function eligibility(paper, track, config, today) {
    var cfg = config || DEFAULT_CONFIG;
    var evaluation = paper && paper.evaluations && paper.evaluations[track];
    if (!paper || paper.deletedAt) return { ok: false, reason: "回收站论文" };
    if (!evaluation) return { ok: false, reason: "缺少该类别评价" };
    if (!qualityValid(paper.quality, cfg, today)) return { ok: false, reason: "期刊或会议质量尚未有效核验" };
    var scores = evaluation.scores || {};
    if (evaluation.level === "abstract-exception") {
      if (cfg.specialAbstract.perBatch === 0) return {ok:false,reason:"正式推荐必须核阅全文",overall:null};
      return { ok: validHalf(scores.novelty) && validHalf(scores.relevance) &&
        scores.novelty >= cfg.specialAbstract.minNovelty && scores.relevance >= cfg.specialAbstract.minRelevance &&
        (scores.evidence === null || scores.evidence === undefined),
        reason: "摘要级例外，证据质量和综合分均为 N/A", overall: null };
    }
    var overall = scoreFor(paper, track, cfg);
    return { ok: overall !== null && overall >= cfg.tracks[track].minOverall &&
      scores.evidence >= cfg.tracks[track].minEvidence,
      reason: overall === null ? "四维评分不完整" : "全文评价", overall: overall };
  }
  function validatePaper(paper, config) {
    var errors = [];
    if (!paper || typeof paper !== "object" || Array.isArray(paper)) return ["论文必须是对象"];
    var key = keyOf(paper);
    if (!key) errors.push("缺少合法 DOI 或官方文献网址");
    if (typeof paper.title !== "string" || !paper.title.trim()) errors.push("缺少英文原标题");
    if (!dateOnly(paper.firstOnlineDate) && !(paper.review && paper.firstOnlineDate === null && !(paper.events || []).length)) errors.push("缺少合法首次在线发表日期");
    if (!paper.quality || typeof paper.quality !== "object") errors.push("缺少期刊/会议核验资料");
    if (!paper.evaluations || (!Object.keys(paper.evaluations).length && !(paper.review && !(paper.events || []).length))) errors.push("缺少评价");
    if (paper.evaluations) Object.keys(paper.evaluations).forEach(function (track) {
      var entry = paper.evaluations[track];
      if (track !== "core" && track !== "explore") { errors.push("不支持的推荐类别"); return; }
      if (!entry || (entry.level !== "fulltext" && entry.level !== "abstract-exception")) { errors.push("评价依据不合法"); return; }
      var scores = entry.scores || {};
      if (!validHalf(scores.novelty) || !validHalf(scores.relevance) || !validHalf(scores.inspiration)) errors.push("评分须在1至5之间且按0.5递增");
      if (entry.level === "fulltext" && !validHalf(scores.evidence)) errors.push("全文评价缺少证据质量评分");
      if (entry.level === "abstract-exception" && scores.evidence != null) errors.push("摘要级论文不得填写证据质量分");
    });
    if (paper.status && PAPER_STATUSES.indexOf(paper.status) < 0) errors.push("阅读状态不合法");
    if (paper.events !== undefined && !Array.isArray(paper.events)) errors.push("推荐事件须为数组");
    if (Array.isArray(paper.events)) paper.events.forEach(function (event) {
      if (!event || typeof event.id !== "string" || !event.id ||
          !dateOnly(String(event.date || "").slice(0, 10)) ||
          !["core", "explore"].includes(event.track) || !Number.isInteger(event.configVersion)) {
        errors.push("推荐事件缺少合法ID、日期、类别或配置版本"); return;
      }
      var check = eligibility(paper, event.track, config || DEFAULT_CONFIG, String(event.date).slice(0, 10));
      if (!check.ok) errors.push("不合格论文不能作为正式推荐事件归档：" + check.reason);
    });
    return errors;
  }
  function normalizePaper(paper) {
    var value = clone(paper);
    value.doi = normalizeDoi(value.doi || "") || "";
    value.id = keyOf(value);
    value.status = PAPER_STATUSES.indexOf(value.status) >= 0 ? value.status : PAPER_STATUSES[0];
    value.events = Array.isArray(value.events) ? value.events : [];
    value.notes = Array.isArray(value.notes) ? value.notes : [];
    value.feedback = value.feedback || "";
    value.deletedAt = value.deletedAt || null;
    return value;
  }
  function mergePapers(existing, incoming) {
    var records = new Map();
    (existing || []).forEach(function (p) { var id = keyOf(p); if (id) records.set(id, clone(p)); });
    (incoming || []).forEach(function (source) {
      var id = keyOf(source);
      if (!id) return;
      var next = normalizePaper(source);
      var old = records.get(id);
      if (!old) { records.set(id, next); return; }
      var merged = Object.assign({}, old, next);
      ["status", "notes", "feedback", "deletedAt"].forEach(function (field) { if (old[field] !== undefined) merged[field] = clone(old[field]); });
      var events = new Map();
      (old.events || []).concat(next.events || []).forEach(function (event) {
        if (event && typeof event.id === "string" && event.id) events.set(event.id, event);
      });
      merged.events = Array.from(events.values());
      records.set(id, merged);
    });
    return Array.from(records.values());
  }
  function importBundle(bundle, current, config) {
    if (!bundle || bundle.schemaVersion !== VERSION || !Array.isArray(bundle.papers) || bundle.papers.length > 200) {
      return { ok: false, errors: ["要求 schemaVersion=1 且 papers 为最多200项的数组"] };
    }
    var errors = [], keys = new Set();
    bundle.papers.forEach(function (p, i) {
      var key = keyOf(p);
      if (keys.has(key)) errors.push("第" + (i + 1) + "篇与本批其他论文重复"); else keys.add(key);
      validatePaper(p, config).forEach(function (error) { errors.push("第" + (i + 1) + "篇：" + error); });
    });
    var batchExceptions = new Map();
    bundle.papers.forEach(function (p) {
      (Array.isArray(p?.events) ? p.events : []).forEach(function (event) {
        if (!event) return;
        var evaluation = p.evaluations && p.evaluations[event.track];
        if (!event.batchId || !evaluation || evaluation.level !== "abstract-exception") return;
        batchExceptions.set(event.batchId, (batchExceptions.get(event.batchId) || 0) + 1);
      });
    });
    if (Array.from(batchExceptions.values()).some(function (count) { return count > (config || DEFAULT_CONFIG).specialAbstract.perBatch; }))
      errors.push("同一推荐批次摘要级例外超过限制");
    if (errors.length) return { ok: false, errors: errors };
    return { ok: true, papers: mergePapers(current || [], bundle.papers.map(normalizePaper)), importedCount: bundle.papers.length };
  }
  function createCandidate(raw, at) {
    var doi = normalizeDoi(raw), url = safeUrl(raw);
    if (!doi && !url) return null;
    var id = doi ? "doi:" + doi : keyOf({ sourceUrl: url });
    return { id: id, doi: doi, sourceUrl: doi ? "https://doi.org/" + doi : url, status: "待推荐",
      priority: "medium", addedAt: at || new Date().toISOString(), source: "user", note: "" };
  }
  function shouldRemind(reminder, now, config) {
    var date = now || new Date(), today = localDate(date), opts = config || DEFAULT_CONFIG;
    var parts = (opts.dailyTime || "08:00").split(":").map(Number);
    if (date.getHours() * 60 + date.getMinutes() < parts[0] * 60 + parts[1]) return false;
    if (reminder && reminder.mutedDate === today) return false;
    if (reminder && reminder.lastPromptedDate === today && !reminder.snoozeUntil) return false;
    if (reminder && reminder.snoozeUntil && date.getTime() < reminder.snoozeUntil) return false;
    return true;
  }
  function recommendationPrompt(config, papers, mode, topic, pending) {
    var opts = config || DEFAULT_CONFIG;
    var canonical = (papers || []).map(function (p) {
      return { doi: normalizeDoi(p.doi), sourceUrl: p.sourceUrl, title: p.title, status: p.status, deletedAt: p.deletedAt || null,
        lastRecommendedAt: (p.events || []).slice(-1)[0]?.date || null };
    });
    var instruction = [
      "你正在固定的科研文献推荐对话中。请基于下列用户已确认的研究配置实施一次论文检索与推荐。",
      "操作顺序：1. 使用已授权 GitHub 连接器读取 tang0709/focus-growth 的 main 提交及该提交下 research/data/config.json、papers.json，确认配置与网页一致、核对历史和回收站；2. 检索、核验并按规则评价论文；3. 本次推荐请求已授权将通过验证的公开论文推荐结果直接归档，无须用户复制 JSON 或再次确认。",
      "不要声称已同步、已阅读全文、期刊已核验或已归档，除非确有相应证据。",
      pending ? "重要：网页存在未同步本地配置。必须先写入并验证 research/data/config.json，请停止推荐，等待用户提供已核验的配置。" : "网页配置无待同步改动；如与 GitHub 文件内容或版本不一致，停止推荐并通知用户刷新。",
      "模式：" + (mode || "default") + (topic ? "。指定主题：" + topic : "") + "。默认两篇依次为核心研究和跨学科探索，类别分别排序。一篇双类别论文每批只能占一个名额。",
      "研究范围动态覆盖材料科学、力学、先进制造、仿生、冲击防护、4D打印、机械超材料及经用户确认的新方向。",
      "优先首次在线发表近7天，其次30天、90天、1年、3年。初筛约30–50篇、深入评估约5–8篇，质量优先，不强凑数量。",
      "正式文献需可靠核验中科院1/2区或JIF≥10，或可核实顶级会议；缓存记录12个月后重新核验。无可靠资格信息进入待核实，不得伪造。",
      "优先取得并核阅全文（方法、结果、讨论和主要图表；必要时核阅补充材料）。如果RMIT订阅可合法访问，应尽量阅读全文再评分。没有阅读全文时不得标为全文评价。四维各1–5分、0.5间隔，按类别权重计算；全文推荐综合≥3.5且证据≥3。",
      opts.specialAbstract.perBatch === 0 ? "取消摘要级例外，每批摘要级正式推荐上限为0。全文无法合法获取或无法核阅核心证据时只作为待核实候选，不创建推荐事件；扩展检索时间窗仍不足时允许少于两篇或零篇，不强凑数量。" : "允许摘要级例外：在尝试合法全文获取但仍无法完整核阅时，仅当创新性与相关性均≥4.5才可正式推荐；每批最多1篇，明确标为摘要级例外，证据质量及综合分为N/A，区分作者报告与未核实推断。其他论文作为待核实候选。",
      "全文获取顺序：出版社开放全文、合法作者/机构存档、用户已授权且本人登录的 RMIT LibrarySearch 或 OpenAthens 订阅访问（https://www.rmit.edu.au/library）。仅在账户权益及资源许可允许时读取；如当前工具无法访问登录会话，请使用其他合法全文或请用户提供授权PDF，不索取密码、令牌、验证码，不绕过登录、访问控制或批量下载限制。公开归档不保存订阅PDF、受限全文、会话链接、凭据或私人账户信息。每篇在评价理由中注明实际全文来源、所核阅章节、主要图表/方法证据、未核验部分，不能以全文链接可打开替代阅读。",
      "每篇中文分析约600–900字，使用【研究问题】【具体方法】【关键结果】【科研启发】【局限】这五个独立段落标题，网页会按标题组织阅读层级。先把问题、方法和结论讲清楚，再引入必要术语。关键结果给出数值、单位、对照对象、测试条件以及这个数字究竟说明什么；缺少定量证据时明确说明。科研启发提供具体可检验的迁移思路，区别作者结论与推测。不要为追求通俗而改变物理量、对照条件或结论。减少不必要的术语；必要的专业术语保留原名，提供可理解的解释。附故事标题、英文原标题、DOI、方法、定量结果、证据与限制、阅读前3问、阅读后3问。",
      opts.glossaryRequired ? "每篇新增正式推荐必须提供 glossary 数组，逐一收录故事标题、中文分析、hook、innovation、limitations、英文摘要、关键词和阅读问题中实际使用的专业词、缩写与专业指标。词条格式 {term:中文标准术语,english:英文原名,aliases:[正文里的其他写法和缩写],definition:用两三句中文解释它是什么、如何理解及为何重要，避免用另一组未解释的术语循环定义,example:尽量给出一个直观例子或与近似概念的区别,sourceUrl:可选公开权威解释链接}。不要发明出处；不能确定的术语注明限于本文用法。不要把普通名词或作者名当术语。核对每个专业词至少对应一个词条或已收录的同义词；复用标准词条，避免重复。网页将自动关联并支持点击、检索。" : "建议附通俗术语解释。",
      "检索来源以期刊/论文官方英文页面等可核验来源为主；不使用简体中文网站；参考文献的真实性进行二次确认；在所有结论中区分事实与推断。",
      "同 DOI 同一主记录，多次推荐单独创建事件。重荐原则上间隔至少90天且未精读。网页 DOI 索引和 GitHub 任一方显示已完成、已删除或最近90天推荐过的论文均排除。回收站论文绝不自动重荐。不得改动网页任务数据。",
      "按 research/SCHEMA.md 生成 {schemaVersion:1,papers:[...]}，每个正式推荐事件提供 id、date、track、configVersion、batchId、reason，同批使用同一个 batchId。提供 originalAbstract、summaryZh、readingQuestions.before 和 after；只保存有权复制的英文摘要。已按用户要求收入文献库的非正式推荐可以使用 review 字段保存真实的评估依据、未核实信息、来源及初评分，并保留空 events；不重复创建候选记录。只有符合正式推荐条件时才新增推荐事件。找不到必要来源或摘要的新检索文献保留为待核实候选。\n仅允许通过 GitHub 连接器更新 tang0709/focus-growth 的 main 分支 research/data/papers.json；严禁修改配置、私有仓库、任务、邮件、权限或凭据，严禁公开个人笔记、阅读状态、兴趣反馈、回答及本地文件路径。\n读取正式仓库 research/core.js、contract.js、sync.js，使用当前规则校验导入、构造历史快照并执行公开投影；保留既有主记录、历史事件、回收站及候选，不得覆盖既有用户数据。仅在新增有效记录或事件时递增 revision 并更新时间。写入前再次读取最新 main 配置及归档文件，若配置不一致、归档基线 SHA 改变或有冲突则停止，不盲目覆盖。update_file 必须使用已核对的原始文件 blob SHA 条件写入。提交后按实际 commit SHA 回读并核对完整 JSON、blob SHA、唯一变更文件与 main 归属，核实后才能声称归档成功；Pages 部署与 GitHub 归档分别说明。\n成功时返回论文简报、实际提交 SHA 和工作台链接，不输出需要用户复制的长 JSON。若 GitHub 连接器不可用或无写权限，但已成功核验当前配置及历史记录，则保留原始合规 JSON 作为手动导入备用；配置、历史核验失败或并发冲突时停止。",
      "本次网页配置 JSON：" + JSON.stringify(opts),
      "当前网页可见 DOI 索引（仍须以GitHub为准）：" + JSON.stringify(canonical)
    ];
    return instruction.join("\n\n");
  }
  return {
    VERSION: VERSION, DEFAULT_CONFIG: clone(DEFAULT_CONFIG), PAPER_STATUSES: PAPER_STATUSES.slice(),
    CANDIDATE_STATUSES: CANDIDATE_STATUSES.slice(), DIMENSIONS: DIMENSIONS.slice(),
    clone: clone, dateOnly: dateOnly, localDate: localDate, normalizeDoi: normalizeDoi,
    safeUrl: safeUrl, keyOf: keyOf, validHalf: validHalf, validWeights: validWeights,
    weightedScore: weightedScore, qualityValid: qualityValid, scoreFor: scoreFor,
    eligibility: eligibility, validatePaper: validatePaper, normalizePaper: normalizePaper,
    mergePapers: mergePapers, importBundle: importBundle, createCandidate: createCandidate,
    shouldRemind: shouldRemind, recommendationPrompt: recommendationPrompt
  };
});
