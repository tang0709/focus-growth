"use strict";
// Run with FG_PLAYWRIGHT pointing to an installed playwright-core package if needed.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require(process.env.FG_PLAYWRIGHT || "playwright-core");
const config = require("../data/config.json");
const archive = require("../data/papers.json");
const repo = path.resolve(__dirname, "../..");
const origin = "http://focus-growth.localhost:41761";
const host = "https://api.github.com/repos/tang0709/focus-growth";
const encoding = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json" };
const sha = s => s.repeat(40);
const sample = {
  doi: "10.1234/browser-synthetic", title: "Synthetic <img src=x onerror=window.researchXss=1>",
  venue: "Fixture Journal", authors: ["Fixture Author"], keywords: ["metamaterial"],
  firstOnlineDate: "2026-01-01", sourceUrl: "https://example.org/paper",
  quality: { type: "journal", verified: true, casZone: 1, jif: null, dataYear: 2025,
    source: "https://example.org/journal-evidence", verifiedAt: "2026-01-01" },
  evaluations: {core: {level: "fulltext", scores: {novelty: 5, relevance: 4, evidence: 4, inspiration: 4}}},
  originalAbstract: "Synthetic abstract. ".repeat(150),
  summaryZh: "合成摘要".repeat(150),
  readingQuestions: {before: ["Before one", "Before two", "Before three"], after: ["After one", "After two", "After three"]},
  events: [{id: "sample-event", track: "core", date: "2026-11-30", configVersion: 1, batchId: "sample", reason: "Fixture"}]
};
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem("fg-research-v1-test")));
const waitFor = async predicate => {
  for (let counter = 0; counter < 60; counter++) {
    if (await predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error("Timed out waiting for browser state");
};

async function run(channel) {
  const executablePath = channel === "chrome" ? process.env.FG_CHROME_EXECUTABLE : process.env.FG_EDGE_EXECUTABLE;
  const browser = await chromium.launch({channel, executablePath, headless: true});
  try {
    const context = await browser.newContext({timezoneId: "Asia/Shanghai", viewport: {width: 1440, height: 1000}});
    let head = sha("a"), githubConfig = config, pagesConfig = config, offline = false, committed;
    let currentBlob = sha("b");
    const errors = [], unexpectedRequests = [], checks = [];
    const check = name => checks.push(name);
    const file = (value, blob) => ({type: "file", encoding: "base64", sha: blob,
      content: Buffer.from(JSON.stringify(value)).toString("base64")});
    await context.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: {writeText: async text => { window.copiedResearch = text; }}
      });
    });
    await context.route("**/*", async route => {
      const request = route.request(), url = new URL(request.url());
      if (request.method() !== "GET") unexpectedRequests.push(request.method() + " " + url.pathname);
      if (url.origin === origin) {
        if (offline && url.pathname.includes("/research/data/")) return route.fulfill({status: 503});
        if (url.pathname === "/research/data/config.json") return route.fulfill({json: pagesConfig});
        const relative = url.pathname === "/" ? "/index.html" : url.pathname;
        const candidate = path.resolve(repo, "." + relative);
        if (!candidate.startsWith(repo + path.sep)) return route.fulfill({status: 404});
        try {
          return await route.fulfill({body: await fs.readFile(candidate),
            contentType: (encoding[path.extname(candidate)] || "application/octet-stream") + "; charset=utf-8"});
        } catch (_) { return route.fulfill({status: 404}); }
      }
      if (request.url().startsWith(host + "/") && !offline) {
        const endpoint = request.url().slice(host.length);
        const ref = url.searchParams.get("ref");
        let json;
        if (endpoint === "/branches/main") json = {commit: {sha: head}};
        if (endpoint.startsWith("/contents/research/data/config.json")) {
          json = ref === sha("a") ? file(config, sha("b")) : file(githubConfig, currentBlob);
        }
        if (endpoint.startsWith("/contents/research/data/papers.json")) json = file(archive, sha("d"));
        if (committed && endpoint === "/commits/" + head) json = {sha: head, parents: [{sha: sha("a")}],
          files: [{filename: "research/data/config.json", status: "modified", sha: currentBlob}]};
        if (committed && endpoint === "/compare/" + head + "...main") json = {merge_base_commit: {sha: head}, status: "identical"};
        return route.fulfill(json ? {json} : {status: 404});
      }
      return route.abort();
    });

    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    page.on("dialog", dialog => dialog.accept());
    await page.clock.install({time: new Date("2026-11-29T23:59:00Z")});
    await page.goto(origin + "/?syncTest=1");
    await waitFor(async () => (await stored(page))?.bases?.config?.blobSha === sha("b"));
    const research = page.getByRole("button", {name: "科研文献", exact: true});
    const workbench = page.getByRole("button", {name: "⌂ 工作台", exact: true});
    const tab = name => page.locator("#research").getByRole("button", {name, exact: true});
    const workStore = () => page.evaluate(() => JSON.parse(localStorage.getItem("start-workbench-sync-test-v04")));
    const before = await workStore();
    await page.locator("#metrics .metric-trigger").first().click();
    assert.equal(await page.locator("#metricDetails").isVisible(), true);
    await page.getByRole("button", {name: "▤ 长期任务", exact: true}).click();
    assert.equal(await page.locator("#projects").isVisible(), true);
    assert.match(await page.locator("#projects").innerText(), /归档/);
    await page.getByRole("button", {name: "邮件管理", exact: true}).click();
    assert.equal(await page.locator("#mail").isVisible(), true);
    assert.equal(await page.evaluate(() => !!window.FocusGrowthDirectMail), true);
    await research.click();
    assert.equal(await page.locator("#metricDetails").isVisible(), false);
    assert.equal(await page.locator("#research").isVisible(), true);
    check("workbench metrics, project archive, mail navigation and research isolation");

    await tab("生成并复制推荐指令").click();
    await waitFor(() => page.evaluate(() => window.copiedResearch?.includes("只读核对")));
    await tab("文献库").click();
    await tab("粘贴并验证 ChatGPT JSON").click();
    const textbox = page.locator("#r-fallback-text");
    await textbox.fill('{"schemaVersion":1,"papers":[null]}');
    await page.getByRole("button", {name: "验证并导入", exact: true}).click();
    await page.getByRole("alert").filter({hasText: "导入被拒绝"}).waitFor();
    await textbox.fill(JSON.stringify({schemaVersion: 1, papers: [sample]}));
    await page.getByRole("button", {name: "验证并导入", exact: true}).click();
    await page.locator(".r-paper").waitFor();
    assert.equal(await page.locator("#research img").count(), 0);
    assert.equal(await page.evaluate(() => window.researchXss), undefined);
    await page.getByText("阅读前先思考 · 展开研究分析与笔记", {exact: true}).click();
    await page.getByText("展开英文原始摘要", {exact: true}).click();
    await waitFor(async () => (await stored(page)).papers[0].status === "已浏览摘要");
    await page.getByText("展开 AI 研究分析", {exact: true}).click();
    assert.equal((await page.locator(".r-paper .r-analysis").last().innerText()).length, 600);
    await page.getByRole("textbox", {name: "Before one", exact: true}).fill("Before answer");
    await tab("保存阅读前回答").click();
    await page.getByRole("textbox", {name: "After one", exact: true}).fill("After answer");
    await tab("保存阅读后回答").click();
    await waitFor(async () => (await stored(page)).papers[0].answers.after?.[0] === "After answer");
    await page.locator("[data-r-note]").fill("Local fixture note");
    await tab("保存本地笔记").click();
    await waitFor(async () => (await stored(page)).papers[0].notes[0]?.text === "Local fixture note");
    assert.deepEqual((await stored(page)).papers[0].answers.before, ["Before answer", "", ""]);
    assert.equal(await page.getByRole("link", {name: "质量核验来源"}).getAttribute("href"), sample.quality.source);
    await page.locator('#r-filter [name="from"]').fill("2025-12-31");
    await page.locator('#r-filter [name="to"]').fill("2026-01-01");
    await page.getByRole("textbox", {name: "期刊", exact: true}).fill("Fixture");
    await page.getByRole("textbox", {name: "作者", exact: true}).fill("Author");
    await page.getByRole("textbox", {name: "主题关键词", exact: true}).fill("metamaterial");
    await tab("筛选").click();
    assert.equal(await page.locator(".r-paper").count(), 1);
    await page.getByRole("textbox", {name: "作者", exact: true}).fill("Other author");
    await tab("筛选").click();
    await page.getByText("没有符合当前条件的论文。").waitFor();
    check("atomic import, literal XSS string, long summaries, source, filters, notes, answers and abstract-only status");

    await tab("待核实与候选").click();
    await page.locator("#r-candidate-form input").fill("10.1234/second-synthetic");
    await page.locator("#r-candidate-form button").click();
    await page.locator("[data-r-candidate]").selectOption("优先推荐");
    await waitFor(async () => (await stored(page)).candidates[0].status === "优先推荐");
    await page.locator("[data-r-candidate]").selectOption("已推荐");
    await page.getByText("候选须有通过验证的推荐事件", {exact: false}).waitFor();
    await tab("研究兴趣").click();
    await page.locator('[name="snoozeMinutes"]').fill("90");
    await page.locator("#r-config button[type=submit]").click();
    await waitFor(async () => (await stored(page)).config.version === 2);
    await tab("今日推荐").click();
    await tab("生成并复制推荐指令").click();
    await page.getByText("配置有待同步修改。", {exact: false}).waitFor();
    await tab("研究兴趣").click();
    await tab("复制配置同步指令").click();
    await waitFor(async () => !!(await stored(page)).queue.config);
    const operation = (await stored(page)).queue.config;
    assert.equal(operation.baseSha, sha("b"));
    assert.equal((await stored(page)).configDirty, true);
    offline = true;
    await page.reload();
    await research.click();
    await page.getByText("Pages 拉取失败", {exact: false}).waitFor();
    assert.equal((await stored(page)).queue.config.id, operation.id);
    await tab("粘贴 GitHub 回执").click();
    const receipt = {operationId: operation.id, commitSha: sha("e"), blobSha: sha("c")};
    await textbox.fill(JSON.stringify(receipt));
    await page.getByRole("button", {name: "核验回执", exact: true}).click();
    await page.getByText("回执未通过核验", {exact: false}).waitFor();
    assert.equal((await stored(page)).configDirty, true);
    offline = false; committed = true; head = sha("e"); currentBlob = sha("c"); githubConfig = operation.value;
    await page.getByRole("button", {name: "核验回执", exact: true}).click();
    await waitFor(async () => !!(await stored(page)).receipts.config);
    assert.equal((await stored(page)).configDirty, false);
    await page.getByText("内容与回执不同", {exact: false}).waitFor();
    pagesConfig = githubConfig;
    await tab("刷新远程数据").click();
    await page.getByText("内容与回执一致", {exact: false}).waitFor();
    check("candidate states, dirty recommendation gate, durable queue, offline receipt rejection and Pages lag");

    await tab("研究兴趣").click();
    await page.locator('[name="snoozeMinutes"]').fill("120");
    await page.locator("#r-config button[type=submit]").click();
    await waitFor(async () => (await stored(page)).config.snoozeMinutes === 120);
    head = sha("f"); currentBlob = sha("9");
    githubConfig = {...githubConfig, version: 3, snoozeMinutes: 150};
    await tab("刷新远程数据").click();
    await page.locator("[data-r-conflicts=config]").waitFor();
    await page.locator("[data-r-conflicts=config] select").selectOption("local");
    await tab("应用冲突选择").click();
    await waitFor(async () => (await stored(page)).config.version === 4);
    assert.equal((await stored(page)).config.snoozeMinutes, 120);
    await tab("恢复此版本").first().click();
    await waitFor(async () => (await stored(page)).config.version === 5);
    const other = await context.newPage();
    other.on("pageerror", error => errors.push(error.message));
    await other.clock.install({time: new Date("2026-11-29T23:59:00Z")});
    await other.goto(origin + "/?syncTest=1");
    await other.getByRole("button", {name: "科研文献", exact: true}).click();
    await other.getByRole("button", {name: "待核实与候选", exact: true}).click();
    await page.locator('[name="snoozeMinutes"]').fill("180");
    await page.locator("#r-config button[type=submit]").click();
    await waitFor(async () => (await stored(page)).config.snoozeMinutes === 180);
    await other.locator("[data-r-candidate]").selectOption("暂缓推荐");
    await other.getByText("另一个标签已保存科研数据", {exact: false}).waitFor();
    assert.equal((await stored(other)).candidates[0].status, "优先推荐");
    await other.locator("[data-r-candidate]").selectOption("暂缓推荐");
    await waitFor(async () => (await stored(other)).candidates[0].status === "暂缓推荐");
    assert.equal((await stored(other)).config.snoozeMinutes, 180);
    await other.close();
    check("field conflict resolution, version restoration, and stale multi-tab edit guard");

    await page.clock.fastForward(60000);
    await page.locator("#r-reminder").waitFor();
    await page.getByRole("button", {name: "稍后提醒", exact: true}).click();
    await waitFor(async () => !!(await stored(page)).reminder.snoozeUntil);
    assert.equal(await page.locator("#r-reminder").count(), 0);
    await page.clock.fastForward(181 * 60000);
    await page.getByRole("button", {name: "今天不再提醒", exact: true}).click();
    await waitFor(async () => (await stored(page)).reminder.mutedDate === "2026-11-30");
    await page.reload();
    await research.click();
    assert.equal(await page.locator("#r-reminder").count(), 0);
    await tab("文献库").click();
    assert.equal((await stored(page)).papers[0].notes[0].text, "Local fixture note");
    await tab("复制科研归档同步指令").click();
    await waitFor(async () => !!(await stored(page)).queue.papers);
    const payload = (await stored(page)).queue.papers.value;
    assert.equal(payload.revision, 1);
    assert.equal(payload.papers[0].notes.length, 0);
    assert.equal(Object.hasOwn(payload.papers[0], "answers"), false);
    if (process.env.FG_BROWSER_TEST_OUTPUT) {
      await page.screenshot({path: path.join(process.env.FG_BROWSER_TEST_OUTPUT, channel + "-research.png"), fullPage: true});
    }
    await workbench.click();
    const after = await workStore();
    for (const key of ["tasks", "projects", "plans", "history", "taskTimer"]) assert.deepEqual(after[key], before[key]);
    await page.getByRole("button", {name: "对话更新", exact: true}).click();
    await page.locator("#jsonPaste").fill(JSON.stringify({type: "patch", upsert: {tasks: [
      {id: "research-browser-timer", name: "Synthetic timer", date: "2026-11-30", estimate: 30}
    ]}}));
    await page.getByRole("button", {name: "应用更新", exact: true}).click();
    await waitFor(async () => (await workStore()).tasks.some(task => task.id === "research-browser-timer"));
    const runnable = page.locator("#right .runbtn:enabled").first();
    await runnable.click();
    const running = (await workStore()).taskTimer;
    assert.ok(running?.taskId);
    await research.click();
    await page.clock.runFor(1500);
    assert.equal((await workStore()).taskTimer.taskId, running.taskId);
    await workbench.click();
    assert.equal(await page.locator("#taskTimerPanel").isVisible(), true);
    assert.deepEqual(unexpectedRequests, []);
    assert.deepEqual(errors, []);
    check("08:00 snooze and mute persist, old data retained, running task timer survives navigation");
    process.stdout.write(JSON.stringify({channel, version: browser.version(), checks}) + "\n");
  } finally { await browser.close(); }
}

(async () => {
  for (const channel of process.argv.slice(2).length ? process.argv.slice(2) : ["chrome", "msedge"]) {
    await run(channel);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
