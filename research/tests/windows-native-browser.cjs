"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const {spawn} = require("node:child_process");
const {chromium} = require(process.env.FG_PLAYWRIGHT || "playwright-core");
const repo = path.resolve(__dirname, "../..");
const fixture = process.env.FG_RESEARCH_FIXTURE;
const work = process.env.FG_RESEARCH_TEST_DIR;
const origin = "http://127.0.0.1:18432";
const paper = {doi: "10.1234/browser-native", title: "Synthetic native research article", venue: "Fixture Journal",
  firstOnlineDate: "2026-01-01", authors: ["Fixture"], quality: {type: "journal", verified: false},
  evaluations: {core: {level: "fulltext", scores: {novelty: 4, relevance: 4, evidence: 4, inspiration: 4}}},
  events: []};
const paperId = "doi:10.1234/browser-native";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const read = async file => {
  try { return JSON.parse(await fs.readFile(file, "utf8")); }
  catch (_) { return null; }
};
async function waitFor(test, label) {
  for (let attempt = 0; attempt < 150; attempt++) {
    if (await test()) return;
    await pause(120);
  }
  throw new Error("Timed out: " + label);
}
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem("fg-research-v1-test")));
const view = page => stored(page).then(state => state?.native?.view);
const localNote = page => stored(page).then(state =>
  state?.papers?.find(item => item.id === "doi:10.1234/browser-native")?.notes?.find(n => n.origin === "local")?.text);
const button = (page, name) => page.getByRole("button", {name, exact: true});

