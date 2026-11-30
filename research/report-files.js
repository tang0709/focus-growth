(function (root) {
 "use strict";
 const limit = {"paper.pdf": 64 * 1024 * 1024, "report.md": 1024 * 1024};
 const imagePath = /^figures\/[a-z0-9][a-z0-9-]{0,39}\.png$/;
 const hash = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
 const stamp = value => typeof value === "string" && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString() === value;
 const exact = (object, keys) => object && typeof object === "object" && !Array.isArray(object) &&
  Object.keys(object).length === keys.length && Object.keys(object).every(key => keys.includes(key));
 function check(condition, message) { if (!condition) throw Error(message); }
 function reportPath(value) {
  return typeof value === "string" && value.length <= 1000 && /^[a-z]:[\\/]/i.test(value) &&
   !/[<>:"|?*\u0000-\u001f]/.test(value.slice(2)) &&
   value.slice(3).split(/[\\/]/).every(part => part && !/[. ]$/.test(part)) &&
   /[\\/]report\.md$/i.test(value);
 }
 function evidence(value) {
  return exact(value, ["nativeCheckedAt", "browserCheckedAt", "reportSha256", "pdfSha256", "figureCount"]) &&
   stamp(value.nativeCheckedAt) && stamp(value.browserCheckedAt) && hash(value.reportSha256) &&
   hash(value.pdfSha256) && Number.isInteger(value.figureCount) && value.figureCount >= 0 && value.figureCount <= 12;
 }
 async function verify(files, checkedAt = new Date().toISOString()) {
  check(root.crypto?.subtle, "本地校验需要安全的 Chromium 环境");
  check(files.length >= 3 && files.length <= 64, "请选择含 registration.json 的完整精读报告文件夹");
  const entries = new Map();
  let folder;
  for (const file of files) {
   const parts = (file.webkitRelativePath || "").split("/");
   const parent = parts.shift();
   check(parent && parts.length && parts.every(part => part && part !== "." && part !== ".."),
    "请选择报告文件夹");
   if (folder === undefined) folder = parent;
   check(parent === folder && !entries.has(parts.join("/")), "文件路径重复或属于不同文件夹");
   entries.set(parts.join("/"), file);
  }
  const receipt = entries.get("registration.json");
  check(receipt && receipt.size <= 256 * 1024, "找不到有效的本地核验清单 registration.json");
  const manifest = JSON.parse((await receipt.text()).replace(/^\uFEFF/, ""));
  check(exact(manifest, ["schemaVersion", "paperId", "summary", "reportPath", "verifiedAt", "files"]) &&
   manifest.schemaVersion === 1 && stamp(manifest.verifiedAt) && reportPath(manifest.reportPath) &&
   typeof manifest.paperId === "string" && typeof manifest.summary === "string" &&
   Array.isArray(manifest.files) && manifest.files.length >= 2 && manifest.files.length <= 14,
   "核验清单不符合精读报告格式");
  const pathParts = manifest.reportPath.split(/[\\/]/);
  check(pathParts.at(-2)?.toLowerCase() === folder.toLowerCase(), "文件夹名称与登记路径不一致，请先在 Windows 重新核验");
  const verified = new Map();
  for (const item of manifest.files) {
   check(exact(item, ["path", "bytes", "sha256"]) && typeof item.path === "string" &&
    (Object.hasOwn(limit, item.path) || imagePath.test(item.path)) &&
    !verified.has(item.path) && hash(item.sha256) && Number.isInteger(item.bytes) &&
    item.bytes > 0 && item.bytes <= (limit[item.path] || 8 * 1024 * 1024), "清单含重复或无效文件条目");
   const file = entries.get(item.path);
   check(file && file.size === item.bytes, "文件缺失或大小已变化：" + item.path);
   const bytes = await file.arrayBuffer();
   const start = new Uint8Array(bytes, 0, Math.min(8, bytes.byteLength));
   const valid = item.path === "paper.pdf" ? [37, 80, 68, 70, 45].every((byte, i) => start[i] === byte) :
    item.path === "report.md" ? true : [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => start[i] === byte);
   check(valid, "文件类型不匹配：" + item.path);
   const actual = Array.from(new Uint8Array(await root.crypto.subtle.digest("SHA-256", bytes)),
    byte => byte.toString(16).padStart(2, "0")).join("");
   check(actual === item.sha256, "文件内容已变化：" + item.path);
   verified.set(item.path, actual);
  }
  check(verified.has("paper.pdf") && verified.has("report.md"), "报告须包括 PDF 和 Markdown");
  return {paperId: manifest.paperId, path: manifest.reportPath, summary: manifest.summary,
   verification: {nativeCheckedAt: manifest.verifiedAt, browserCheckedAt: checkedAt,
    reportSha256: verified.get("report.md"), pdfSha256: verified.get("paper.pdf"), figureCount: verified.size - 2}};
 }
 const api = {reportPath, evidence, verify};
 if (typeof module === "object" && module.exports) module.exports = api;
 else root.FGResearchReportFiles = api;
})(globalThis);
