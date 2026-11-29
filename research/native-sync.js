(function () {
  "use strict";
  const local = "http://127.0.0.1:18432";
  const pages = "https://tang0709.github.io";
  const test = location.origin === local && new URLSearchParams(location.search).get("syncTest") === "1";
  const base = test ? local : location.origin === pages && location.pathname.startsWith("/focus-growth/") ?
    "http://127.0.0.1:18431" : "";
  const fields = ["note", "status", "feedback"];
  const keyOf = (id, field) => id + "\n" + field;
  const empty = () => ({ connected: false, observed: {}, outbox: {}, manual: false, stale: [], view: null });

  function create({ transact, state, save, render, paper }) {
    const keys = window.CreateFocusGrowthDeviceSession?.({lockScope: "research", databasePrefix: "fg-research-device-v1",
      domain: "FocusGrowth/research/session/v1"});
    let session = null, active = false, recovering = null, busy = false, error = "";
    const supported = Boolean(base && keys);
    function localValue(p, field) {
      if (field === "note") {
        return (p.notes || []).filter(n => n?.origin === "local").map(n => n.text).join("\n");
      }
      return p[field] || (field === "status" ? "未阅读" : "");
    }
    function setLocal(p, field, value) {
      if (!p) return;
      if (field === "note") {
        p.notes = (p.notes || []).filter(n => n?.origin !== "local");
        if (value) p.notes.push({origin: "local", text: value, updatedAt: new Date().toISOString()});
      } else {
        p[field] = value ?? (field === "status" ? "未阅读" : "");
        if (field === "status" && value === "已完成") p.thoroughlyReadAt ||= new Date().toISOString();
      }
    }
    function record(p, field, editorBase) {
      const native = state().native;
      const id = p.id, key = keyOf(id, field), value = localValue(p, field);
      const previous = native.outbox[key];
      const before = previous ? previous.before :
        (editorBase !== undefined ? editorBase : (native.observed[id]?.[field] ?? null));
      if (value !== before || previous) native.outbox[key] = {id, field, before, value};
    }
    function seed() {
      for (const p of state().papers) for (const field of fields) {
        const value = localValue(p, field);
        if (value && (field !== "status" || value !== "未阅读")) record(p, field);
      }
    }
    function apply(view) {
      const native = state().native;
      native.observed = view.records;
      native.view = { enabled: view.enabled, pending: view.pending, conflicts: view.conflicts,
        receipt: view.receipt, lastSuccess: view.lastSuccess, scheduledDate: view.scheduledDate,
        remoteRevision: view.remoteRevision, error: view.error };
      // Use staged browser values until acknowledged. A remote record omitted by the service grants no deletion.
      for (const [id, row] of Object.entries(view.records)) for (const field of fields) {
        const p = paper(id);
        if (p && Object.hasOwn(row, field) && !native.outbox[keyOf(id, field)] && localValue(p, field) !== row[field]) {
          setLocal(p, field, row[field]);
        }
      }
    }
    async function request(path, body) {
      const headers = {"X-FG-Research": "1"};
      if (session) headers.Authorization = "Bearer " + session;
      if (body !== undefined) headers["Content-Type"] = "application/json";
      const response = await fetch(base + "/research/" + path, {
        method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : JSON.stringify(body),
        headers, credentials: "omit", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "research_http_" + response.status);
      return result;
    }
    const sessionRequest = (path, data) => request(path.split("/").at(-1), data);
    async function recover() {
      if (!recovering) recovering = (async () => {
        session = null;
        const recovered = await keys.recover(sessionRequest);
        if (!recovered?.session) throw new Error("research_pair_required");
        session = recovered.session;
      })().finally(() => { recovering = null; });
      return recovering;
    }
    async function auth(path, body) {
      if (!session) await recover();
      try { return await request(path, body); }
      catch (err) {
        if (err.message !== "research_unauthorized") throw err;
        await recover();
        return request(path, body);
      }
    }
    async function pair(code) {
      if (!supported || busy) return;
      busy = true; error = "";
      try {
        // Obtain the tab lease before consuming the one-time native code.
        await keys.claim();
        session = (await request("pair", {code})).session;
        await keys.enroll(sessionRequest);
        await transact(() => {
          if (!state().native.connected) seed();
          state().native.connected = true;
          if (!save()) throw new Error("research_browser_save_failed");
          return true;
        }, true);
      } catch (err) { error = err.message; session = null; keys.release(); }
      finally { busy = false; render(); }
      if (!error) cycle();
    }
    async function cycle() {
      if (!supported || busy) return;
      const initialView = JSON.stringify(state().native);
      const initialError = error, initiallyActive = active;
      busy = true;
      try {
        const snapshot = await transact(() => {
          const native = state().native;
          if (!native.connected) return null;
          const changes = [];
          const encoder = new TextEncoder();
          let bytes = 0;
          for (const draft of Object.values(native.outbox).slice(0, 20)) {
            const size = encoder.encode(JSON.stringify(draft)).length;
            if (changes.length && bytes + size > 96000) break;
            changes.push(draft); bytes += size;
          }
          return { changes, manual: native.manual };
        }, true);
        if (!snapshot) return;
        let view;
        if (snapshot.changes.length) {
          const answer = await auth("stage", {changes: snapshot.changes});
          if (answer.accepted) {
            view = answer.view;
            await transact(() => {
              const native = state().native;
              for (const sent of snapshot.changes) {
                const key = keyOf(sent.id, sent.field), draft = native.outbox[key];
                if (!draft) continue;
                if (draft.before === sent.before && draft.value === sent.value) delete native.outbox[key];
                else if (draft.before === sent.before) draft.before = sent.value;
              }
              native.stale = [];
              apply(view);
              save();
            }, true);
          } else {
            await transact(() => { state().native.stale = answer.stale; save(); }, true);
          }
        }
        if (snapshot.manual) {
          // Stage all available browser edits before asking Windows to run a manual cloud cycle.
          const clean = await transact(() => Object.keys(state().native.outbox).length === 0, true);
          if (clean) {
            await auth("sync", {});
            await transact(() => { state().native.manual = false; save(); }, true);
          }
        }
        if (!view) {
          view = await auth("state");
          await transact(() => {
            const before = JSON.stringify(state().native);
            apply(view);
            if (before !== JSON.stringify(state().native)) save();
          }, true);
        }
        active = true; error = "";
      } catch (err) {
        active = false; error = err.name === "TypeError" || err.name === "TimeoutError" ?
          "Windows 科研伴侣不可达，未提交编辑仍保存在本页。" : err.message;
      } finally {
        busy = false;
        if (state().native.connected && (initiallyActive !== active || initialError !== error ||
          initialView !== JSON.stringify(state().native))) render();
      }
    }
    function manual() {
      state().native.manual = true;
      if (save()) cycle();
    }
    function resolveStage(item, choice) {
      const native = state().native;
      const key = keyOf(item.id, item.field), draft = native.outbox[key];
      if (!draft || draft.value !== item.proposed) return;
      if (choice === "local") draft.before = item.current;
      else {
        delete native.outbox[key];
        setLocal(paper(item.id), item.field, item.current);
      }
      native.stale = native.stale.filter(row => row !== item);
      if (save()) cycle();
    }
    async function resolveRemote(item, choice) {
      try {
        const view = await auth("resolve", {id: item.id, field: item.field, choice, remote: item.remote, local: item.local});
        await transact(() => { apply(view); save(); render(); }, true);
      } catch (err) { error = err.message; render(); }
    }
    window.addEventListener("online", cycle);
    window.addEventListener("storage", event => { if (event.key?.startsWith("fg-research-v1")) cycle(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) cycle(); });
    setInterval(cycle, 12000);
    return { supported, record, pair, cycle, manual, resolveStage, resolveRemote,
      info: () => ({active, error}) };
  }
  window.FGResearchNative = {create, empty};
})();
