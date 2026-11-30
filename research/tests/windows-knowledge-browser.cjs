"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const {chromium} = require(process.env.FG_PLAYWRIGHT || "playwright-core");
const repo = path.resolve(__dirname, "../..");
const origin = "http://focus-knowledge.localhost:41762";
const publishedSample = "10.1371/journal.pone.0192389";
const idA = "doi:" + publishedSample, idB = "doi:10.1234/synthetic-related";
const titles = ["Laser additive manufacturing of 3D meshes for optical applications", "Synthetic related paper"];
const fixtures = [publishedSample, "10.1234/synthetic-related"].map((doi, i) => ({
  doi, title: titles[i], sourceUrl: "https://doi.org/" + doi, firstOnlineDate: "2018-02-07",
  quality: {type: "journal", verified: false}, evaluations: {
    core: {level: "fulltext", scores: {novelty: 4, relevance: 4, evidence: 4, inspiration: 4}}
  }, events: []
}));
const work = page => page.evaluate(() => JSON.parse(localStorage.getItem("start-workbench-sync-test-v04")));
const knowledge = page => page.evaluate(() => JSON.parse(localStorage.getItem("fg-research-v1-test")).knowledge);
const btn = (page, name) => page.getByRole("button", {name, exact: true});
const research = page => btn(page, "科研文献");
const localError = (page, message) => page.locator("#research .r-notice").filter({hasText: message}).waitFor();
const modal = page => page.locator("#modalRoot .modal");
const action = (scope, target) => scope.locator('[data-r-k-action="' + target + '"]').first();
const contentTypes = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json"};
async function until(read, expected) {
  for (let attempt = 0; attempt < 90; attempt++) {
    if (await read()) return;
    await new Promise(resolve => setTimeout(resolve, 60));
  }
  throw Error("Timed out: " + expected);
}
async function run(channel) {
  const executablePath = channel === "chrome" ? process.env.FG_CHROME_EXECUTABLE : process.env.FG_EDGE_EXECUTABLE;
  const browser = await chromium.launch({channel, executablePath, headless: true});
  try {
    const context = await browser.newContext({timezoneId: "Asia/Shanghai", viewport: {width: 1536, height: 1024}});
    const errors = [], writes = [], checks = [];
    await context.addInitScript(() => Object.defineProperty(navigator, "clipboard", {
      value: {writeText: async value => { window.lastCopied = value; }}
    }));
    await context.route("**/*", async route => {
      const request = route.request(), url = new URL(request.url());
      if (request.method() !== "GET") writes.push(url.pathname);
      if (url.origin !== origin) return route.abort();
      const file = path.resolve(repo, "." + (url.pathname === "/" ? "/index.html" : url.pathname));
      if (!file.startsWith(repo + path.sep)) return route.abort();
      try {
        return await route.fulfill({body: await fs.readFile(file),
          contentType: contentTypes[path.extname(file)] + "; charset=utf-8"});
      } catch (_) { return route.fulfill({status: 404}); }
    });
    async function open() {
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      page.on("pageerror", error => errors.push(error.message));
      await page.clock.install({time: new Date("2026-11-29T22:00:00Z")});
      await page.goto(origin + "/?syncTest=1");
      await research(page).click();
      return page;
    }
    const page = await open();
    await btn(page, "文献库").click();
    await btn(page, "粘贴并验证 ChatGPT JSON").click();
    await page.locator("#r-fallback-text").fill(JSON.stringify({schemaVersion: 1, papers: fixtures}));
    await btn(page, "验证并导入").click();
    const card = page.locator(".r-paper").filter({hasText: titles[0]});
    await card.waitFor();
    const empty = await work(page);
    await action(card, "read-task").click();
    await modal(page).waitFor();
    assert.equal(await page.locator("#te").inputValue(), "60");
    assert.equal(await page.locator("#td").inputValue(), "");
    await btn(page, "取消").click();
    assert.deepEqual((await work(page)).tasks, empty.tasks);
    await action(card, "read-task").click();
    await page.locator("#te").fill("70");
    await btn(page, "确认保存").click();
    await until(async () => (await work(page)).tasks.length === 1, "paper task save");
    const paper = (await work(page)).tasks[0];
    assert.match(paper.id, /^research-task-[0-9a-f]{32}$/);
    assert.equal(paper.estimate, 70);
    assert.equal((await work(page)).taskTimer, null);
    assert.equal((await work(page)).plans.length, 0);
    await action(card, "read-task").click();
    await modal(page).getByRole("heading", {name: "编辑任务"}).waitFor();
    assert.equal(await page.locator("#te").inputValue(), "70");
    await btn(page, "取消").click();
    await page.locator("body").evaluate(el => { document.activeElement.blur(); el.focus(); });
    await page.keyboard.press("Control+z");
    await until(async () => (await work(page)).tasks.length === 0, "paper task undo");
    await action(card, "read-task").click();
    await btn(page, "确认保存").click();
    await until(async () => (await work(page)).tasks[0]?.id === paper.id, "stable paper task ID after undo");

    await action(card, "deep").click();
    await until(() => page.evaluate(() => window.lastCopied?.includes("全文精读")), "deep-reading prompt");
    await action(card, "find").click();
    await until(() => page.evaluate(() => window.lastCopied?.includes("relations")), "relation prompt");
    page.once("dialog", dialog => dialog.accept("控制试样厚度后结果是否稳定？"));
    await action(card, "question-prompt").click();
    await until(async () => (await knowledge(page)).questions.length === 1, "paper-card question prompt");
    await btn(page, "科研问题").click();
    const form = page.locator('[data-r-k-form="question"]');
    await form.locator("[name=paper]").selectOption(idA);
    await form.locator("[name=text]").fill("比较两个测量布置。");
    await form.getByRole("button", {name: "保存"}).click();
    await until(async () => (await knowledge(page)).questions.length === 2, "question form save");
    const questionRow = page.locator(".r-k-row").filter({hasText: "比较两个测量布置。"});
    await questionRow.locator("[data-r-k-question]").selectOption("已解决");
    await until(async () => (await knowledge(page)).questions[1].status === "已解决", "question status");
    await action(questionRow, "task").click();
    await until(() => page.evaluate(() => window.lastCopied?.includes("验收标准")), "question task prompt");
    await action(questionRow, "task-open").click();
    assert.equal(await page.locator("#te").inputValue(), "30");
    await btn(page, "取消").click();
    await page.locator("body").evaluate(el => { document.activeElement.blur(); el.focus(); });
    assert.equal((await work(page)).tasks.length, 1);
    await action(questionRow, "task-open").click();
    await btn(page, "确认保存").click();
    await until(async () => (await work(page)).tasks.length === 2, "question task save");
    const question = (await work(page)).tasks[1];
    assert.notEqual(question.id, paper.id);
    assert.match(question.note, /比较两个测量布置/);
    await action(questionRow, "task-open").click();
    await modal(page).getByRole("heading", {name: "编辑任务"}).waitFor();
    await btn(page, "取消").click();
    await page.keyboard.press("Control+z");
    await until(async () => (await work(page)).tasks.length === 1, "question task undo");
    await action(questionRow, "task-open").click();
    await btn(page, "确认保存").click();
    await until(async () => (await work(page)).tasks[1]?.id === question.id, "stable question task ID after undo");
    checks.push("paper and question task defaults, cancel, explicit save, duplicate reopen, undo and stable source identity");

    await btn(page, "⌂ 工作台").click();
    const lane = page.locator("[data-plan-lane]");
    await lane.waitFor();
    for (const [idx, task] of [paper, question].entries()) {
      const row = page.locator("#right .taskrow").filter({hasText: task.name});
      await page.locator("#axiswrap").evaluate(element => { element.scrollTop = 0; });
      await row.dragTo(lane, {targetPosition: {x: 32, y: 110 + 100 * idx}, steps: 16});
      await until(async () => (await work(page)).plans.some(plan => plan.taskId === task.id), "task dragged to timeline");
      const original = (await work(page)).plans.find(plan => plan.taskId === task.id);
      const block = page.locator('[data-plan-id="' + original.id + '"]');
      await block.scrollIntoViewIfNeeded();
      const box = await block.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + 9);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2, box.y + 49, {steps: 12});
      await page.mouse.up();
      await until(async () => (await work(page)).plans.some(plan => plan.id === original.id && plan.start > original.start),
        "planned block pointer drag");
      await row.locator(".runbtn").click();
      await until(async () => (await work(page)).taskTimer?.taskId === task.id, "task timer started");
      await page.clock.runFor(2200);
      await page.locator("#taskTimerPanel").getByRole("button", {name: "Ⅱ 暂停", exact: true}).click();
      await until(async () => (await work(page)).tasks.find(item => item.id === task.id)?.timerMs >= 2000, "task timer paused");
      await page.locator("#taskTimerPanel").getByRole("button", {name: "▷ 继续", exact: true}).click();
      await page.clock.runFor(1400);
      await page.locator("#taskTimerPanel button[onclick='stopTaskTimer()']").click();
      await until(async () => (await work(page)).taskTimer === null, "task timer ended");
      assert.equal((await work(page)).tasks.find(item => item.id === task.id).done, false);
    }
    assert.equal((await work(page)).plans.length, 2);
    if (process.env.FG_BROWSER_TEST_OUTPUT) {
      await page.screenshot({path: path.join(process.env.FG_BROWSER_TEST_OUTPUT, channel + "-phase3-timeline.png")});
    }
    checks.push("native mouse drag creates and moves both linked timeline blocks; both timers start, pause, resume and stop");
    await research(page).click();
    await btn(page, "论文关联").click();
    const links = page.locator('[data-r-k-form="relation"]'), batch = page.locator('[data-r-k-form="relation-import"]');
    const proposal = {from: idA, to: idB, type: "理论机制", reason: "合成比较", evidence: "第 2 节（夹具）"};
    await batch.locator("[name=json]").fill(JSON.stringify({schemaVersion: 1, relations: [proposal, {...proposal, to: "doi:10.1234/missing"}]}));
    await batch.getByRole("button", {name: "保存"}).click();
    await localError(page, "论文不存在");
    assert.equal((await knowledge(page)).links.length, 0);
    await batch.locator("[name=json]").fill(JSON.stringify({schemaVersion: 1, relations: [proposal, proposal]}));
    await batch.getByRole("button", {name: "保存"}).click();
    await localError(page, "跳过 1 条重复");
    assert.equal((await knowledge(page)).links[0].status, "待确认");
    assert.equal(await page.locator(".r-k-graph line").count(), 0);
    await action(page, "approve").click();
    await until(() => page.locator(".r-k-graph line").count().then(n => n === 1), "confirmed graph");
    await page.locator('[data-r-k-filter="focus"]').selectOption(idA);
    await page.locator('[data-r-k-filter="type"]').selectOption("理论机制");
    assert.equal(await page.locator(".r-k-graph line").count(), 1);
    await page.locator('[data-r-k-filter="status"]').selectOption("已排除");
    await until(() => page.locator(".r-k-row").count().then(n => n === 0), "status filter");
    await page.locator('[data-r-k-filter="status"]').selectOption("all");
    await action(page, "reject").click();
    await until(() => page.locator(".r-k-graph line").count().then(n => n === 0), "excluded edge leaves graph");
    await action(page, "pending").click();
    await until(async () => (await knowledge(page)).links[0].status === "待确认", "return relation to pending");
    await links.locator("[name=from]").selectOption(idA);
    await links.locator("[name=to]").selectOption(idB);
    await links.locator("[name=type]").selectOption("实验对照");
    await links.locator("[name=reason]").fill("合成对照");
    await links.getByRole("button", {name: "保存"}).click();
    await until(async () => (await knowledge(page)).links.length === 2, "manual relation proposal");
    await btn(page, "科研统计").click();
    await page.getByText("1 / 2 个科研问题已解决", {exact: false}).waitFor();
    assert.equal(await page.locator(".r-k-stats").isVisible(), true);
    checks.push("question update and prompts, atomic AI relationships, dedup, confirmation, filtering, exclusion and statistics");

    await btn(page, "精读报告").click();
    const manual = page.locator('[data-r-k-form="report"]'), bundleForm = page.locator('[data-r-k-form="report-bundle"]');
    const manifest = JSON.parse(await fs.readFile(path.join(process.env.FG_READING_SAMPLE, "registration.json"), "utf8"));
    await manual.locator("[name=paper]").selectOption(idA);
    await manual.locator("[name=path]").fill(manifest.reportPath);
    await manual.locator("[name=summary]").fill("手动登记的摘要");
    await manual.getByRole("button", {name: "保存"}).click();
    await page.getByText("手动登记 · 未校验文件", {exact: false}).waitFor();
    await bundleForm.locator("[name=folder]").setInputFiles(process.env.FG_READING_SAMPLE);
    await btn(page, "核验并登记报告").click();
    await page.getByText("网页内容已校验", {exact: false}).waitFor();
    assert.equal((await knowledge(page)).reports.length, 1);
    assert.equal((await knowledge(page)).reports[0].verification.figureCount, 3);
    assert.equal((await knowledge(page)).reports[0].path, manifest.reportPath);
    assert.equal((await knowledge(page)).reports[0].summary, "手动登记的摘要");
    await action(page, "copy-path").click();
    await until(() => page.evaluate(() => window.lastCopied?.endsWith("\\report.md")), "copy exact report path");
    await bundleForm.locator("[name=folder]").setInputFiles(process.env.FG_READING_TAMPERED);
    await btn(page, "核验并登记报告").click();
    await localError(page, "文件内容已变化");
    await bundleForm.locator("[name=folder]").setInputFiles(process.env.FG_READING_MISSING);
    await btn(page, "核验并登记报告").click();
    await localError(page, "文件缺失");
    assert.equal((await knowledge(page)).reports.length, 1);
    await page.reload();
    await research(page).click();
    await btn(page, "精读报告").click();
    await page.getByText("网页内容已校验", {exact: false}).waitFor();
    if (process.env.FG_BROWSER_TEST_OUTPUT) {
      await page.screenshot({path: path.join(process.env.FG_BROWSER_TEST_OUTPUT, channel + "-phase3-report.png")});
    }
    checks.push("real open-access PDF, Markdown and image folder verification, missing/tampered rejection and persisted exact Windows path");

    const peer = await open();
    await btn(peer, "科研问题").click();
    const stale = peer.locator(".r-k-row").filter({hasText: "控制试样厚度"});
    await action(stale, "task-open").click();
    await modal(peer).waitFor();
    await btn(page, "科研问题").click();
    const peerQuestion = page.locator(".r-k-row").filter({hasText: "控制试样厚度"});
    await action(peerQuestion, "task-open").click();
    await btn(page, "确认保存").click();
    await until(async () => (await work(page)).tasks.length === 3, "fresh tab commits linked task");
    await btn(peer, "确认保存").click();
    await peer.getByText("工作台数据已变化，请刷新后重试", {exact: false}).waitFor();
    assert.equal((await work(peer)).tasks.length, 3);
    assert.equal((await work(page)).plans.length, 2);
    assert.deepEqual(errors, []);
    assert.deepEqual(writes, []);
    checks.push("stale browser cannot overwrite same-source task or legacy timeline; knowledge and reports stay local");
    console.log(JSON.stringify({channel, version: browser.version(), checks}));
  } finally { await browser.close(); }
}
(async () => {
  for (const channel of process.argv.slice(2).length ? process.argv.slice(2) : ["chrome", "msedge"]) await run(channel);
})().catch(error => { console.error(error); process.exitCode = 1; });
