(function () {
  "use strict";
  var C = window.FGResearchCore, G = window.FGResearchGlossary;
  var glossaryIndex, glossaryQuery = "";
  var V = window.FGResearchContract, S = window.FGResearchSync;
  var N = window.FGResearchNative;
  var K = window.FGResearchKnowledge, KU = window.FGResearchKnowledgeUI, knowledgeUI;
  var mount = document.getElementById("research");
  if (!C || !V || !S || !N || !K || !KU || !G || !mount) return;
  document.querySelector('[data-page="research"]').hidden = false;
  var STORE = new URLSearchParams(location.search).get("syncTest") === "1" ? "fg-research-v1-test" : "fg-research-v1";
  function emptyState() {
    return { schemaVersion: 1, papers: [], candidates: [], config: C.clone(C.DEFAULT_CONFIG),
      configHistory: [], configDirty: false, paperDirty: false, reminder: {}, chatUrl: "", remoteRevision: 0,
      bases: {}, queue: {}, receipts: {}, conflicts: {}, pages: null, native: N.empty(), knowledge: K.blank() };
  }
  var state = emptyState();
  var knowledgeDrafts = new Map();
  var storedRaw = null;
  var storeUnreadable = false;
  var nativeSync;
  var ui = { tab: "today", query: "", status: "all", track: "all", order: "recommend", mode: "default", topic: "",
    notice: "", lastFetch: "", lastError: "" };
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (x) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[x];
  }); }
  function attr(v) { return esc(v); }
  function shortDate(v) { return typeof v === "string" ? v.slice(0, 10) : ""; }
  function localLoad() {
    try {
      storedRaw = localStorage.getItem(STORE);
      var saved = JSON.parse(storedRaw || "null");
      state = emptyState();
      if (saved && saved.schemaVersion !== 1) throw new Error("research_schema_migration_required");
      if (saved && saved.schemaVersion === 1) {
        ["papers", "candidates", "configHistory"].forEach(function (k) {
          if (!Array.isArray(saved[k]) || saved[k].some(item => !item || typeof item !== "object" || Array.isArray(item)))
            throw new Error("research_storage_invalid");
          state[k] = saved[k];
        });
        if (saved.config && saved.config.tracks) state.config = saved.config;
        state.configDirty = saved.configDirty === true;
        state.paperDirty = saved.paperDirty === true;
        state.reminder = saved.reminder || {};
        state.chatUrl = C.safeUrl(saved.chatUrl || "");
        state.remoteRevision = Number(saved.remoteRevision) || 0;
        ["bases", "queue", "receipts", "conflicts", "pages"].forEach(function (key) {
          if (!Object.hasOwn(saved, key)) return;
          if (!(key === "pages" && saved[key] === null) &&
              (!saved[key] || typeof saved[key] !== "object" || Array.isArray(saved[key])))
            throw new Error("research_storage_invalid");
          state[key] = saved[key];
        });
        V.config(saved.config);
        if (saved.knowledge !== undefined) state.knowledge = K.validate(saved.knowledge);
        if (saved.native !== undefined) {
          var local = saved.native;
          if (!local || typeof local !== "object" || Array.isArray(local) || typeof local.connected !== "boolean" ||
            !local.outbox || typeof local.outbox !== "object" || Array.isArray(local.outbox) ||
            !local.observed || typeof local.observed !== "object" || Array.isArray(local.observed) ||
            !Array.isArray(local.stale)) throw new Error("research_native_store_invalid");
          state.native = local;
        }
      }
    } catch (err) {
      state = emptyState();
      storeUnreadable = true;
      ui.lastError = "本地科研数据无法读取或版本不兼容，保存已停用。请保留原数据以便修复。";
    }
  }
  function save() {
    if (storeUnreadable) return false;
    try {
      if (localStorage.getItem(STORE) !== storedRaw) throw new Error("storage changed");
      var next = JSON.stringify(state);
      localStorage.setItem(STORE, next);
      storedRaw = next;
      return true;
    } catch (err) { ui.lastError = "科研数据保存失败。当前修改仍在本标签内，请先保留修改，再检查存储空间或其他标签页。"; return false; }
  }
  function transaction(action, refresh) {
    if (!navigator.locks) { ui.lastError = "当前浏览器无法锁定科研存储，保存已停用。"; render(); return; }
    return navigator.locks.request(STORE, function () {
      if (storeUnreadable) { render(); return; }
      if (localStorage.getItem(STORE) !== storedRaw) {
        localLoad();
        if (storeUnreadable || !refresh) {
          ui.notice = "另一个标签已保存科研数据，当前视图已刷新。请检查并重新执行操作。";
          render(); return;
        }
      }
      return action();
    });
  }
  function markChanged(what) { if (what === "config") state.configDirty = true; else state.paperDirty = true; save(); }
  function banner(text) { ui.notice = text; render(); }
  function actionButton(action, label, extra) {
    return '<button type="button" data-r-action="' + attr(action) + '"' + (extra || "") + '>' + esc(label) + '</button>';
  }
  function activeTab() {
    return '<div class="r-tabs">' + [
      ["today", "今日推荐"], ["library", "文献库"], ["candidates", "待核实与候选"], ["interests", "研究兴趣"], ["glossary", "科研词库"], ["questions", "科研问题"], ["relations", "论文关联"], ["reports", "精读报告"], ["research-stats", "科研统计"], ["recycle", "回收站"]
    ].map(function (x) {
      return '<button type="button" data-r-tab="' + x[0] + '" class="' + (ui.tab === x[0] ? "r-active" : "") + '">' + x[1] + '</button>';
    }).join("") + '</div>';
  }
  function termText(value) {
    return G.segments(value,glossaryIndex).map(part=>part.term ?
      '<button type="button" class="r-term" data-r-action="glossary-term" data-r-term="'+attr(part.term)+'" aria-label="'+attr(part.text+'：查看术语解释')+'">'+esc(part.text)+'</button>' : esc(part.text)).join("");
  }
  // Parse existing bracket headings without changing or summarizing source text.
  function analysisSections(value) {
    var raw=String(value||"").trim(), matches=Array.from(raw.matchAll(/(?:^|\n)\s*【([^】\n]{1,40})】/g));
    if(!raw)return [];
    if(!matches.length)return [{heading:"研究解读",text:raw,tone:"neutral"}];
    var result=[];
    var before=raw.slice(0,matches[0].index).trim();
    if(before)result.push({heading:"研究概览",text:before,tone:"neutral"});
    for(var i=0;i<matches.length;i++){
      var m=matches[i],heading=m[1],text=raw.slice(m.index+m[0].length,i+1<matches.length?matches[i+1].index:raw.length).trim();
      var tone=/局限|限制|不确定|摘要级/.test(heading)?"limit":/证据|定量|结果|验证/.test(heading)?"result":/启发|价值|迁移|应用/.test(heading)?"insight":/创新|方法|机制|问题/.test(heading)?"method":"neutral";
      if(text)result.push({heading,text,tone});
    }
    return result;
  }
  function structuredAnalysis(p){
    var sections=analysisSections(p.summaryZh);
    return '<div class="r-analysis r-structured">'+(sections.length?sections.map(s=>
      '<section class="r-analysis-part r-tone-'+s.tone+'"><h4>'+esc(s.heading)+'</h4><div>'+termText(s.text)+'</div></section>').join(""):'<p>暂无完整分析。</p>')+'</div>'+
      (p.limitations?'<section class="r-analysis-part r-tone-limit"><h4>证据边界与阅读限制</h4><div>'+termText(p.limitations)+'</div></section>':"");
  }
  function termContext(g,paperId){
    var p=state.papers.find(x=>x.id===paperId);
    if(!p)return "";
    var value=[p.hook,p.summaryZh,p.limitations].filter(Boolean).join("\n");
    var lower=value.toLowerCase(), variants=[g.term,g.english,...(g.aliases||[])].filter(Boolean).sort((a,b)=>b.length-a.length);
    for(var alias of variants){
      var at=lower.indexOf(alias.toLowerCase());
      if(at<0)continue;
      var start=Math.max(0,at-50),end=Math.min(value.length,at+alias.length+75);
      return (start?"…":"")+value.slice(start,end)+(end<value.length?"…":"");
    }
    return "";
  }
  function glossaryPanel() {
    var entries=G.search(glossaryIndex,glossaryQuery);
    return '<div class="r-intro"><div><h2>科研词库</h2><p>中文、英文及缩写统一检索。阅读论文时点击带虚线下划线的术语即可查看含义。新论文附带词条后自动加入词库。</p></div><b>'+esc(glossaryIndex.entries.length)+' 个词条</b></div>'+
      '<form id="r-glossary-filter" class="r-filter"><input name="q" aria-label="搜索科研词库" placeholder="搜索中文、英文、缩写或含义" value="'+attr(glossaryQuery)+'"><button type="submit">搜索</button></form>'+
      '<p class="r-muted">匹配 '+esc(entries.length)+' 项。基础词条为通俗概念解释，具体实验定义以原文为准。</p>'+
      (entries.length?entries.map(g=>'<div class="r-glossary-row"><div><strong>'+esc(g.term)+'</strong><small>'+esc(g.english)+'</small><p>'+esc(g.definition)+'</p></div>'+actionButton("glossary-term","查看详情",' data-r-term="'+attr(g.term)+'"')+'</div>').join(""):'<div class="r-empty">尚未收录该术语。下一次论文推荐时可补充。</div>');
  }
  function showTerm(term,paperId) {
    var g=glossaryIndex.records.get(G.key(term));if(!g)return;
    var root=document.getElementById("r-dialog-root");
    if(!root){root=document.createElement("div");root.id="r-dialog-root";document.body.appendChild(root);}
    var source=C.safeUrl(g.sourceUrl||""),context=termContext(g,paperId);
    root.innerHTML='<dialog class="r-dialog r-term-dialog" aria-labelledby="r-dialog-title"><div class="r-term-heading"><small>科研词库 · 概念解释</small><h3 id="r-dialog-title">'+esc(g.term)+'</h3><p class="r-term-english">'+esc(g.english)+'</p></div>'+
      '<section class="r-term-section"><h4>它是什么？</h4><p>'+esc(g.definition)+'</p></section>'+
      (g.example?'<section class="r-term-section r-term-example"><h4>直观例子</h4><p>'+esc(g.example)+'</p></section>':'')+
      (context?'<section class="r-term-section r-term-context"><h4>在这篇论文的解读中</h4><p>'+esc(context)+'</p></section>':'')+
      (g.aliases?.length?'<section class="r-term-section"><h4>其他写法与缩写</h4><div class="r-aliases">'+g.aliases.map(a=>'<span>'+esc(a)+'</span>').join("")+'</div></section>':'')+
      (source?'<p><a href="'+attr(source)+'" target="_blank" rel="noopener noreferrer">参考来源</a></p>':'<p class="r-muted">概念解释；具体定义与适用范围以论文原文为准。</p>')+
      '<div class="r-actions">'+actionButton("close-dialog","关闭")+'</div></dialog>';
    var dialog=root.querySelector("dialog");
    dialog.addEventListener("close",function(){if(dialog.isConnected)root.replaceChildren();});
    dialog.showModal();
  }
  function qualityText(q) {
    if (q?.type==="preprint") return "预印本 · 正式发表待核实";
    if (!q || !q.verified) return "期刊 / 会议资格待核实";
    var part = q.type === "conference" ? ("会议 " + (q.tier || "顶级会议")) :
      ["期刊", q.casZone ? "中科院" + q.casZone + "区" : "", typeof q.jif === "number" ? "JIF " + q.jif : ""].filter(Boolean).join(" · ");
    return termText(part) + "（" + esc(q.dataYear || "?") + "，核验 " + esc(q.verifiedAt || "?") + "）";
  }
  function scoreText(p, track) {
    var entry = p.evaluations && p.evaluations[track];
    var provisional = !entry && p.review;
    if (!entry && !provisional) return "尚无评分";
    var values=entry?.scores || provisional.scores;
    var names = { novelty: "创新性", relevance: "相关性", evidence: "证据质量", inspiration: "科研启发" };
    var chips = C.DIMENSIONS.map(function (k) {
      var v=values?.[k], valid=typeof v==="number"&&Number.isFinite(v)&&v>=1&&v<=5;
      return '<div class="r-score-item"><span>'+names[k]+'</span><span class="r-score-track" aria-hidden="true"><i style="width:'+(valid?v*20:0)+'%"></i></span><b>'+(valid?esc(v.toFixed(1)):"N/A")+'</b></div>';
    }).join("");
    var sum = entry ? C.scoreFor(p, track, state.config) : null;
    return '<div class="r-score-panel"><div class="r-score-overall"><small>'+(provisional?"初评 · 综合分待定":"综合科研评分")+'</small><strong>'+(sum===null?"N/A":esc(sum.toFixed(2)))+'</strong>'+(sum===null?"":'<span> / 5</span>')+'</div><div class="r-score-grid">'+chips+'</div></div>';
  }
  function paperCard(p, selectedTrack) {
    var track = selectedTrack && p.evaluations && p.evaluations[selectedTrack] ? selectedTrack :
      p.evaluations && p.evaluations.core ? "core" : p.evaluations && p.evaluations.explore ? "explore" : p.review?.track || "explore";
    var evidence = p.evaluations && p.evaluations[track] && p.evaluations[track].level;
    var safePaper = C.safeUrl(p.sourceUrl || (p.doi ? "https://doi.org/" + C.normalizeDoi(p.doi) : ""));
    var link = safePaper ? '<a href="' + attr(safePaper) + '" target="_blank" rel="noopener noreferrer">查看论文原文</a>' : "";
    var latestEvent = Array.isArray(p.events) && p.events.length ? p.events[p.events.length - 1] : null;
    var exp = p.readingQuestions || {};
    function questions(items, heading, phase) {
      return Array.isArray(items) && items.length ? '<form class="r-question-form" data-r-answers="' + phase +
        '" data-r-id="' + attr(p.id) + '"><p class="r-minor">' + heading + '</p><ol>' +
        items.slice(0, 3).map(function (x, index) {
          return '<li><div class="r-question-text">' + termText(x) + '</div><textarea aria-label="' + attr(x) + '" rows="2" maxlength="10000" name="' + index + '">' +
            esc(p.answers?.[phase]?.[index] || "") + '</textarea></li>';
        }).join("") + '</ol><button type="submit">保存' + (phase === "before" ? "阅读前" : "阅读后") + '回答</button></form>' : "";
    }
    var qualified=C.qualityValid(p.quality,state.config), isReview=!!p.review&&!latestEvent;
    var reviewLabel={fulltext:"全文文本评估","related-fulltext":"相关版本全文初评",abstract:"摘要 / 官方说明初评",metadata:"元数据初评"};
    var evidenceClass=isReview?(p.review.level==="fulltext"?"full":"unverified"):!qualified?"unverified":evidence==="abstract-exception"?"abstract":"full";
    var label=isReview?reviewLabel[p.review.level]:!qualified?"待核实":evidence==="abstract-exception"?"摘要级例外":"全文评估";
    return '<article class="r-paper r-paper-'+(track==="core"?"core":"explore")+'" data-r-paper="' + attr(p.id || C.keyOf(p)) + '">' +
      '<div class="r-paper-header"><div><div class="r-paper-eyebrow"><span class="r-category">' + (track === "core" ? "核心研究" : "跨学科探索") +
      '</span><small>'+(p.firstOnlineDate?((p.quality?.type==='preprint'?'首次公开 ':'首次发表 ')+esc(shortDate(p.firstOnlineDate))):'发表日期待核实')+'</small></div><h3>' + termText(p.storyTitle || p.title) + '</h3>' +
      '<p class="r-muted r-original-title">' + termText(p.title) + '</p></div><span class="r-kind r-evidence-'+evidenceClass+'">' +
      label + '</span></div>' +
      '<p class="r-meta">' + esc(Array.isArray(p.authors) ? p.authors.join(", ") : p.authors || "作者待核实") +
      ' · ' + esc(p.venue || "刊物待核实") + ' · ' + qualityText(p.quality) +
      (C.safeUrl(p.quality?.source) ? ' · <a href="' + attr(C.safeUrl(p.quality.source)) +
        '" target="_blank" rel="noopener noreferrer">质量核验来源</a>' : "") + '</p>' +
      (p.doi?'<p class="r-muted">DOI：'+esc(p.doi)+'</p>':'<p class="r-muted">正式 DOI 待核实</p>') +
      scoreText(p, track) +
      (isReview?'<p class="r-muted">评估日期：'+esc(p.review.reviewedAt)+' · '+(qualified?"期刊/会议资格已通过":"尚未确认正式推荐资格")+' · 非每日推荐事件</p>':"") +
      (evidence === "abstract-exception" ? '<p class="r-warning">仅根据摘要等公开信息评价。证据质量与综合评分无法充分评估。</p>' : "") +
      '<section class="r-paper-hook"><h4>先读这一句 · 为什么值得关注</h4><p class="r-reason">' + termText(p.hook || p.innovation || p.summaryZh && p.summaryZh.slice(0, 170) || "尚无摘要") + '</p></section>' +
      '<details class="r-analysis-disclosure" open><summary>研究解读 · 方法、结果与启发</summary>'+structuredAnalysis(p)+(p.review?'<details><summary>核验来源与原始收录记录</summary><div class="r-analysis">'+p.review.sources.map((u,i)=>C.safeUrl(u)?'<p><a href="'+attr(C.safeUrl(u))+'" target="_blank" rel="noopener noreferrer">来源 '+(i+1)+'</a></p>':'').join('')+'<p>'+termText(p.review.origin.note)+'</p></div></details>':'')+'</details>'+
      '<div class="r-actions"><label>阅读状态 <select data-r-status="' + attr(p.id || C.keyOf(p)) + '">' +
      C.PAPER_STATUSES.map(function (v) { return '<option' + (v === (p.status || C.PAPER_STATUSES[0]) ? " selected" : "") +
        ' value="' + v + '">' + v + '</option>'; }).join("") + '</select></label>' +
      ['感兴趣', '不感兴趣', '值得精读'].map(function (v) {
        return '<button type="button" data-r-feedback="' + esc(v) + '" data-r-id="' + attr(p.id || C.keyOf(p)) +
          '" class="' + (p.feedback === v ? "r-active" : "") + '">' + v + '</button>';
      }).join("") +
      actionButton("delete-paper", "移至回收站", ' data-r-id="' + attr(p.id || C.keyOf(p)) + '"') + link + '</div>' +
      '<details class="r-details"><summary>展开阅读问题、英文摘要与个人笔记</summary>' +
      questions(exp.before, "阅读前思考", "before") +
      (p.originalAbstract ? '<details data-r-abstract="' + attr(p.id) + '"><summary>展开英文原始摘要</summary><div class="r-analysis">' +
        termText(p.originalAbstract) + '</div></details>' : '<p class="r-muted">英文摘要未转载；请查看论文原文。</p>') +
      questions(exp.after, "阅读后的反思问题", "after") +
      '<label class="r-block">个人笔记（独立私有同步）' +
      '<textarea rows="4" maxlength="20000" data-r-note="' + attr(p.id || C.keyOf(p)) + '">' +
      esc((p.notes || []).filter(function (n) { return n && n.origin === "local"; }).map(function (n) { return n.text || ""; }).join("\n")) +
      '</textarea></label>' + actionButton("save-note", "保存本地笔记", ' data-r-id="' + attr(p.id || C.keyOf(p)) + '"') +
      '</details>' + knowledgeUI.paperActions(p) +
      (latestEvent ? '<small class="r-muted">最近推荐：' + esc(latestEvent.date || "") + ' · 配置版本 ' +
        esc(latestEvent.configVersion || "?") + '</small>' : "") +
      '</article>';
  }
  function filtered() {
    return state.papers.filter(function (p) {
      if (p.deletedAt) return false;
      if (ui.status !== "all" && p.status !== ui.status) return false;
      if (ui.track !== "all" && !(p.evaluations && p.evaluations[ui.track]) && p.review?.track!==ui.track) return false;
      if ((ui.from||ui.to)&&!p.firstOnlineDate || ui.from && p.firstOnlineDate < ui.from || ui.to && p.firstOnlineDate > ui.to) return false;
      var fields = { venue: String(p.venue || ""), author: [].concat(p.authors || []).join(" "), topic: [].concat(p.keywords || []).join(" ") };
      if (Object.keys(fields).some(key => ui[key] && !fields[key].toLowerCase().includes(ui[key].toLowerCase()))) return false;
      if (ui.query) {
        var text = [p.title, p.storyTitle, p.doi, p.venue, p.summaryZh,
          Array.isArray(p.authors) ? p.authors.join(" ") : (p.authors || ""), Array.isArray(p.keywords) ? p.keywords.join(" ") : ""].join(" ").toLowerCase();
        if (text.indexOf(ui.query.toLowerCase()) < 0) return false;
      }
      return true;
    }).sort(function (a, b) {
      if (ui.order === "published") return String(b.firstOnlineDate||"").localeCompare(String(a.firstOnlineDate||""));
      var x = (a.events || []).slice(-1)[0], y = (b.events || []).slice(-1)[0];
      return String(y?.date || b.review?.reviewedAt || "").localeCompare(String(x?.date || a.review?.reviewedAt || ""));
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
    var day = C.localDate(), lastDate = events.length ? shortDate(events[0].event.date) : "";
    var selected = events.filter(function (x) { return shortDate(x.event.date) === lastDate; });
    var dateLabel = lastDate ? "最后更新日期：" + lastDate : "最后更新日期：尚未推荐";
    var dateNotice = !lastDate ? "" : lastDate === day ? "今日推荐已更新。" :
      "今日尚未更新，以下显示 " + lastDate + " 的推荐。";
    var seen = new Set();
    selected = selected.filter(function (x) { if (seen.has(x.paper.id)) return false; seen.add(x.paper.id); return true; });
    selected.sort(function (a, b) { return a.event.track === b.event.track ? 0 : a.event.track === "core" ? -1 : 1; });
    return '<div class="r-intro"><div><h2>今日推荐 <small class="r-caption" style="font-weight:normal;font-size:12px;display:inline-block;margin-left:8px">' + esc(dateLabel) + '</small></h2>' +
      (dateNotice ? '<p class="r-muted">' + esc(dateNotice) + '</p>' : '') +
      '<p>每日固定顺序：核心研究 → 跨学科探索。' + (state.config.specialAbstract.perBatch === 0 ? "仅推荐已核阅全文的论文。" : "全文优先；每批最多一篇摘要级例外。") + ' AI 推荐仅按需触发；08:00 仅为阅读提醒。</p></div>' +
      '<span class="r-caption">配置 v' + esc(state.config.version) + (state.configDirty ? " · 待同步" : "") + '</span></div>' +
      '<div class="r-actions"><select id="r-mode">' +
      '<option value="default">默认：核心研究 + 跨学科</option><option value="more">再推荐两篇</option>' +
      '<option value="discover">探索新研究方向</option><option value="topic">指定主题</option></select>' +
      '<input id="r-topic" placeholder="可选：指定研究主题" aria-label="研究主题">' +
      actionButton("recommend", "生成并复制推荐指令", ' class="r-primary"') +
      actionButton("open-chat", "打开 ChatGPT") + '</div>' +
      '<p class="r-muted">将复制的推荐指令粘贴到固定 ChatGPT 对话并发送。已核验的推荐由 ChatGPT 直接归档；返回网页后自动拉取新结果，无须复制论文 JSON。配置与公开归档有待提交改动时须先处理。</p>' +
      '<div class="r-cards">' + (selected.length ? selected.map(function (x) { return paperCard(x.paper, x.event.track); }).join("") :
      '<div class="r-empty">尚未生成第一批论文推荐。这里不会预装虚构文献。通过推荐指令启动 ChatGPT 的真实检索。</div>') + '</div>';
  }
  function libraryLeads(papers,candidates,filters) {
    const known=new Set(papers.map(C.keyOf));
    if((filters.status&&filters.status!=="all")||(filters.track&&filters.track!=="all")||filters.from||filters.to)return [];
    const words=[filters.query,filters.venue,filters.author,filters.topic].map(x=>String(x||"").trim().toLowerCase()).filter(Boolean);
    return candidates.filter(c=>c.source==="public-literature"&&c.status!=="已排除"&&c.status!=="已推荐"&&!known.has(c.id)&&
      words.every(w=>[c.note,c.doi,c.sourceUrl].join(" ").toLowerCase().includes(w)))
      .sort((a,b)=>({high:0,medium:1,low:2}[a.priority]??3)-({high:0,medium:1,low:2}[b.priority]??3)||b.addedAt.localeCompare(a.addedAt));
  }
  function libraryLeadCard(c) {
    const parts=String(c.note||"").split("；"),title=parts.shift()||c.doi||c.sourceUrl;
    return '<article class="r-paper r-paper-core"><div class="r-paper-header"><div><div class="r-paper-eyebrow"><span class="r-category">待评估线索</span><small>收录 '+esc(shortDate(c.addedAt))+'</small></div><h3>'+termText(title)+'</h3></div><span class="r-kind r-evidence-unverified">待核实</span></div>'+
      '<p class="r-meta">'+esc(c.doi||"DOI 待核实")+'</p><section class="r-paper-hook"><h4>科研价值与核验状态</h4><p class="r-reason">'+termText(parts.join("；")||"待核实研究内容")+'</p></section><div class="r-actions">'+
      (C.safeUrl(c.sourceUrl)?'<a href="'+attr(C.safeUrl(c.sourceUrl))+'" target="_blank" rel="noopener noreferrer">查看论文来源</a>':"")+
      '<label>处理状态 <select data-r-candidate="'+attr(c.id)+'">'+C.CANDIDATE_STATUSES.filter(s=>s!=="已推荐").map(s=>'<option'+(s===c.status?' selected':'')+'>'+esc(s)+'</option>').join("")+'</select></label></div></article>';
  }
  function library() {
    var papers = filtered(), leads=libraryLeads(state.papers,state.candidates,ui), totalLeads=libraryLeads(state.papers,state.candidates,{}).length;
    return '<div class="r-intro"><div><h2>文献库</h2><p>支持关键词、作者、期刊、DOI和研究方向检索。阅读反馈与笔记先保留在独立的科研本地存储。</p></div>' +
      '<b>' + (state.papers.filter(function (p) { return !p.deletedAt; }).length + totalLeads) + ' 篇</b></div>' +
      '<form id="r-filter" class="r-filter"><input name="q" placeholder="检索标题、作者、期刊、DOI、关键词" value="' + attr(ui.query) + '">' +
      '<label>首次发表起日 <input type="date" name="from" value="' + attr(ui.from) + '"></label>' +
      '<label>首次发表止日 <input type="date" name="to" value="' + attr(ui.to) + '"></label>' +
      [["venue", "期刊"], ["author", "作者"], ["topic", "主题关键词"]].map(([key, label]) =>
        '<input name="' + key + '" aria-label="' + label + '" placeholder="' + label + '" value="' + attr(ui[key]) + '">').join("") +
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
      '<div class="r-cards">' + (papers.length||leads.length ? papers.map(p=>paperCard(p)).join("")+leads.map(libraryLeadCard).join("") :
      '<div class="r-empty">没有符合当前条件的论文。</div>') + '</div>';
  }
  function candidates() {
    var list = state.candidates.filter(function (c) { return c.status !== "已排除" && (c.source !== "public-literature" || state.papers.some(p=>p.id===c.id)); });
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
    return '<div class="r-intro"><div><h2>研究兴趣与筛选配置</h2><p>配置修改先保存本地。下一次推荐须由 ChatGPT 完成 GitHub 写入核验后再进行。</p>' + (cfg.specialAbstract.perBatch === 0 ? '<p class="r-muted">仅推荐已核阅全文的论文。</p>' : '<p class="r-muted">优先全文（含 RMIT 合法订阅访问），每批最多1篇摘要级例外。通俗解读与科研词库随推荐更新。</p>') + '</div>' +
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
    glossaryIndex=G.build(state.papers);
    var oldGlossaryInput=mount.querySelector("#r-glossary-filter input");
    if(oldGlossaryInput)glossaryQuery=oldGlossaryInput.value;
    var previousMode = mount.querySelector("#r-mode");
    var previousTopic = mount.querySelector("#r-topic");
    if (previousMode) ui.mode = previousMode.value;
    if (previousTopic) ui.topic = previousTopic.value;
    for (var form of mount.querySelectorAll("[data-r-k-form]")) {
      knowledgeDrafts.set(form.dataset.rKForm, Array.from(form.elements).filter(el=>el.name&&el.type!=="file").map(el=>[el.name,el.value]));
    }
    var drafts = new Map();
    for (var field of mount.querySelectorAll("[data-r-note], [data-r-answers] textarea")) {
      if (field.value !== field.defaultValue) {
        var owner = field.closest("[data-r-answers]");
        drafts.set(JSON.stringify(owner ? [owner.dataset.rId, owner.dataset.rAnswers, field.name] : [field.dataset.rNote]),
          {value: field.value, nativeBase: field.dataset.rNativeBase});
      }
    }
    var open = Array.from(mount.querySelectorAll("[data-r-paper] details"), element => {
      var card = element.closest("[data-r-paper]");
      return [card.dataset.rPaper, Array.from(card.querySelectorAll("details")).indexOf(element), element.open];
    });
    var body = ui.tab === "today" ? today() : ui.tab === "library" ? library() :
      ui.tab === "candidates" ? candidates() : ui.tab === "glossary" ? glossaryPanel() : ui.tab === "interests" ? interests() : ui.tab === "recycle" ? recycle() : knowledgeUI.panel(ui.tab);
    mount.innerHTML = '<div class="r-head"><div><h2>科研文献</h2><small>发现 · 验证 · 阅读 · 归档 · 关联研究</small></div>' +
      '<div class="r-right"><span class="r-caption">' +
      (state.configDirty || state.paperDirty ? "存在未同步的本地科研修改" : "本地无待提交更改") + '</span>' +
      actionButton("refresh", "刷新远程数据") + '</div></div>' +
      syncStatus() + nativeStatus() +
      activeTab() + (ui.notice ? '<div class="r-notice">' + esc(ui.notice) + '</div>' : "") +
      (ui.lastError ? '<div class="r-warning">' + esc(ui.lastError) + '</div>' : "") + body +
      '<p class="r-footer">论文元数据和评价可通过公开归档发布。个人笔记、阅读状态和兴趣反馈由独立 Windows 科研范围同步，阅读问答和第三阶段知识库（问题、关联及精读路径）保留在浏览器，不进入当前云端同步范围。</p>';
    var nextMode = mount.querySelector("#r-mode"), nextTopic = mount.querySelector("#r-topic");
    if (nextMode) nextMode.value = ui.mode;
    if (nextTopic) nextTopic.value = ui.topic;
    for (var form of mount.querySelectorAll("[data-r-k-form]")) {
      for (var [key, value] of knowledgeDrafts.get(form.dataset.rKForm) || []) {
        var field=form.elements.namedItem(key);
        if (field && (field.tagName !== "SELECT" || Array.from(field.options).some(o=>o.value===value))) field.value=value;
      }
    }
    for (var [id, index, isOpen] of open) {
      var detail = mount.querySelector('[data-r-paper="' + CSS.escape(id) + '"]')?.querySelectorAll("details")[index];
      if (detail) detail.open = isOpen;
    }
    for (var field of mount.querySelectorAll("[data-r-note], [data-r-answers] textarea")) {
      var owner = field.closest("[data-r-answers]");
      var key = JSON.stringify(owner ? [owner.dataset.rId, owner.dataset.rAnswers, field.name] : [field.dataset.rNote]);
      var draft = drafts.get(key);
      if (draft) field.value = draft.value;
      if (!owner) field.dataset.rNativeBase = draft?.nativeBase ??
        JSON.stringify(state.native.observed[field.dataset.rNote]?.note ?? null);
    }
  }
  function nativeStatus() {
    if (!nativeSync?.supported) return "";
    var local = state.native, info = nativeSync.info(), view = local.view;
    var fields = {note: "笔记", status: "阅读状态", feedback: "兴趣反馈"};
    var conflicts = [["native-stage-choice", local.stale], ["native-remote-choice", view?.conflicts || []]];
    return '<section class="r-native" aria-label="Windows 私有科研同步"><h3>Windows 私有科研同步</h3>' +
      '<p class="r-muted">' + (info.active ? "已连接科研伴侣" : "科研伴侣未连接") +
      ' · 浏览器待交付 ' + Object.keys(local.outbox).length +
      ' · Windows 待提交 ' + esc(view?.pending ?? "—") + ' · ' + (view?.enabled ? "云端已启用" : "云端待启用") + '</p>' +
      '<div class="r-actions">' + actionButton("native-pair", "连接 Windows 科研伴侣") +
      (local.connected ? actionButton("native-sync", "立即同步私有科研数据") : "") + '</div>' +
      (local.manual ? '<p class="r-muted">手动请求已排队，浏览器交付编辑后交由 Windows 执行。</p>' : "") +
      (view?.receipt ? '<p class="r-muted">私有 GitHub 已校验提交 <code>' + esc(view.receipt.commitSha) + '</code></p>' : "") +
      (view?.scheduledDate ? '<p class="r-muted">最近处理的 23:00 批次 ' + esc(view.scheduledDate) + '</p>' : "") +
      (info.error || view?.error ? '<p class="r-warning">' + esc(info.error || view.error) + '</p>' : "") +
      conflicts.map(([action, items]) => items.map((item, i) =>
        '<details class="r-warning"><summary>' + esc(paperById(item.id)?.title || item.id) + ' · ' + esc(fields[item.field]) +
        '冲突</summary><pre class="r-analysis">本地\n' + esc(item.local ?? item.proposed) +
        '\n另一版本\n' + esc(item.remote ?? item.current ?? "（未记录）") + '</pre>' +
        actionButton(action, "保留本地字段", ' data-r-choice="local" data-r-index="' + i + '"') +
        actionButton(action, "采用另一版本", ' data-r-choice="remote" data-r-index="' + i + '"') + '</details>'
      ).join("")).join("") + '</section>';
  }
  var syncKinds = ["config", "papers"];
  var dirtyKey = { config: "configDirty", papers: "paperDirty" };
  var fetchId = 0, githubFresh = false;
  function projection(kind) {
    return kind === "config" ? state.config : S.project(state.papers, state.candidates,
      state.bases.papers?.value || {schemaVersion: 1, revision: state.remoteRevision});
  }
  function validate(kind, value) {
    return kind === "config" ? V.config(value) : V.archive(value, C.localDate(), false);
  }
  function applyProjection(kind, value) {
    if (kind === "config") {
      if (!S.equal(state.config, value)) state.configHistory.push({
        version: state.config.version, savedAt: new Date().toISOString(), config: state.config
      });
      state.config = value;
      return;
    }
    var previous = new Map(state.papers.map(p => [C.keyOf(p), p]));
    state.papers = value.papers.map(paper => {
      var next = C.normalizePaper(paper), old = previous.get(next.id);
      if (old?.answers) next.answers = old.answers;
      next.notes.push(...(old?.notes || []).filter(n => n?.origin === "local"));
      for (var field of ["status", "feedback", "thoroughlyReadAt"])
        if (old && Object.hasOwn(old, field)) next[field] = old[field];
      return next;
    });
    state.candidates = value.candidates;
    state.remoteRevision = value.revision;
  }
  function reconcile(kind, remote, choices) {
    var base = state.bases[kind]?.value;
    if (base && (kind === "config" ? remote.value.version < base.version :
      remote.value.revision < base.revision)) throw new Error("GitHub 版本倒退");
    if (base && state.bases[kind].blobSha !== remote.blobSha &&
        (kind === "config" ? remote.value.version === base.version : remote.value.revision === base.revision) &&
        !S.equal(base, remote.value)) throw new Error("GitHub 内容发生变化但版本未递增");
    var mine = projection(kind), queued = state.queue[kind];
    if (queued && remote.blobSha !== queued.baseSha && S.equal(queued.value, remote.value)) return;
    var cleanConfig = kind === "config" && !base && !state.configDirty;
    var result = cleanConfig ? {value: remote.value, conflicts: []} : S.merge(kind, base, mine, remote.value, choices);
    if (result.conflicts.length) {
      state.conflicts[kind] = { remote, items: result.conflicts };
      return;
    }
    validate(kind, result.value);
    delete state.conflicts[kind];
    applyProjection(kind, result.value);
    state.bases[kind] = remote;
    state[dirtyKey[kind]] = !!queued || !S.equal(result.value, remote.value);
  }
  function syncStatus() {
    var lines = syncKinds.map(kind => {
      var label = kind === "config" ? "配置" : "归档";
      var page = state.pages?.[kind];
      var receipt = state.receipts[kind], pending = state.queue[kind];
      var release = "Pages " + (page ? (kind === "config" ? "v" + page.version : "r" + page.revision) : "未核验") +
        (receipt && page ? (S.equal(receipt.value, page) ? "（内容与回执一致）" : "（内容与回执不同）") : "");
      var verified = state.bases[kind]?.value;
      var remoteLabel = verified ? (kind === "config" ? "v" + verified.version : "r" + verified.revision) : "未核验";
      return '<p class="r-muted">' + label + ' · GitHub ' + esc(remoteLabel) + ' · ' + esc(release) +
        (receipt ? ' · GitHub 已提交 <code>' + esc(receipt.commitSha) + '</code>' : '') +
        (pending ? ' · 待核验回执' + actionButton("receipt", "粘贴 GitHub 回执", ' data-r-kind="' + kind + '"') +
          actionButton("cancel-sync", "取消待提交快照", ' data-r-kind="' + kind + '"') : '') + '</p>';
    });
    var conflicts = syncKinds.map(kind => {
      var conflict = state.conflicts[kind];
      if (!conflict) return "";
      if (conflict.items.some(item => item.immutable)) return '<p class="r-warning">发现历史推荐事件冲突。请修复 GitHub 中的事件记录后重新拉取。</p>';
      return '<form class="r-warning" data-r-conflicts="' + kind + '"><h3>解决' +
        (kind === "config" ? "配置" : "归档") + '冲突</h3>' +
        conflict.items.map((item, i) => '<fieldset><legend>' + esc(item.path.join(" / ")) +
          '</legend><details><summary>对照字段内容</summary><pre class="r-analysis">本地\n' +
          esc(JSON.stringify(item.local, null, 2) ?? "（缺失）") + '\nGitHub\n' +
          esc(JSON.stringify(item.remote, null, 2) ?? "（缺失）") + '</pre></details>' +
          '<select name="' + i + '" required><option value="">选择保留版本</option><option value="local">保留本地</option>' +
          '<option value="remote">采用 GitHub</option></select></fieldset>').join("") +
        '<button type="submit">应用冲突选择</button></form>';
    });
    return lines.concat(conflicts).join("");
  }
  async function fetchRemote() {
    var request = ++fetchId;
    var pages = Promise.all(syncKinds.map(async kind => {
      var response = await fetch("research/data/" + kind + ".json?v=" + Date.now(),
        {cache: "no-store", signal: AbortSignal.timeout(10000)});
      if (!response.ok) throw new Error("Pages HTTP " + response.status);
      return validate(kind, await response.json());
    })).then(values => { V.compatible(values[1], values[0], S.equal); return values; });
    var github = S.head().then(ref => Promise.all(syncKinds.map(async kind => {
      var data = await S.read(kind, ref);
      validate(kind, data.value);
      return data;
    }))).then(values => { V.compatible(values[1].value, values[0].value, S.equal); return values; });
    var results = await Promise.allSettled([pages, github]);
    return transaction(function () {
      if (request !== fetchId) return;
      ui.lastError = "";
      if (results[0].status === "fulfilled") {
        state.pages = {config: results[0].value[0], papers: results[0].value[1]};
      } else ui.lastError = "Pages 拉取失败，保留上次核验的版本。";
      githubFresh = false;
      if (results[1].status === "fulfilled") {
        try {
          syncKinds.forEach((kind, i) => reconcile(kind, results[1].value[i]));
          githubFresh = true;
        } catch (err) { ui.lastError += " GitHub 数据与本地草稿无法合并：" + err.message; }
      } else {
        ui.lastError += " GitHub 拉取失败，使用已验证的本地数据：" + results[1].reason.message;
        if (state.pages && !state.bases.config && !state.configDirty) applyProjection("config", state.pages.config);
        if (state.pages && !state.bases.papers && !state.paperDirty) {
          var fallback = S.merge("papers", undefined, projection("papers"), state.pages.papers);
          if (!fallback.conflicts.length) applyProjection("papers", fallback.value);
        }
      }
      if (save() && githubFresh && !state.conflicts.papers && !state.conflicts.config) {
        var pending = state.reminder.pendingRoutine;
        var remoteArchive = state.bases.papers?.value;
        if (pending && remoteArchive && Array.isArray(pending.baseline)) {
          var oldIds = new Set(pending.baseline);
          var matched = remoteArchive.papers.some(p=>(p.events||[]).some(e=>e.date===pending.date && e.configVersion===pending.configVersion && !String(e.batchId||'').startsWith('scholar-alert-') && !String(e.id||'').startsWith('scholar-alert-') && !oldIds.has(e.id)));
          if (matched && window.FocusGrowthRoutineResult?.complete("research",pending.date)) {
            delete state.reminder.pendingRoutine;
            save();
          }
        }
      }
      render();
    }, true);
  }

  function prepareSync(kind) {
    if (!Object.hasOwn(dirtyKey, kind)) return;
    if (state.conflicts[kind]) { banner("请先解决冲突。"); return; }
    var operation = state.queue[kind], base = state.bases[kind];
    if (kind === "papers" && operation && operation.privacyVersion !== 2) {
      banner("旧版公开快照可能包含阅读状态或反馈。请先核验既有回执，或取消后重新准备。"); return;
    }
    if (operation && base?.blobSha !== operation.baseSha) {
      banner("GitHub 基线已更新。请核验原提交回执，或取消待提交快照后重新准备。"); return;
    }
    if (!operation) {
      if (!base) { banner("请先成功读取 GitHub 最新文件，再准备同步。"); return; }
      var value = C.clone(projection(kind));
      if (S.equal(base.value, value)) { banner("没有待提交的公开科研修改。"); return; }
      if (kind === "papers") { value.revision = base.value.revision + 1; value.updatedAt = new Date().toISOString(); }
      try { validate(kind, value); } catch (err) { banner(err.message); return; }
      operation = { id: crypto.randomUUID(), kind, baseSha: base.blobSha, value };
      if (kind === "papers") operation.privacyVersion = 2;
      state.queue[kind] = operation;
      if (!save()) { delete state.queue[kind]; render(); return; }
    }
    copy(S.instruction(operation));
  }

  async function confirmReceipt(kind, serialized) {
    var operation = state.queue[kind];
    if (!operation) return;
    try {
      var receipt = JSON.parse(serialized);
      var verified = await S.verify(operation, receipt);
      await transaction(function () {
        if (state.queue[kind]?.id !== operation.id) return;
        var latest = state.bases[kind];
        var operationVersion = kind === "config" ? operation.value.version : operation.value.revision;
        var latestVersion = kind === "config" ? latest?.value.version : latest?.value.revision;
        delete state.queue[kind];
        state.receipts[kind] = {commitSha: receipt.commitSha, blobSha: verified.blobSha, value: verified.value};
        if (!(latestVersion > operationVersion)) {
          var current = projection(kind);
          if (kind === "papers") {
            current.revision = operation.value.revision;
            current.updatedAt = operation.value.updatedAt;
            state.remoteRevision = current.revision;
          }
          state.bases[kind] = verified;
          state[dirtyKey[kind]] = !S.equal(current, verified.value);
        } else {
          state[dirtyKey[kind]] = !S.equal(projection(kind), latest.value);
        }
        save(); closeDialog(); banner("GitHub 回执已核验。Pages 发布状态单独显示。");
      }, true);
      fetchRemote();
    } catch (err) {
      var error = document.querySelector("#r-dialog-root .r-dialog-error");
      if (error) error.textContent = "回执未通过核验：" + err.message;
    }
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
  function showPaste(value, mode, kind) {
    var root = document.getElementById("r-dialog-root");
    if (!root) {
      root = document.createElement("div");
      root.id = "r-dialog-root";
      document.body.appendChild(root);
    }
    var title = mode === "import" ? "导入科研文献 JSON" : mode === "receipt" ? "核验 GitHub 提交回执" :
      mode === "native" ? "输入 Windows 科研配对码" : "复制下列内容";
    root.innerHTML = '<dialog class="r-dialog" aria-labelledby="r-dialog-title"><h3 id="r-dialog-title">' + title + '</h3>' +
      (mode === "native" ? '<p>首次连接时，浏览器内的笔记、阅读状态和反馈会排入私有科研同步。</p>' +
        '<input type="password" autocomplete="off" aria-labelledby="r-dialog-title" id="r-fallback-text" maxlength="100">' :
        '<textarea aria-labelledby="r-dialog-title" id="r-fallback-text" rows="14"></textarea>') +
      '<p class="r-dialog-error" role="alert"></p><div class="r-actions">' +
      (mode === "import" ? actionButton("parse-import", "验证并导入") :
        mode === "receipt" ? actionButton("verify-receipt", "核验回执", ' data-r-kind="' + attr(kind) + '"') :
        mode === "native" ? actionButton("native-enroll", "确认科研配对") : "") +
      actionButton("close-dialog", "关闭") + '</div></dialog>';
    document.getElementById("r-fallback-text").value = value;
    var dialog = root.querySelector("dialog");
    dialog.addEventListener("close", function () { if (dialog.isConnected) root.replaceChildren(); });
    dialog.showModal();
    document.getElementById("r-fallback-text").select();
  }
  function closeDialog() { document.querySelector("#r-dialog-root dialog")?.close(); }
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
    if (state.configDirty || state.queue.config || state.conflicts.config) {
      banner("配置有待同步修改。请在研究兴趣中提交配置并核验 GitHub 回执，再生成推荐指令。"); return;
    }
    if (state.paperDirty || state.queue.papers || state.conflicts.papers) {
      banner("公开归档存在待同步修改或冲突。请先同步回收站、候选等本地改动并核验回执，再生成推荐指令。"); return;
    }
    if (!state.bases.config || !state.bases.papers || !githubFresh) {
      banner("生成推荐前需要成功读取 GitHub 最新配置与归档。请刷新远程数据。"); return;
    }
    var routineDate = window.FocusGrowthRoutineResult?.date();
    if (routineDate) {
      state.reminder.pendingRoutine = {date:routineDate, configVersion:state.config.version,
        baseline:state.bases.papers.value.papers.flatMap(p=>(p.events||[]).map(e=>e.id))};
      if (!save()) { banner("无法保存本次推荐追踪，请检查本地存储。"); return; }
    }
    copy(C.recommendationPrompt(state.config, state.papers, mode, topic, false));
  }
  function paperById(id) { return state.papers.find(function (p) { return p.id === id; }); }
  function savePrivate(p, field, editorBase) {
    nativeSync.record(p, field, editorBase);
    if (!save()) return false;
    if (state.native.connected) nativeSync.cycle();
    return true;
  }
  async function knowledgeAction(action) {
    try { return await action(); } catch (err) { banner("科研知识库操作未完成：" + err.message); }
  }
  function handleClick(event) {
    var kb = event.target.closest("[data-r-k-action]");
    if (kb) return knowledgeAction(()=>knowledgeUI.act(kb.dataset.rKAction,kb.dataset.rKId));
    var tab = event.target.closest("[data-r-tab]");
    if (tab) { ui.tab = tab.getAttribute("data-r-tab"); ui.notice = ""; render(); return; }
    var feedback = event.target.closest("[data-r-feedback]");
    if (feedback) {
      var fp = paperById(feedback.getAttribute("data-r-id"));
      if (fp) { fp.feedback = feedback.getAttribute("data-r-feedback"); if (savePrivate(fp, "feedback")) banner("已保存私有兴趣反馈。"); }
      return;
    }
    var button = event.target.closest("[data-r-action]");
    if (!button) return;
    var act = button.getAttribute("data-r-action"), id = button.getAttribute("data-r-id"), p = paperById(id);
    var kind = button.getAttribute("data-r-kind");
    if (act === "glossary-term") showTerm(button.dataset.rTerm,button.closest("[data-r-paper]")?.dataset.rPaper);
    else if (act === "recommend") runRecommend();
    else if (act === "open-chat") openChat();
    else if (act === "refresh") fetchRemote();
    else if (act === "sync-config") prepareSync("config");
    else if (act === "sync-papers") prepareSync("papers");
    else if (act === "native-pair") showPaste("", "native");
    else if (act === "native-enroll") {
      var code = document.getElementById("r-fallback-text").value.trim();
      if (!code) return;
      closeDialog(); nativeSync.pair(code);
    }
    else if (act === "native-sync") { nativeSync.manual(); render(); }
    else if (act === "native-stage-choice" || act === "native-remote-choice") {
      var choice = button.dataset.rChoice;
      var list = act === "native-stage-choice" ? state.native.stale : state.native.view?.conflicts;
      var item = list?.[Number(button.dataset.rIndex)];
      if (!item || !["local", "remote"].includes(choice)) return;
      if (act === "native-stage-choice") { nativeSync.resolveStage(item, choice); render(); }
      else nativeSync.resolveRemote(item, choice);
    }
    else if (act === "receipt" && Object.hasOwn(dirtyKey, kind)) showPaste("", "receipt", kind);
    else if (act === "verify-receipt" && Object.hasOwn(dirtyKey, kind)) {
      confirmReceipt(kind, document.getElementById("r-fallback-text").value);
    }
    else if (act === "cancel-sync" && Object.hasOwn(dirtyKey, kind)) {
      if (!confirm("取消此待提交快照？本地草稿会保留。若已提交，请先核验回执。")) return;
      delete state.queue[kind]; save(); banner("已取消待提交快照，本地草稿仍保留。"); fetchRemote();
    }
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
    else if (act === "import") showPaste("", "import");
    else if (act === "parse-import") {
      try {
        var bundle = JSON.parse(document.getElementById("r-fallback-text").value);
        if ((state.configDirty || state.conflicts.config || state.queue.config || !state.bases.config) &&
          bundle?.papers?.some?.(paper => paper?.events?.length))
          throw new Error("请先核验配置同步回执，再导入正式推荐");
        var result = V.importPapers(bundle, {schemaVersion: 1, revision: state.remoteRevision,
          papers: state.papers, candidates: state.candidates}, state.config, C.localDate(), S.equal);
        state.papers = result.papers;
        state.candidates = result.candidates;
        markChanged("paper");
        closeDialog();
        banner("已验证并导入 " + bundle.papers.length + " 篇到本地科研存储，尚未写入 GitHub。");
      } catch (err) { document.querySelector("#r-dialog-root .r-dialog-error").textContent = "导入被拒绝：" + err.message; }
    } else if (act === "delete-paper" && p) {
      if (confirm("将该论文移至回收站？不会物理删除记录。")) {
        p.deletedAt = new Date().toISOString();
        markChanged("paper"); banner("论文已软删除。");
      }
    } else if (act === "restore-paper" && p) {
      p.deletedAt = null; markChanged("paper"); banner("论文已从回收站恢复。");
    } else if (act === "save-note" && p) {
      var field = button.closest("[data-r-paper]")?.querySelector("[data-r-note]");
      var old = (p.notes || []).filter(function (n) { return n?.origin !== "local"; });
      old.push({ origin: "local", text: field ? field.value : "", updatedAt: new Date().toISOString() });
      p.notes = old;
      var editorBase = field?.dataset.rNativeBase;
      if (savePrivate(p, "note", editorBase === undefined ? undefined : JSON.parse(editorBase))) {
        ui.notice = "个人笔记已保存在本机。"; render();
      }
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
    if (event.target.matches("[data-r-k-form]")) return knowledgeAction(()=>knowledgeUI.submit(event.target));
    if (event.target.matches("[data-r-conflicts]")) {
      var kind = event.target.getAttribute("data-r-conflicts"), conflict = state.conflicts[kind];
      if (!conflict) return;
      var form = new FormData(event.target);
      var choices = Object.fromEntries(conflict.items.map((item, i) => [item.key, form.get(String(i))]));
      try {
        reconcile(kind, conflict.remote, choices);
        save(); render();
      } catch (err) { ui.lastError = "合并结果未通过校验：" + err.message; render(); }
    } else if (event.target.matches("[data-r-answers]")) {
      var p = paperById(event.target.dataset.rId), phase = event.target.dataset.rAnswers;
      if (!p || !["before", "after"].includes(phase)) return;
      var answers = new FormData(event.target);
      p.answers = Object.assign({}, p.answers, { [phase]: (p.readingQuestions?.[phase] || []).map((_, i) =>
        String(answers.get(String(i)) || "").slice(0, 10000)) });
      if (save()) { ui.notice = "阅读回答已保存在本机。"; render(); }
    } else if (event.target.id === "r-glossary-filter") {
      glossaryQuery=String(new FormData(event.target).get("q")||"").trim();render();
    } else if (event.target.id === "r-filter") {
      event.preventDefault(); var fields = new FormData(event.target);
      ui.query = String(fields.get("q") || "").trim();
      ui.status = String(fields.get("status") || "all");
      ui.track = String(fields.get("track") || "all");
      ui.order = String(fields.get("order") || "recommend");
      for (var key of ["from", "to", "venue", "author", "topic"]) ui[key] = String(fields.get(key) || "").trim();
      if (ui.from && ui.to && ui.from > ui.to) { banner("首次发表起日须早于或等于止日。"); return; }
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
        .filter(Boolean).slice(0, 20).map(word => word.slice(0, 200));
      var nextConfig = C.clone(state.config);
      nextConfig.interests.push({ id: "direction-" + crypto.randomUUID(), label: label, keywords: words,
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
      if (p && C.PAPER_STATUSES.includes(status.value)) {
        p.status = status.value;
        if (status.value === "已完成") p.thoroughlyReadAt ||= new Date().toISOString();
        savePrivate(p, "status");
      }
    }
    var candidate = event.target.closest("[data-r-candidate]");
    if (candidate) {
      var c = state.candidates.find(function (x) { return x.id === candidate.getAttribute("data-r-candidate"); });
      if (c && C.CANDIDATE_STATUSES.includes(candidate.value)) {
        if (candidate.value === "已推荐" && !state.papers.some(p => C.keyOf(p) === c.id && p.events?.length)) {
          banner("候选须有通过验证的推荐事件，才能标记为已推荐。"); return;
        }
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
      transaction(function () {
        var choice = button.getAttribute("data-remind");
        if (choice === "later") state.reminder.snoozeUntil = Date.now() + state.config.snoozeMinutes * 60000;
        else { state.reminder.mutedDate = date; state.reminder.snoozeUntil = null; }
        save(); dialog.remove();
        if (choice === "read") {
          var nav = document.querySelector('[data-page="research"]');
          if (nav) nav.click();
          ui.tab = "today"; render();
        }
      }, true);
    });
    document.body.appendChild(dialog);
  }
  mount.addEventListener("click", function (event) { transaction(() => handleClick(event)); });
  mount.addEventListener("submit", function (event) {
    event.preventDefault();
    transaction(() => handleSubmit(event));
  });
  mount.addEventListener("change", function (event) {
    if (event.target.matches("[data-r-k-folder]")) { knowledgeUI.change(event.target); return; }
    if (event.target.matches("[data-r-k-filter],[data-r-k-question]")) transaction(() => knowledgeAction(()=>knowledgeUI.change(event.target)));
    else if (event.target.matches("[data-r-status],[data-r-candidate]")) transaction(() => handleChange(event));
  });
  mount.addEventListener("toggle", function (event) {
    var detail = event.target;
    if (!detail.matches("[data-r-abstract]") || !detail.open) return;
    transaction(function () {
      var paper = paperById(detail.dataset.rAbstract);
      if (paper?.status !== "未阅读") return;
      paper.status = "已浏览摘要";
      var select = detail.closest("[data-r-paper]")?.querySelector("[data-r-status]");
      if (select) select.value = paper.status;
      savePrivate(paper, "status");
    });
  }, true);
  document.addEventListener("click", function (event) {
    var root = document.getElementById("r-dialog-root");
    if (root && root.contains(event.target) && event.target.closest("[data-r-action]"))
      transaction(() => handleClick(event));
  });
  // Read only while the visible research view is idle. Poll Pages first so
  // ordinary idle tabs do not exhaust the anonymous GitHub API rate limit.
  var pollingReturn = false, lastReturnPoll = 0;
  function canPollReturn() {
    if (STORE !== "fg-research-v1" || document.hidden || !mount.classList.contains("show") ||
        storeUnreadable || !["today","library"].includes(ui.tab) ||
        state.configDirty || state.paperDirty || state.queue.config || state.queue.papers ||
        state.conflicts.config || state.conflicts.papers ||
        document.querySelector("#r-dialog-root dialog[open]")) return false;
    var active = document.activeElement;
    if (active && mount.contains(active) && active.matches("input,textarea,select,[contenteditable=true]")) return false;
    return !Array.from(mount.querySelectorAll("textarea,input,select")).some(function (field) {
      if (field.id === "r-mode" || field.id === "r-topic") return false;
      if (field.tagName === "SELECT") {
        var original = Array.from(field.options).findIndex(option => option.defaultSelected);
        return field.selectedIndex !== Math.max(0, original);
      }
      if (field.type === "checkbox" || field.type === "radio") return field.checked !== field.defaultChecked;
      return field.value !== field.defaultValue;
    });
  }
  async function pollRecommendationReturn() {
    if (pollingReturn || Date.now() - lastReturnPoll < 30000 || !canPollReturn()) return;
    pollingReturn = true; lastReturnPoll = Date.now();
    try {
      var response = await fetch("research/data/papers.json?v=" + Date.now(),
        {cache:"no-store",signal:AbortSignal.timeout(10000)});
      if (!response.ok) return;
      var next = validate("papers", await response.json());
      if (!canPollReturn() || S.equal(next, state.pages?.papers)) return;
      // Existing validated refresh reads both files pinned to one GitHub main
      // commit, merges safely and preserves private fields; no browser writes.
      await fetchRemote();
    } catch (err) { /* manual refresh remains available; keep last valid data */ }
    finally { pollingReturn = false; }
  }
  function remind() { transaction(checkReminder, true); }
  localLoad();
  knowledgeUI = KU.create({state:()=>state,save,render,copy,notify:banner});
  nativeSync = N.create({transact: transaction, state: () => state, save, render, paper: paperById});
  render();
  fetchRemote();
  lastReturnPoll = Date.now();
  setInterval(pollRecommendationReturn, 30000);
  setInterval(remind, 60000);
  window.addEventListener("focus", function () { remind(); void pollRecommendationReturn(); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) { remind(); void pollRecommendationReturn(); } });
  remind();
  nativeSync.cycle();
  // A mail review may use only a verified public research baseline. Never include notes or answers.
  function mailRoutingContext() {
    try {
      if (STORE !== "fg-research-v1" || storeUnreadable || localStorage.getItem(STORE) !== storedRaw ||
          !githubFresh || state.configDirty || state.paperDirty || state.queue.config || state.queue.papers ||
          state.conflicts.config || state.conflicts.papers || !state.bases.config || !state.bases.papers ||
          !S.equal(state.config, state.bases.config.value) ||
          !/^[a-f0-9]{40}$/.test(state.bases.config.blobSha)) return {ready:false};
      return {ready:true,configBlobSha:state.bases.config.blobSha,configVersion:state.config.version,
        excludeKeys:Array.from(new Set(state.papers.filter(p=>p.deletedAt||p.status==="已完成"||p.thoroughlyReadAt).map(C.keyOf).filter(Boolean)))};
    } catch (_) { return {ready:false}; }
  }
  window.FocusGrowthResearch = { render: render, refresh: fetchRemote, getConfigVersion: function () { return state.config.version; }, mailRoutingContext: mailRoutingContext };
})();