async function scenario(channel) {
  const folder = await fs.mkdtemp(path.join(work, channel + "-"));
  const evidence = () => read(path.join(folder, "evidence.json"));
  const set = controls => fs.writeFile(path.join(folder, "control.json"), JSON.stringify(controls));
  let child;
  async function start() {
    child = spawn(fixture, [folder, repo], {windowsHide: true, stdio: "ignore"});
    await waitFor(async () => (await read(path.join(folder, "ready.json")))?.pid === child.pid, "fixture startup");
    return (await read(path.join(folder, "ready.json"))).code;
  }
  async function stop(gracefully = false) {
    if (!child || child.exitCode !== null) return;
    const terminated = new Promise(resolve => child.once("exit", resolve));
    if (gracefully) await fs.writeFile(path.join(folder, "exit"), "");
    else child.kill();
    await terminated;
  }
  const executablePath = channel === "chrome" ? process.env.FG_CHROME_EXECUTABLE : process.env.FG_EDGE_EXECUTABLE;
  let browser;
  const checks = [];
  try {
    const code = await start();
    browser = await chromium.launch({channel, executablePath, headless: true});
    const context = await browser.newContext({timezoneId: "Asia/Shanghai", viewport: {width: 1440, height: 950}});
    const errors = [];
    const foreignPosts = [];
    await context.route("**/*", route => {
      const request = route.request();
      if (new URL(request.url()).origin === origin) return route.continue();
      if (request.method() !== "GET") foreignPosts.push(new URL(request.url()).origin);
      return route.abort();
    });
    async function open() {
      const page = await context.newPage();
      page.on("pageerror", error => errors.push(error.message));
      page.on("dialog", dialog => dialog.accept());
      await page.clock.install({time: new Date("2026-11-29T22:00:00Z")});
      await page.goto(origin + "/?syncTest=1");
      await button(page, "科研文献").click();
      await button(page, "文献库").click();
      return page;
    }
    const page = await open();
    const unauthenticated = await context.request.get(origin + "/research/state", {
      headers: {"X-FG-Research": "1", Origin: origin}
    });
    assert.equal(unauthenticated.status(), 401);
    const wrongOrigin = await context.request.get(origin + "/research/state", {
      headers: {"X-FG-Research": "1", Origin: "https://example.invalid"}
    });
    assert.equal(wrongOrigin.status(), 400);
    assert.equal(wrongOrigin.headers()["access-control-allow-origin"], undefined);
    await button(page, "粘贴并验证 ChatGPT JSON").click();
    await page.locator("#r-fallback-text").fill(JSON.stringify({schemaVersion: 1, papers: [paper]}));
    await button(page, "验证并导入").click();
    await page.locator(".r-paper").waitFor();
    async function note(p, text) {
      const details = p.locator(".r-paper .r-details");
      if (!(await details.getAttribute("open") !== null)) await details.locator(":scope > summary").click();
      await details.locator("[data-r-note]").fill(text);
      await button(p, "保存本地笔记").click();
      await waitFor(async () => (await localNote(p)) === text, "durable browser note");
    }
    await note(page, "SYNTHETIC before research pairing");
    assert.equal(await view(page), null);
    await button(page, "连接 Windows 科研伴侣").click();
    await page.locator("#r-fallback-text").fill(code);
    await button(page, "确认科研配对").click();
    await waitFor(async () => (await view(page))?.pending === 1, "DPAPI native outbox from browser");
    await button(page, "立即同步私有科研数据").click();
    await waitFor(async () => (await evidence())?.revision === 1, "manual cloud commit");
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.getByText("私有 GitHub 已校验提交", {exact: false}).waitFor();
    checks.push("real loopback pairing, denied unauthenticated and foreign-origin reads, durable staging and manual receipt");

    const peer = await open();
    await stop();
    await note(page, "SYNTHETIC saved while native closed");
    await peer.locator("[data-r-status]").selectOption("阅读中");
    if (!(await stored(peer)).native.outbox[paperId + "\nstatus"]) {
      await peer.getByText("另一个标签已保存科研数据", {exact: false}).waitFor();
      await peer.locator("[data-r-status]").selectOption("阅读中");
    }
    await waitFor(async () => Boolean((await stored(peer)).native.outbox[paperId + "\nstatus"]), "peer kept its field");
    assert.equal(await localNote(peer), "SYNTHETIC saved while native closed");
    await peer.close();
    await start();
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await waitFor(async () => (await view(page))?.pending === 2, "signed reconnect after native crash");
    await page.reload();
    await button(page, "科研文献").click();
    await button(page, "文献库").click();
    await waitFor(async () => (await view(page))?.pending === 2, "page refresh with durable native queue");
    assert.equal(await localNote(page), "SYNTHETIC saved while native closed");
    checks.push("browser drafts survive outage, multi-tab editing, native restart and signed page refresh");

    await set({clock: "2026-11-30 21:02:00", offline: true});
    await button(page, "立即同步私有科研数据").click();
    await waitFor(async () => (await evidence())?.error === "research_offline", "private remote offline");
    await stop();
    await set({clock: "2026-11-30 21:03:00", offline: false, externalNote: "SYNTHETIC parallel remote note"});
    await start();
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await waitFor(async () => (await evidence())?.conflicts === 1, "durable manual retry detected field conflict");
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.getByText("笔记冲突", {exact: false}).click();
    await button(page, "保留本地字段").click();
    await waitFor(async () => (await evidence())?.revision === 3 && (await evidence())?.pending === 0, "field resolution commit");
    checks.push("offline Windows queue retries across restart and same-field conflicts retain local notes");

    const editor = page.locator("[data-r-note]");
    const detail = page.locator(".r-paper .r-details");
    if (await detail.getAttribute("open") === null) await detail.locator(":scope > summary").click();
    await editor.fill("SYNTHETIC note typed before a newer pull");
    await set({clock: "2026-11-30 21:05:00", externalNote: "SYNTHETIC newer external note"});
    await pause(300);
    await button(page, "立即同步私有科研数据").click();
    await waitFor(async () => (await view(page))?.remoteRevision === 4, "new native anchor while editor is dirty");
    assert.equal(await editor.inputValue(), "SYNTHETIC note typed before a newer pull");
    await button(page, "保存本地笔记").click();
    await waitFor(async () => (await stored(page)).native.stale.length === 1, "unsaved editor baseline remains conditional");
    await page.getByText("笔记冲突", {exact: false}).click();
    await button(page, "采用另一版本").click();
    await waitFor(async () => (await localNote(page)) === "SYNTHETIC newer external note", "explicit adoption of concurrent note");

    await page.locator("[data-r-feedback='值得精读']").click();
    await waitFor(async () => (await evidence())?.pending === 1, "stage feedback for 23:00");
    await page.close();
    await set({clock: "2026-11-30 23:01:00"});
    await waitFor(async () => (await evidence())?.scheduledDate === "2026-11-30" &&
      (await evidence())?.revision === 5, "native scheduled synchronization without browser");
    checks.push("23:00 Windows schedule commits after browser closes");

    const verifyPage = await open();
    await waitFor(async () => (await view(verifyPage))?.remoteRevision === 5, "verified browser reconnect after scheduled sync");
    assert.equal(await localNote(verifyPage), "SYNTHETIC newer external note");
    assert.equal((await stored(verifyPage)).papers[0].feedback, "值得精读");
    if (process.env.FG_BROWSER_TEST_OUTPUT) {
      await verifyPage.screenshot({path: path.join(process.env.FG_BROWSER_TEST_OUTPUT, channel + "-research-native.png")});
    }
    assert.equal(await verifyPage.evaluate(() => !!window.FocusGrowthMailReview), true);
    await button(verifyPage, "邮件管理").click();
    assert.equal(await verifyPage.locator("#mail").isVisible(), true);
    await button(verifyPage, "⌂ 工作台").click();
    await verifyPage.locator("#metrics .metric-trigger").first().click();
    assert.equal(await verifyPage.locator("#metricDetails").isVisible(), true);
    await button(verifyPage, "对话更新").click();
    await verifyPage.locator("#jsonPaste").fill(JSON.stringify({type: "patch", upsert: {tasks: [
      {id: "native-test-timer", name: "Synthetic timer", date: "2026-11-30", estimate: 25}
    ]}}));
    await button(verifyPage, "应用更新").click();
    await verifyPage.locator("#right .runbtn:enabled").first().click();
    await button(verifyPage, "科研文献").click();
    assert.equal(await verifyPage.locator("#metricDetails").isVisible(), false);
    const legacyStore = await verifyPage.evaluate(() => JSON.parse(localStorage.getItem("start-workbench-sync-test-v04")));
    assert.equal(legacyStore.taskTimer.taskId, "native-test-timer");
    assert.equal(legacyStore.tasks.length, 1);
    assert.deepEqual(errors, []);
    assert.deepEqual(foreignPosts, []);
    checks.push("native fixture preserves old mail, dashboard and running task timer without foreign writes");
    console.log(JSON.stringify({channel, version: browser.version(), checks}));
  } finally {
    if (browser) await browser.close();
    await stop(true);
  }
}

(async () => {
  if (!fixture || !work) throw new Error("Set FG_RESEARCH_FIXTURE and FG_RESEARCH_TEST_DIR");
  for (const channel of process.argv.slice(2).length ? process.argv.slice(2) : ["chrome", "msedge"]) await scenario(channel);
})().catch(error => { console.error(error); process.exitCode = 1; });
