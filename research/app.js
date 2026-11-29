(function () {
  "use strict";
  var C = window.FGResearchCore;
  var mount = document.getElementById("research");
  if (!C || !mount) return;
  var STORE = new URLSearchParams(location.search).get("syncTest") === "1" ? "fg-research-v1-test" : "fg-research-v1";
  var state = { schemaVersion: 1, papers: [], candidates: [], config: C.clone(C.DEFAULT_CONFIG),
    configHistory: [], configDirty: false, paperDirty: false, reminder: {}, chatUrl: "", remoteRevision: 0 };
  var storeUnreadable = false;
  var ui = { tab: "today", query: "", status: "all", track: "all", order: "recommend", mode: "default", topic: "",
    notice: "", lastFetch: "", lastError: "" };
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (x) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[x];
  }); }
  function attr(v) { return esc(v); }
  function shortDate(v) { return typeof v === "string" ? v.slice(0, 10) : ""; }
  function localLoad() {
    try {
      var saved = JSON.parse(localStorage.getItem(STORE) || "null");
      if (saved && saved.schemaVersion !== 1) throw new Error("research_schema_migration_required");
      if (saved && saved.schemaVersion === 1) {
        ["papers", "candidates", "configHistory"].forEach(function (k) { if (Array.isArray(saved[k])) state[k] = saved[k]; });
        if (saved.config && saved.config.tracks) state.config = saved.config;
        state.configDirty = saved.configDirty === true;
        state.paperDirty = saved.paperDirty === true;
        state.reminder = saved.reminder || {};
        state.chatUrl = C.safeUrl(saved.chatUrl || "");
        state.remoteRevision = Number(saved.remoteRevision) || 0;
      }
    } catch (err) { storeUnreadable = true; ui.notice = "本地科研数据无法读取或版本不兼容。为了避免覆盖原始科研数据，已禁止向该本地存储写入。请先备份并修复科研数据。原工作台不受影响。"; }
  }
  function save() {
    if (storeUnreadable) return false;
    try { localStorage.setItem(STORE, JSON.stringify(state)); return true; }
    catch (err) { ui.notice = "科研数据保存失败，可能是本地空间不足。请勿关闭页面，先复制待同步 JSON。"; return false; }
  }
  function sameData(a, b) {
    if (a === b) return true;
    if (a === null || b === null || typeof a !== typeof b) return false;
    if (typeof a !== "object") return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    var keysA = Object.keys(a).sort(), keysB = Object.keys(b).sort();
    return keysA.length === keysB.length && keysA.every(function (key, i) {
      return key === keysB[i] && sameData(a[key], b[key]);
    });
  }
  function markChanged(what) { if (what === "config") state.configDirty = true; else state.paperDirty = true; save(); }
  function banner(text) { ui.notice = text; render(); }
  function actionButton(action, label, extra) {
    return '<button type="button" data-r-action="' + attr(action) + '"' + (extra || "") + '>' + esc(label) + '</button>';
  }
  function activeTab() {
    return '<div class="r-tabs">' + [
      ["today", "今日推荐"], ["library", "文献库"], ["candidates", "待核实与候选"], ["interests", "研究兴趣"], ["recycle", "回收站"]
    ].map(function (x) {
      return '<button type="button" data-r-tab="' + x[0] + '" class="' + (ui.tab === x[0] ? "r-active" : "") + '">' + x[1] + '</button>';
    }).join("") + '</div>';
  }
  function qualityText(q) {
    if (!q || !q.verified) return "期刊质量未核实";
    var part = q.type === "conference" ? ("会议 " + (q.tier || "顶级会议")) :
      ["期刊", q.casZone ? "中科院" + q.casZone + "区" : "", typeof q.jif === "number" ? "JIF " + q.jif : ""].filter(Boolean).join(" · ");
    return esc(part) + "（" + esc(q.dataYear || "?") + "，核验 " + esc(q.verifiedAt || "?") + "）";
  }
  function scoreText(p, track) {
    var entry = p.evaluations && p.evaluations[track];
    if (!entry) return "尚无评分";
    var names = { novelty: "创新性", relevance: "相关性", evidence: "证据质量", inspiration: "科研启发" };
    var chips = C.DIMENSIONS.map(function (k) {
      return '<span class="r-score">' + names[k] + ' ' + (entry.scores && entry.scores[k] != null ? esc(entry.scores[k]) : "N/A") + '</span>';
    }).join("");
    var sum = C.scoreFor(p, track, state.config);
    return '<div class="r-scores">' + chips + '<b>综合 ' + (sum === null ? "N/A" : sum.toFixed(2)) + '</b></div>';
  }
  function paperCard(p, selectedTrack) {
    var track = selectedTrack && p.evaluations && p.evaluations[selectedTrack] ? selectedTrack :
      p.evaluations && p.evaluations.core ? "core" : "explore";
    var evidence = p.evaluations && p.evaluations[track] && p.evaluations[track].level;
    var safePaper = C.safeUrl(p.sourceUrl || (p.doi ? "https://doi.org/" + C.normalizeDoi(p.doi) : ""));
    var link = safePaper ? '<a href="' + attr(safePaper) + '" target="_blank" rel="noopener noreferrer">查看论文原文</a>' : "";
    var latestEvent = Array.isArray(p.events) && p.events.length ? p.events[p.events.length - 1] : null;
    var exp = p.readingQuestions || {};
    function questions(items, heading) {
      return Array.isArray(items) && items.length ? '<p class="r-minor">' + heading + '</p><ol>' +
        items.slice(0, 3).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("") + '</ol>' : "";
    }
    return '<article class="r-paper" data-r-paper="' + attr(p.id || C.keyOf(p)) + '">' +
      '<div class="r-paper-header"><div><small>' + (track === "core" ? "核心研究" : "跨学科探索") +
      ' · ' + esc(shortDate(p.firstOnlineDate)) + '</small><h3>' + esc(p.storyTitle || p.title) + '</h3>' +
      '<p class="r-muted">' + esc(p.title) + '</p></div><span class="r-kind">' +
      (!C.qualityValid(p.quality, state.config) ? "待核实" : evidence === "abstract-exception" ? "摘要级例外" : "全文评估") + '</span></div>' +
      '<p class="r-meta">' + esc(Array.isArray(p.authors) ? p.authors.join(", ") : p.authors || "作者待核实") +
      ' · ' + esc(p.venue || "刊物待核实") + ' · ' + qualityText(p.quality) + '</p>' +
      scoreText(p, track) +
      (evidence === "abstract-exception" ? '<p class="r-warning">仅根据摘要等公开信息评价。证据质量与综合评分无法充分评估。</p>' : "") +
      '<p class="r-reason">' + esc(p.hook || p.innovation || p.summaryZh && p.summaryZh.slice(0, 170) || "尚无摘要") + '</p>' +
      '<div class="r-actions"><label>阅读状态 <select data-r-status="' + attr(p.id || C.keyOf(p)) + '">' +
      C.PAPER_STATUSES.map(function (v) { return '<option' + (v === (p.status || C.PAPER_STATUSES[0]) ? " selected" : "") +
        ' value="' + v + '">' + v + '</option>'; }).join("") + '</select></label>' +
      ['感兴趣', '不感兴趣', '值得精读'].map(function (v) {
        return '<button type="button" data-r-feedback="' + esc(v) + '" data-r-id="' + attr(p.id || C.keyOf(p)) +
          '" class="' + (p.feedback === v ? "r-active" : "") + '">' + v + '</button>';
      }).join("") +
      actionButton("delete-paper", "移至回收站", ' data-r-id="' + attr(p.id || C.keyOf(p)) + '"') + link + '</div>' +
      '<details class="r-details"><summary>阅读前先思考 · 展开研究分析与笔记</summary>' +
      questions(exp.before, "阅读前思考（先自行尝试回答）") +
      '<details><summary>展开 AI 研究分析</summary><div class="r-analysis">' +
      esc(p.summaryZh || "暂无完整分析。") + '</div>' +
      (p.limitations ? '<p class="r-warning">证据限制：' + esc(p.limitations) + '</p>' : "") + '</details>' +
      questions(exp.after, "阅读后的反思问题") +
      '<label class="r-block">个人笔记（当前先存储在本地，待科研同步接入）' +
      '<textarea rows="4" data-r-note="' + attr(p.id || C.keyOf(p)) + '">' +
      esc((p.notes || []).filter(function (n) { return n && n.origin === "local"; }).map(function (n) { return n.text || ""; }).join("\n")) +
      '</textarea></label>' + actionButton("save-note", "保存本地笔记", ' data-r-id="' + attr(p.id || C.keyOf(p)) + '"') +
      '</details>' +
      (latestEvent ? '<small class="r-muted">最近推荐：' + esc(latestEvent.date || "") + ' · 配置版本 ' +
        esc(latestEvent.configVersion || "?") + '</small>' : "") +
      '</article>';
  }
  function filtered() {
    return state.papers.filter(function (p) {
      if (p.deletedAt) return false;
      if (ui.status !== "all" && p.status !== ui.status) return false;
      if (ui.track !== "all" && !(p.evaluations && p.evaluations[ui.track])) return false;
      if (ui.query) {
        var text = [p.title, p.storyTitle, p.doi, p.venue, p.summaryZh,
          Array.isArray(p.authors) ? p.authors.join(" ") : (p.authors || ""), Array.isArray(p.keywords) ? p.keywords.join(" ") : ""].join(" ").toLowerCase();
        if (text.indexOf(ui.query.toLowerCase()) < 0) return false;
      }
      return true;
    }).sort(function (a, b) {
      if (ui.order === "published") return String(b.firstOnlineDate).localeCompare(String(a.firstOnlineDate));
      var x = (a.events || []).slice(-1)[0], y = (b.events || []).slice(-1)[0];
      return String(y && y.date || "").localeCompare(String(x && x.date || ""));
    });
  }
  function today() {
    var events = [];
    state.papers.forEach(function (p) {
      if (p.deletedAt) return;
      (p.events || []).forEach(function (e) {
        if (e && e.date) events.push({ paper: p, event: e });
      });
    });
    events.sort(function (a, b) { return String(b.event.date).localeCompare(String(a.event.date)); });
    var day = C.localDate(), todayEvents = events.filter(function (x) { return shortDate(x.event.date) === day; });
    var selected = todayEvents.length ? todayEvents : events.slice(0, 2);
    var seen = new Set();
    selected = selected.filter(function (x) { if (seen.has(x.paper.id)) return false; seen.add(x.paper.id); return true; });
    selected.sort(function (a, b) { return a.event.track === b.event.track ? 0 : a.event.track === "core" ? -1 : 1; });
    return '<div class="r-intro"><div><h2>今日推荐</h2><p>每日固定顺序：核心研究 → 跨学科探索。AI 推荐仅按需触发；08:00 仅为阅读提醒。</p></div>' +
      '<span class="r-caption">配置 v' + esc(state.config.version) + (state.configDirty ? " · 待同步" : "") + '</span></div>' +
      '<div class="r-actions"><select id="r-mode">' +
      '<option value="default">默认：核心研究 + 跨学科</option><option value="more">再推荐两篇</option>' +
      '<option value="discover">探索新研究方向</option><option value="topic">指定主题</option></select>' +
      '<input id="r-topic" placeholder="可选：指定研究主题" aria-label="研究主题">' +
      actionButton("recommend", "生成并复制推荐指令", ' class="r-primary"') +
      actionButton("open-chat", "打开 ChatGPT") + '</div>' +
      '<p class="r-muted">静态网页不能直接向固定 ChatGPT 对话发送消息。点击复制指令后，在 ChatGPT 中粘贴并发送；若配置待同步，指令要求先完成 GitHub 配置写入，再开始推荐。</p>' +
      '<div class="r-cards">' + (selected.length ? selected.map(function (x) { return paperCard(x.paper, x.event.track); }).join("") :
      '<div class="r-empty">尚未生成第一批论文推荐。这里不会预装虚构文献。通过推荐指令启动 ChatGPT 的真实检索。</div>') + '</div>';
  }
  function library() {
    var papers = filtered();
    return '<div class="r-intro"><div><h2>文献库</h2><p>支持关键词、作者、期刊、DOI和研究方向检索。阅读反馈与笔记先保留在独立的科研本地存储。</p></div>' +
      '<b>' + state.papers.filter(function (p) { return !p.deletedAt; }).length + ' 篇</b></div>' +
      '<form id="r-filter" class="r-filter"><input name="q" placeholder="检索标题、作者、期刊、DOI、关键词" value="' + attr(ui.query) + '">' +
      '<select name="status"><option value="all">全部阅读状态</option>' + C.PAPER_STATUSES.map(function (v) { return '<option value="' + v +
      '"' + (ui.status === v ? " selected" : "") + '>' + v + '</option>'; }).join("") + '</select>' +
      '<select name="track"><option value="all">全部研究类别</option><option value="core"' +
      (ui.track === "core" ? " selected" : "") + '>核心研究</option><option value="explore"' +
      (ui.track === "explore" ? " selected" : "") + '>跨学科探索</option></select>' +
      '<select name="order"><option value="recommend">按推荐日期</option><option value="published"' +
      (ui.order === "published" ? " selected" : "") + '>按首次在线发表日期</option></select>' +
      '<button type="submit">筛选</button></form>' +
      '<div class="r-actions">' + actionButton("import", "粘贴并验证 ChatGPT JSON") +
      actionButton("sync-papers", "复制科研归档同步指令") + actionButton("refresh", "检查 GitHub 最新文件") + '</div>' +
      '<div class="r-cards">' + (papers.length ? papers.map(function (p) { return paperCard(p); }).join("") :
      '<div class="r-empty">没有符合当前条件的论文。</div>') + '</div>';
  }
  function candidates() {
    var list = state.candidates.filter(function (c) { return c.status !== "已排除"; });
    return '<div class="r-intro"><div><h2>候选与待核实</h2><p>手动添加 DOI 或官方文章链接，只保存待核实线索，不自动伪造文献信息。</p></div></div>' +
      '<form id="r-candidate-form" class="r-filter"><input name="identifier" required placeholder="DOI 或官方论文 URL">' +
      '<button type="submit" class="r-primary">添加候选</button></form><div class="r-list">' +
      (list.length ? list.map(function (c) {
        return '<div class="r-candidate"><span>' + esc(c.doi || c.sourceUrl) + '</span><select data-r-candidate="' + attr(c.id) + '">' +
          C.CANDIDATE_STATUSES.map(function (s) { return '<option' + (s === c.status ? " selected" : "") +
          '>' + s + '</option>'; }).join("") + '</select></div>';
      }).join("") : '<div class="r-empty">目前没有待核实候选。</div>') + '</div>';
  }
  function interests() {
    var cfg = state.config;
    function weightRow(track, label) {
      var data = cfg.tracks[track];
      return '<fieldset class="r-weights"><legend>' + label + '</legend>' +
        C.DIMENSIONS.map(function (k) { var names = { novelty: "创新性", relevance: "研究相关性", evidence: "证据质量", inspiration: "科研启发性" };
          return '<label>' + names[k] + '<input type="number" step="0.05" min="0" max="1" name="' + track + "_" +
          k + '" value="' + data.weights[k] + '"></label>';
        }).join("") +
        '<label>最低综合分<input type="number" step="0.5" min="1" max="5" name="' + track +
        '_minOverall" value="' + data.minOverall + '"></label>' +
        '<label>最低证据分<input type="number" step="0.5" min="1" max="5" name="' + track +
        '_minEvidence" value="' + data.minEvidence + '"></label></fieldset>';
    }
    return '<div class="r-intro"><div><h2>研究兴趣与筛选配置</h2><p>配置修改先保存本地。下一次推荐须由 ChatGPT 完成 GitHub 写入核验后再进行。</p></div>' +
      '<span class="r-caption">当前版本 v' + esc(cfg.version) + '</span></div>' +
      '<div class="r-interests">' + (cfg.interests || []).map(function (it) {
        return '<div class="r-interest"><strong>' + esc(it.label) + '</strong><small>' +
        esc(Array.isArray(it.keywords) ? it.keywords.join(" · ") : "") + ' · ' + esc(it.track) + ' · 优先级' + esc(it.priority) +
        ' · ' + (it.enabled === false ? "已暂停" : "已启用") + '</small>' +
        actionButton("toggle-interest", it.enabled === false ? "启用此方向" : "暂停此方向",
          ' data-r-interest="' + attr(it.id) + '"') + '</div>';
      }).join("") + '</div>' +
      '<form id="r-interest-form" class="r-filter">' +
      '<input name="label" required maxlength="100" placeholder="新增研究方向名称（由你确认）">' +
      '<input name="keywords" placeholder="英文关键词，以逗号分隔">' +
      '<select name="track"><option value="core">核心研究</option><option value="explore">跨学科</option></select>' +
      '<select name="priority"><option value="3">普通优先级</option><option value="4">较高优先级</option><option value="5">最高优先级</option></select>' +
      '<button type="submit">确认添加方向</button></form>' +
      '<form id="r-config">' + weightRow("core", "核心研究评分权重") +
      weightRow("explore", "跨学科探索评分权重") +
      '<label class="r-block">默认稍后提醒（分钟）<input type="number" name="snoozeMinutes" min="10" max="1440" step="10" value="' +
      esc(cfg.snoozeMinutes || 60) + '"></label>' +
      '<label class="r-block">固定 ChatGPT 对话网址（可选）<input type="url" name="chatUrl" placeholder="https://chatgpt.com/c/..." value="' + attr(state.chatUrl) + '"></label>' +
      '<div class="r-actions"><button type="submit" class="r-primary">保存新配置版本</button>' +
      actionButton("sync-config", "复制配置同步指令") + '</div></form>' +
      '<div class="r-revisions"><h3>历史配置版本</h3>' +
      (state.configHistory.length ? state.configHistory.slice(-10).reverse().map(function (item) {
        return '<div>v' + esc(item.version) + ' · ' + esc(item.savedAt) + ' ' +
        actionButton("restore-config", "恢复此版本", ' data-r-version="' + attr(item.version) + '"') + '</div>';
      }).join("") : '<p class="r-muted">本地尚无历史配置版本。</p>') + '</div>';
  }
  function recycle() {
    var deleted = state.papers.filter(function (p) { return !!p.deletedAt; });
    return '<div class="r-intro"><div><h2>回收站</h2><p>软删除的论文永不参与自动重荐，恢复后才可重新进入文献库。</p></div></div>' +
      (deleted.length ? deleted.map(function (p) {
        return '<div class="r-candidate"><span>' + esc(p.title) + '（删除于 ' + esc(p.deletedAt) + '）</span>' +
        actionButton("restore-paper", "恢复论文", ' data-r-id="' + attr(p.id) + '"') + '</div>';
      }).join("") : '<div class="r-empty">回收站为空。</div>');
  }
  function render() {
    if (!mount) return;
    var body = ui.tab === "today" ? today() : ui.tab === "library" ? library() :
      ui.tab === "candidates" ? candidates() : ui.tab === "interests" ? interests() : recycle();
    mount.innerHTML = '<div class="r-head"><div><h2>科研文献</h2><small>发现 · 验证 · 阅读 · 归档 · 关联研究</small></div>' +
      '<div class="r-right"><span class="r-caption">' +
      (state.configDirty || state.paperDirty ? "存在未同步的本地科研修改" : "本地无待提交更改") + '</span>' +
      actionButton("refresh", "刷新远程数据") + '</div></div>' +
      activeTab() + (ui.notice ? '<div class="r-notice">' + esc(ui.notice) + '</div>' : "") +
      (ui.lastError ? '<div class="r-warning">' + esc(ui.lastError) + '</div>' : "") + body +
      '<p class="r-footer">论文、评价和公开笔记可能通过 GitHub 发布。此模块不读取、删除或上传原工作台的个人任务与工作记录。科研数据本地草稿不等于 GitHub 已保存。</p>';
  }
  async function fetchRemote() {
    ui.lastError = "";
    try {
      var base = "research/data/";
      var responses = await Promise.all([
        fetch(base + "papers.json?v=" + Date.now(), { cache: "no-store" }),
        fetch(base + "config.json?v=" + Date.now(), { cache: "no-store" })
      ]);
      if (!responses[0].ok || !responses[1].ok) throw new Error("远程科研 JSON 文件不可读取");
      var archive = await responses[0].json(), config = await responses[1].json();
      if (archive.schemaVersion !== 1 || !Array.isArray(archive.papers) || config.schemaVersion !== 1 || !config.tracks)
        throw new Error("远程 JSON 版本或结构不合法");
      var current = C.clone(state.papers);
      var localCandidateSnapshot = C.clone(state.candidates);
      var remoteMap = new Map(archive.papers.map(function (p) { return [C.keyOf(p), p]; }));
      var papersIdentical = current.every(function (p) {
        var remote = remoteMap.get(C.keyOf(p));
        return !!remote && sameData(p, C.normalizePaper(remote));
      });
      var candidateMap = new Map((archive.candidates || []).map(function (c) { return [c.id, c]; }));
      var candidatesIdentical = localCandidateSnapshot.every(function (c) { return sameData(c, candidateMap.get(c.id)); });
      if (state.paperDirty && papersIdentical && candidatesIdentical) state.paperDirty = false;
      if (state.configDirty && sameData(state.config, config)) state.configDirty = false;
      state.papers = C.mergePapers(current, archive.papers);
      if (!state.configDirty && Number(config.version) >= Number(state.config.version)) state.config = config;
      var candidateIds = new Set(state.candidates.map(function (c) { return c.id; }));
      (archive.candidates || []).forEach(function (c) { if (c && c.id && !candidateIds.has(c.id)) { state.candidates.push(c); candidateIds.add(c.id); } });
      state.remoteRevision = archive.revision || 0;
      ui.lastFetch = new Date().toLocaleString();
      ui.notice = "已读取 GitHub Pages 上可见的科研文件（" + ui.lastFetch +
        "）。提交 GitHub 与 Pages 发布可能不同步；本地未提交的修改仍被保留。";
      save();
    } catch (err) {
      ui.lastError = "远程科研文件检查失败：" + (err.message || String(err)) +
        "。不会用空结果清除本地论文。请检查部署状态或网络。";
    }
    render();
  }
  async function copy(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
      else {
        var area = document.createElement("textarea");
        area.value = text;
        area.style.position = "fixed";
        area.style.top = "-10000px";
        document.body.appendChild(area);
        area.select();
        if (!document.execCommand("copy")) throw new Error("copy");
        area.remove();
      }
      banner("已复制到剪贴板。请在 ChatGPT 对话中粘贴发送；复制不代表数据已提交 GitHub。");
    } catch (err) {
      showPaste(text);
    }
  }
  function showPaste(value) {
    var root = document.getElementById("r-dialog-root");
    if (!root) {
      root = document.createElement("div");
      root.id = "r-dialog-root";
      document.body.appendChild(root);
    }
    root.innerHTML = '<div class="r-overlay"><div class="r-dialog"><h3>复制下列内容</h3>' +
      '<textarea id="r-fallback-text" rows="14"></textarea><div class="r-actions">' +
      actionButton("close-dialog", "关闭") + '</div></div></div>';
    document.getElementById("r-fallback-text").value = value;
    document.getElementById("r-fallback-text").select();
  }
  function closeDialog() { var e = document.getElementById("r-dialog-root"); if (e) e.innerHTML = ""; }
  function configSyncPrompt() {
    return "请仅同步 Focus & Growth 公开仓库 tang0709/focus-growth 的 research/data/config.json，不修改任务或邮箱数据。\n" +
      "请先读取远程配置与版本，检测并发修改，必要时停止并报告冲突。成功写入和回读验证后，再告知真实 commit SHA。" +
      " 不得声称 GitHub Pages 已立即刷新。完整目标 JSON：\n" + JSON.stringify(state.config, null, 2);
  }
  function archiveSyncPrompt() {
    return "请同步 Focus & Growth 公开仓库 tang0709/focus-growth 的 research/data/papers.json。\n" +
      "这是用户明确要求同步的科研数据，不包含任何工作任务数据。先获取远程最新版本，按 DOI 规范化合并论文、推荐事件、笔记和软删除，避免覆盖并发编辑，写入后回读校验。" +
      "若发现冲突或写入权限不足，停止并报告，不得谎称同步成功。网页提交与 Pages 发布是两种状态。\n" +
      "待合并 JSON：\n" + JSON.stringify({
        schemaVersion: 1, revision: state.remoteRevision, papers: state.papers, candidates: state.candidates
      }, null, 2);
  }
  function openChat() {
    var chat = state.chatUrl || "https://chatgpt.com/";
    var parsed = C.safeUrl(chat);
    try {
      var host = new URL(parsed).hostname;
      if (!["chatgpt.com", "www.chatgpt.com"].includes(host)) throw new Error("bad host");
      window.open(parsed, "_blank", "noopener,noreferrer");
    } catch (err) { banner("固定对话 URL 非 chatgpt.com 官方地址。请在研究兴趣页面重新设置。"); }
  }
  function runRecommend() {
    var mode = document.getElementById("r-mode")?.value || "default";
    var topic = document.getElementById("r-topic")?.value.trim() || "";
    if (mode === "topic" && !topic) { banner("选择指定主题时必须填写主题。"); return; }
    copy(C.recommendationPrompt(state.config, state.papers, mode, topic, state.configDirty));
  }
  function paperById(id) { return state.papers.find(function (p) { return p.id === id; }); }
  function handleClick(event) {
    var tab = event.target.closest("[data-r-tab]");
    if (tab) { ui.tab = tab.getAttribute("data-r-tab"); ui.notice = ""; render(); return; }
    var feedback = event.target.closest("[data-r-feedback]");
    if (feedback) {
      var fp = paperById(feedback.getAttribute("data-r-id"));
      if (fp) { fp.feedback = feedback.getAttribute("data-r-feedback"); markChanged("paper"); banner("已保存明确兴趣反馈，本地待科研归档同步。"); }
      return;
    }
    var button = event.target.closest("[data-r-action]");
    if (!button) return;
    var act = button.getAttribute("data-r-action"), id = button.getAttribute("data-r-id"), p = paperById(id);
    if (act === "recommend") runRecommend();
    else if (act === "open-chat") openChat();
    else if (act === "refresh") fetchRemote();
    else if (act === "sync-config") copy(configSyncPrompt());
    else if (act === "sync-papers") copy(archiveSyncPrompt());
    else if (act === "close-dialog") closeDialog();
    else if (act === "toggle-interest") {
      var interestId = button.getAttribute("data-r-interest");
      var nextConfig = C.clone(state.config);
      var interest = (nextConfig.interests || []).find(function (it) { return it.id === interestId; });
      if (!interest) return;
      interest.enabled = interest.enabled === false;
      state.configHistory.push({ version: state.config.version, savedAt: new Date().toISOString(), config: C.clone(state.config) });
      nextConfig.version = Number(state.config.version) + 1;
      nextConfig.updatedAt = new Date().toISOString();
      state.config = nextConfig;
      markChanged("config");
      banner("研究方向状态已保存为配置 v" + nextConfig.version + "，待同步 GitHub。");
    }
    else if (act === "import") {
      showPaste("请把 ChatGPT 返回的符合 research/SCHEMA.md 的 JSON 粘贴在此处，然后点击下面的「验证并导入」按钮。");
      var d = document.querySelector("#r-dialog-root .r-actions");
      if (d) d.insertAdjacentHTML("afterbegin", actionButton("parse-import", "验证并导入"));
    } else if (act === "parse-import") {
      try {
        var bundle = JSON.parse(document.getElementById("r-fallback-text").value);
        var result = C.importBundle(bundle, state.papers, state.config);
        if (!result.ok) { alert("导入被拒绝：\n" + result.errors.slice(0, 10).join("\n")); return; }
        state.papers = result.papers;
        markChanged("paper");
        closeDialog();
        banner("已验证并导入 " + result.importedCount + " 篇到本地科研存储，尚未写入 GitHub。");
      } catch (err) { alert("不是有效 JSON：" + err.message); }
    } else if (act === "delete-paper" && p) {
      if (confirm("将该论文移至回收站？不会物理删除记录。")) {
        p.deletedAt = new Date().toISOString();
        markChanged("paper"); banner("论文已软删除。");
      }
    } else if (act === "restore-paper" && p) {
      p.deletedAt = null; markChanged("paper"); banner("论文已从回收站恢复。");
    } else if (act === "save-note" && p) {
      var field = mount.querySelector('[data-r-note="' + CSS.escape(id) + '"]');
      var old = (p.notes || []).filter(function (n) { return n.origin !== "local"; });
      old.push({ origin: "local", text: field ? field.value : "", updatedAt: new Date().toISOString() });
      p.notes = old;
      markChanged("paper"); banner("个人笔记已在科研本地存储中保存，尚未公开同步。");
    } else if (act === "restore-config") {
      var index = state.configHistory.findIndex(function (c) { return String(c.version) === button.getAttribute("data-r-version"); });
      if (index < 0) return;
      if (!confirm("恢复该配置？将保留现有版本并创建一个新版本。")) return;
      var previous = C.clone(state.config);
      state.configHistory.push({ version: previous.version, savedAt: new Date().toISOString(), config: previous });
      state.config = C.clone(state.configHistory[index].config);
      state.config.version = previous.version + 1;
      state.config.updatedAt = new Date().toISOString();
      markChanged("config"); banner("已恢复配置并创建新版本 v" + state.config.version + "。");
    }
  }
  function handleSubmit(event) {
    if (event.target.id === "r-filter") {
      event.preventDefault(); var fields = new FormData(event.target);
      ui.query = String(fields.get("q") || "").trim();
      ui.status = String(fields.get("status") || "all");
      ui.track = String(fields.get("track") || "all");
      ui.order = String(fields.get("order") || "recommend");
      render();
    } else if (event.target.id === "r-candidate-form") {
      event.preventDefault();
      var raw = String(new FormData(event.target).get("identifier") || "").trim();
      var item = C.createCandidate(raw);
      if (!item) { banner("不是合法的 DOI 或 HTTP(S) 官方论文链接。"); return; }
      if (state.candidates.some(function (c) { return c.id === item.id; }) ||
        state.papers.some(function (p) { return C.keyOf(p) === item.id; })) {
        banner("该论文或候选已存在，请勿重复添加。"); return;
      }
      state.candidates.push(item); markChanged("paper");
      banner("已创建待核实候选。尚未查证标题、发表信息或期刊等级。");
    } else if (event.target.id === "r-interest-form") {
      event.preventDefault();
      var incoming = new FormData(event.target);
      var label = String(incoming.get("label") || "").trim();
      if (!label || label.length > 100) { banner("研究方向名称无效。"); return; }
      if (state.config.interests.some(function (it) { return it.label.toLowerCase() === label.toLowerCase(); })) {
        banner("该研究方向已存在。"); return;
      }
      var words = String(incoming.get("keywords") || "").split(",").map(function (x) { return x.trim(); })
        .filter(Boolean).slice(0, 20);
      var nextConfig = C.clone(state.config);
      nextConfig.interests.push({ id: "direction-" + Date.now(), label: label, keywords: words,
        track: String(incoming.get("track")) === "explore" ? "explore" : "core",
        enabled: true, priority: Number(incoming.get("priority")) || 3, source: "user-confirmed-web" });
      state.configHistory.push({ version: state.config.version, savedAt: new Date().toISOString(), config: C.clone(state.config) });
      nextConfig.version = Number(state.config.version) + 1;
      nextConfig.updatedAt = new Date().toISOString();
      state.config = nextConfig;
      markChanged("config");
      banner("研究方向已由用户确认添加，配置 v" + nextConfig.version + " 待 GitHub 同步。");
    } else if (event.target.id === "r-config") {
      event.preventDefault();
      var v = new FormData(event.target), next = C.clone(state.config);
      ["core", "explore"].forEach(function (track) {
        C.DIMENSIONS.forEach(function (d) { next.tracks[track].weights[d] = Number(v.get(track + "_" + d)); });
        next.tracks[track].minOverall = Number(v.get(track + "_minOverall"));
        next.tracks[track].minEvidence = Number(v.get(track + "_minEvidence"));
      });
      if (!C.validWeights(next.tracks.core.weights) || !C.validWeights(next.tracks.explore.weights)) {
        banner("每组四维权重之和必须为1，单项范围0–1。"); return;
      }
      if (["core", "explore"].some(function (track) {
        return !C.validHalf(next.tracks[track].minOverall) || !C.validHalf(next.tracks[track].minEvidence);
      })) { banner("最低综合分与证据分应为1–5且按0.5递增。"); return; }
      var chat = String(v.get("chatUrl") || "").trim();
      if (chat) {
        var parsed = C.safeUrl(chat);
        if (!parsed || !["chatgpt.com", "www.chatgpt.com"].includes(new URL(parsed).hostname)) {
          banner("固定对话 URL 只能使用 chatgpt.com 官方地址。"); return;
        }
      }
      var snooze = Number(v.get("snoozeMinutes"));
      if (!Number.isInteger(snooze) || snooze < 10 || snooze > 1440) { banner("稍后提醒间隔应为10–1440分钟。"); return; }
      next.snoozeMinutes = snooze;
      state.chatUrl = chat;
      state.configHistory.push({ version: state.config.version, savedAt: new Date().toISOString(), config: C.clone(state.config) });
      next.version = (Number(state.config.version) || 0) + 1;
      next.updatedAt = new Date().toISOString();
      state.config = next;
      markChanged("config"); banner("配置已保存为 v" + next.version + "（仅本地）。推荐前必须完成 GitHub 同步。");
    }
  }
  function handleChange(event) {
    var status = event.target.closest("[data-r-status]");
    if (status) {
      var p = paperById(status.getAttribute("data-r-status"));
      if (p && C.PAPER_STATUSES.includes(status.value)) { p.status = status.value; markChanged("paper"); }
    }
    var candidate = event.target.closest("[data-r-candidate]");
    if (candidate) {
      var c = state.candidates.find(function (x) { return x.id === candidate.getAttribute("data-r-candidate"); });
      if (c && C.CANDIDATE_STATUSES.includes(candidate.value)) {
        c.status = candidate.value;
        markChanged("paper");
        if (candidate.value === "已排除") render();
      }
    }
  }
  function checkReminder() {
    if (!C.shouldRemind(state.reminder, new Date(), state.config)) return;
    if (document.getElementById("r-reminder")) return;
    var date = C.localDate();
    state.reminder.lastPromptedDate = date;
    if (state.reminder.snoozeUntil && Date.now() >= state.reminder.snoozeUntil) state.reminder.snoozeUntil = null;
    save();
    var dialog = document.createElement("div");
    dialog.id = "r-reminder";
    dialog.className = "r-overlay";
    dialog.innerHTML = '<div class="r-dialog" role="dialog" aria-modal="true" aria-label="科研论文阅读提醒">' +
      '<h3>今天的科研论文阅读</h3><p>这是网页内的08:00阅读提醒，不代表已自动生成新的论文推荐。</p>' +
      '<div class="r-actions"><button data-remind="read" class="r-primary">开始阅读</button>' +
      '<button data-remind="later">稍后提醒</button><button data-remind="mute">今天不再提醒</button></div></div>';
    dialog.addEventListener("click", function (event) {
      var button = event.target.closest("[data-remind]");
      if (!button) return;
      var choice = button.getAttribute("data-remind");
      if (choice === "later") state.reminder.snoozeUntil = Date.now() + (state.config.snoozeMinutes || 60) * 60000;
      else { state.reminder.mutedDate = date; state.reminder.snoozeUntil = null; }
      save(); dialog.remove();
      if (choice === "read") {
        var nav = document.querySelector('[data-page="research"]');
        if (nav) nav.click();
        ui.tab = "today"; render();
      }
    });
    document.body.appendChild(dialog);
  }
  mount.addEventListener("click", handleClick);
  mount.addEventListener("submit", handleSubmit);
  mount.addEventListener("change", handleChange);
  document.addEventListener("click", function (event) {
    var root = document.getElementById("r-dialog-root");
    if (root && root.contains(event.target)) handleClick(event);
  });
  localLoad();
  render();
  fetchRemote();
  setInterval(checkReminder, 60000);
  window.addEventListener("focus", checkReminder);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) checkReminder(); });
  checkReminder();
  window.FocusGrowthResearch = { render: render, refresh: fetchRemote, getConfigVersion: function () { return state.config.version; } };
})();
