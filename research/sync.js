(function (root) {
  "use strict";
  var C = typeof module === "object" && module.exports ? require("./core.js") : root.FGResearchCore;
  var files = { config: "research/data/config.json", papers: "research/data/papers.json" };
  var repo = "tang0709/focus-growth";
  var apiUrl = "https://api.github.com/repos/" + repo;
  var sha = value => typeof value === "string" && /^[0-9a-f]{40}$/.test(value);
  var record = value => value !== null && typeof value === "object" && !Array.isArray(value);
  function equal(a, b) {
    if (a === b) return true;
    if (a == null || b == null || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
    var keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && equal(a[key], b[key]));
  }

  function project(papers, candidates, base) {
    var publicPapers = new Map((base.papers || []).map(paper => [C.keyOf(paper), paper]));
    return Object.assign({}, base, { papers: papers.map(paper => {
      var value = C.normalizePaper(paper);
      delete value.answers;
      value.notes = value.notes.filter(n => n?.origin === "public");
      var previous = publicPapers.get(value.id);
      for (var field of ["status", "feedback", "thoroughlyReadAt"]) {
        if (previous && Object.hasOwn(previous, field)) value[field] = previous[field];
        else delete value[field];
      }
      return value;
    }), candidates });
  }

  function merge(kind, base, local, remote, choices) {
    var conflicts = [];
    function choose(path, before, mine, theirs) {
      var key = JSON.stringify(path);
      if (choices?.[key] === "local") return mine;
      if (choices?.[key] === "remote") return theirs;
      conflicts.push({ key, path, local: mine, remote: theirs });
      return mine;
    }
    function keyed(path, before, mine, theirs, id, immutable) {
      var old = new Map((before || []).map(item => [id(item), item]));
      var left = new Map(mine.map(item => [id(item), item]));
      var right = new Map(theirs.map(item => [id(item), item]));
      return Array.from(new Set([...old.keys(), ...left.keys(), ...right.keys()]), key => {
        var a = old.get(key), l = left.get(key), r = right.get(key), child = path.concat(key);
        if (immutable) {
          if (a && (!equal(a, l || a) || !equal(a, r || a))) {
            conflicts.push({ key: JSON.stringify(child), path: child, local: l, remote: r, immutable: true });
            return a;
          }
          if (a) return a;
          if (l && r && !equal(l, r)) {
            conflicts.push({ key: JSON.stringify(child), path: child, local: l, remote: r, immutable: true });
          }
          return l || r;
        }
        return field(child, a, l === undefined ? a : l, r === undefined ? a : r);
      }).sort(immutable ? (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id) : () => 0);
    }
    function field(path, before, mine, theirs) {
      var leaf = path[path.length - 1];
      if (leaf === "events") return keyed(path, before, mine || [], theirs || [], item => item.id, true);
      if (equal(mine, theirs) && !record(mine)) return mine;
      if (leaf === "weights") {
        if (equal(mine, theirs) || equal(theirs, before)) return mine;
        if (equal(mine, before)) return theirs;
        return choose(path, before, mine, theirs);
      }
      if (leaf === "interests" && Array.isArray(mine) && Array.isArray(theirs))
        return keyed(path, before, mine, theirs, item => item.id, false);
      if (record(mine) && record(theirs) && (before === undefined || record(before))) {
        return Object.fromEntries(Array.from(new Set([...Object.keys(before || {}), ...Object.keys(mine), ...Object.keys(theirs)]), key =>
          [key, field(path.concat(key), before?.[key], mine[key], theirs[key])]).filter(pair => pair[1] !== undefined));
      }
      if (equal(mine, before)) return theirs;
      if (equal(theirs, before)) return mine;
      return choose(path, before, mine, theirs);
    }

    var value;
    if (kind === "config") {
      var fields = obj => obj && Object.fromEntries(Object.entries(obj).filter(([key]) => !["version", "updatedAt"].includes(key)));
      value = Object.assign({}, field(["config"], fields(base), fields(local), fields(remote)),
        { version: remote.version, updatedAt: remote.updatedAt });
      if (!equal(fields(value), fields(remote))) {
        value.version = Math.max(local.version, remote.version + 1);
        value.updatedAt = local.updatedAt;
      }
    } else {
      value = Object.assign({}, remote, {
        papers: keyed(["papers"], base?.papers, local.papers, remote.papers, C.keyOf, false),
        candidates: keyed(["candidates"], base?.candidates, local.candidates, remote.candidates, item => item.id, false)
      });
    }
    if (kind === "papers") {
      // A migrated candidate survives in its master record. Preserve any differing local edit.
      value.candidates=value.candidates.filter(c=>!value.papers.some(p=>p.review && equal(p.review.origin,c)));
    }
    return { value, conflicts };
  }

  // Independently read immutable GitHub content. Branch writes happen in the authorized connector.
  async function get(path, load, accept) {
    var response = await (load || fetch)(apiUrl + path, {
      cache: "no-store", headers: {Accept: accept || "application/vnd.github+json"}, signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error("GitHub HTTP " + response.status);
    return response.json();
  }

  async function read(kind, ref, load) {
    if (!Object.hasOwn(files, kind) || ref !== "main" && !sha(ref)) throw new Error("无效科研读取范围");
    var file = await get("/contents/" + files[kind] + "?ref=" + ref, load, "application/vnd.github.object+json");
    if (!sha(file.sha) || file.type !== "file") throw new Error("GitHub 文件标识异常");
    var content = file.content;
    if (file.encoding !== "base64") {
      var blob = await get("/git/blobs/" + file.sha, load);
      if (blob.sha !== file.sha || blob.encoding !== "base64") throw new Error("GitHub 文件读取失败");
      content = blob.content;
    }
    var bytes = Uint8Array.from(atob(content), char => char.charCodeAt(0));
    return { blobSha: file.sha, value: JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(bytes)) };
  }
  async function head(load) {
    var branch = await get("/branches/main", load);
    if (!sha(branch.commit?.sha)) throw new Error("GitHub main 标识异常");
    return branch.commit.sha;
  }

  async function verify(operation, receipt, load) {
    if (!operation || !receipt || receipt.operationId !== operation.id || !sha(receipt.commitSha) ||
        !sha(receipt.blobSha) || receipt.blobSha === operation.baseSha) throw new Error("回执与待提交操作不匹配");
    var commit = await get("/commits/" + receipt.commitSha, load);
    if (commit.sha !== receipt.commitSha || commit.parents?.length !== 1 || !sha(commit.parents[0].sha) ||
        commit.files?.length !== 1 || commit.files[0].filename !== files[operation.kind] ||
        commit.files[0].status !== "modified" || commit.files[0].sha !== receipt.blobSha)
      throw new Error("科研回执必须对应只修改目标文件的提交");
    var [before, after, branch] = await Promise.all([
      read(operation.kind, commit.parents[0].sha, load), read(operation.kind, receipt.commitSha, load),
      get("/compare/" + receipt.commitSha + "...main", load)
    ]);
    if (before.blobSha !== operation.baseSha || after.blobSha !== receipt.blobSha ||
        !equal(after.value, operation.value) || branch.merge_base_commit?.sha !== receipt.commitSha ||
        !["ahead", "identical"].includes(branch.status)) throw new Error("GitHub 回读内容、基线或 main 归属未通过校验");
    return after;
  }

  function instruction(operation) {
    return "在我明确授权本次公开科研写入后，仅使用 GitHub connector 同步 " + repo + " 的 main。" +
      "先读取目标文件。当前 blob SHA 必须等于 baseSha。SHA 不同或返回 409/422 时停止，回网页拉取并处理冲突。" +
      "用 update_file 的 sha 参数条件写入 value 的完整 JSON，只改此文件，禁止修改任务、邮箱、凭据和其他文件。" +
      "写入后按 commit SHA 回读相同文件，内容与 value 完全一致才返回 JSON 回执 " +
      "{\"operationId\":\"" + operation.id + "\",\"commitSha\":\"实际提交SHA\",\"blobSha\":\"实际文件blob SHA\"}。" +
      "如果重试发现已写入，查找相同内容且父提交基线匹配的原提交并返回原回执。无法核实则停止。" +
      "GitHub 提交与 Pages 发布独立。操作数据：\n" + JSON.stringify({
        path: files[operation.kind], baseSha: operation.baseSha, operationId: operation.id, value: operation.value
      }, null, 2);
  }

  var api = { equal, merge, project, head, read, verify, instruction, sha };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FGResearchSync = api;
})(globalThis);
