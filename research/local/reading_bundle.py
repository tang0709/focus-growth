"""Create and verify private full-reading bundles. No browser session or sync credential is used."""

import argparse
from datetime import datetime, timezone
import hashlib
from io import BytesIO
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from PIL import Image
from pypdf import PdfReader
from pypdf.errors import PdfReadError


MAX_PDF = 64 * 1024 * 1024
MAX_FIGURE = 8 * 1024 * 1024
MAX_REPORT = 1024 * 1024
SECTIONS = ("研究问题与创新", "方法与假设", "图表与证据", "统计与局限", "可迁移思路", "反例与待解决问题")
FIGURE_PATH = re.compile(r"figures/[a-z0-9][a-z0-9-]{0,39}\.png\Z")


def check(condition, message):
    if not condition:
        raise ValueError(message)


def timestamp():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def read_json(path):
    check(Path(path).stat().st_size <= 256 * 1024, "Metadata JSON exceeds 256 KiB")
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def dump_json(path, content):
    path.write_text(json.dumps(content, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def approved_url(value):
    check(isinstance(value, str) and len(value) <= 2048 and not re.search(r"\s", value), "Invalid source URL")
    url = urlsplit(value)
    check(url.scheme == "https" and url.hostname and not url.username and not url.password,
          "Use an HTTPS publication, license or PDF URL without credentials")
    return value


class SecureRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        approved_url(newurl)
        return super().redirect_request(request, fp, code, msg, headers, newurl)


def fetch_pdf(url, output):
    request = Request(approved_url(url), headers={"Accept": "application/pdf", "User-Agent": "FocusGrowthReading/1"})
    with build_opener(SecureRedirect()).open(request, timeout=35) as response:
        resolved = approved_url(response.geturl())
        check(response.headers.get_content_type() in {"application/pdf", "application/octet-stream"},
              "The source returned a non-PDF response")
        declared = response.headers.get("Content-Length")
        check(not declared or (declared.isdigit() and 0 < int(declared) <= MAX_PDF), "PDF exceeds the size limit")
        first = response.read(1024)
        check(first.startswith(b"%PDF-"), "The source did not return PDF bytes")
        size = len(first)
        with output.open("xb") as stream:
            stream.write(first)
            while block := response.read(256 * 1024):
                size += len(block)
                check(size <= MAX_PDF, "PDF exceeds the size limit")
                stream.write(block)
    return resolved


def open_pdf(path, paper_id=None, title=None):
    check(path.is_file() and 1024 <= path.stat().st_size <= MAX_PDF, "PDF is missing, too small or too large")
    with path.open("rb") as stream:
        check(stream.read(5) == b"%PDF-", "Invalid PDF signature")
    reader = PdfReader(path)
    check(not reader.is_encrypted and len(reader.pages) > 0, "Use a readable PDF within your access rights")
    if paper_id:
        front = "\n".join(page.extract_text() or "" for page in reader.pages[:3])
        words = lambda value: re.sub(r"\s+", "", value).lower()
        doi = paper_id[4:] if paper_id.startswith("doi:") else ""
        check((doi and doi in words(front)) or words(title) in words(front),
              "Article identity could not be verified in the first three pages")
    return reader


def metadata(path):
    value = read_json(path)
    fields = {"paperId", "title", "citation", "sourceUrl", "access", "rights", "licenseUrl", "summary", "figures"}
    check(isinstance(value, dict) and set(value) == fields, "Unexpected metadata fields")
    check(isinstance(value["paperId"], str) and re.fullmatch(r"(?:doi:|url:)[^\x00-\x1f]{1,2043}", value["paperId"]),
          "Invalid paper ID")
    for field, limit in {"title": 1000, "citation": 2000, "rights": 1000, "summary": 4000}.items():
        check(isinstance(value[field], str) and 0 < len(value[field].strip()) <= limit,
              f"Missing or oversized {field}")
    check(value["access"] in {"open-access", "authorized-local"}, "Invalid acquisition mode")
    approved_url(value["sourceUrl"])
    if value["licenseUrl"] is not None:
        approved_url(value["licenseUrl"])
    check(value["access"] != "open-access" or value["licenseUrl"], "Record the open-access license")
    check(isinstance(value["figures"], list) and len(value["figures"]) <= 12, "Select at most 12 key images")
    names = set()
    for figure in value["figures"]:
        check(isinstance(figure, dict) and set(figure) == {"name", "label", "page", "box", "rights"},
              "Unexpected figure fields")
        name = figure["name"]
        check(isinstance(name, str) and FIGURE_PATH.fullmatch(f"figures/{name}.png") and name not in names,
              "Invalid or duplicate figure filename")
        names.add(name)
        check(isinstance(figure["label"], str) and 0 < len(figure["label"].strip()) <= 300 and
              isinstance(figure["rights"], str) and 0 < len(figure["rights"].strip()) <= 1000,
              "Figure source label and rights evidence are required")
        box = figure["box"]
        check(isinstance(box, list) and len(box) == 4 and all(type(x) in (float, int) and 0 <= x <= 1 for x in box)
              and box[0] < box[2] and box[1] < box[3], "Invalid normalized figure crop")
        check(type(figure["page"]) is int and figure["page"] > 0, "PDF pages are numbered starting at one")
    return value


def render_figure(pdf, image, figure, renderer):
    page = str(figure["page"])
    result = subprocess.run([renderer, "-f", page, "-l", page, "-singlefile",
                             "-r", "160", "-scale-to", "2000", "-png", str(pdf)],
                            check=True, capture_output=True, timeout=30)
    with Image.open(BytesIO(result.stdout)) as bitmap:
        width, height = bitmap.size
        x0, y0, x1, y1 = figure["box"]
        crop = (round(x0 * width), round(y0 * height), round(x1 * width), round(y1 * height))
        check(crop[2] - crop[0] >= 16 and crop[3] - crop[1] >= 16, "Figure crop would be too small")
        bitmap.crop(crop).save(image)


def file_info(folder, relative):
    file = folder / relative
    check(file.resolve(strict=True) == file and file.is_file(), f"Invalid or missing local asset: {relative}")
    limit = MAX_PDF if relative == "paper.pdf" else MAX_REPORT if relative == "report.md" else MAX_FIGURE
    check(0 < file.stat().st_size <= limit, f"Invalid local asset size: {relative}")
    with file.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
        stream.seek(0)
        expected = b"%PDF-" if relative == "paper.pdf" else b"\x89PNG\r\n\x1a\n" if FIGURE_PATH.fullmatch(relative) else b""
        check(stream.read(len(expected)) == expected, f"Invalid local asset format: {relative}")
    return {"path": relative, "bytes": file.stat().st_size, "sha256": digest}


def verify(folder, refresh=False):
    folder = folder.resolve(strict=True)
    registration = folder / "registration.json"
    check(registration.resolve(strict=True) == registration, "Registration manifest must be inside the bundle")
    manifest = read_json(registration)
    check(isinstance(manifest, dict) and set(manifest) == {"schemaVersion", "paperId", "summary", "reportPath",
          "verifiedAt", "files"} and type(manifest["schemaVersion"]) is int and manifest["schemaVersion"] == 1 and
          isinstance(manifest["paperId"], str) and re.fullmatch(r"(?:doi:|url:)[^\x00-\x1f]{1,2043}", manifest["paperId"]) and
          isinstance(manifest["summary"], str) and 0 < len(manifest["summary"].strip()) <= 4000 and
          isinstance(manifest["verifiedAt"], str) and re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z", manifest["verifiedAt"]),
          "Invalid registration manifest")
    files = manifest["files"]
    check(isinstance(files, list) and 2 <= len(files) <= 14, "Invalid asset list")
    names = set()
    for entry in files:
        check(isinstance(entry, dict) and set(entry) == {"path", "bytes", "sha256"} and
              type(entry["bytes"]) is int and isinstance(entry["sha256"], str) and
              re.fullmatch(r"[0-9a-f]{64}", entry["sha256"]), "Invalid asset entry")
        relative = entry["path"]
        check(isinstance(relative, str) and (relative in {"paper.pdf", "report.md"} or FIGURE_PATH.fullmatch(relative))
              and relative not in names, "Invalid or duplicate asset path")
        check(file_info(folder, relative) == entry, f"Asset changed since registration: {relative}")
        names.add(relative)
    check({"paper.pdf", "report.md"} <= names, "Bundle is missing the PDF or Markdown report")
    check((folder / "report.md").read_text(encoding="utf-8").strip(), "Empty Markdown report")
    expected = str(folder / "report.md")
    check(refresh or manifest["reportPath"] == expected, "Report moved. Run verify --refresh to reissue its local path")
    if refresh:
        manifest["reportPath"] = expected
        manifest["verifiedAt"] = timestamp()
        temporary = folder / ".registration.tmp"
        with temporary.open("x", encoding="utf-8") as stream:
            stream.write(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
        temporary.replace(registration)
    return manifest


def build(args):
    meta = metadata(args.metadata)
    check(args.pdf_url is None or meta["access"] == "open-access", "Institutional PDFs must be obtained in your authorized browser")
    check(args.analysis.stat().st_size <= MAX_REPORT, "Analysis Markdown is too large")
    analysis = args.analysis.read_text(encoding="utf-8-sig").strip()
    for section in SECTIONS:
        match = re.search(r"(?m)^## " + section + r"[ \t]*\n([\s\S]*?)(?=^## |\Z)", analysis)
        check(match and match[1].strip(), f"Fill the full-reading section: {section}")
    out = args.output.resolve()
    check(out.parent.is_dir() and not out.exists(), "Choose a new output folder under an existing directory")
    renderer = shutil.which(args.renderer) if meta["figures"] else None
    check(not meta["figures"] or renderer, "Poppler pdftoppm is required to extract original figure crops")
    with TemporaryDirectory(dir=args.scratch, prefix="reading-") as temp:
        bundle = Path(temp).resolve()
        pdf = bundle / "paper.pdf"
        if args.pdf_url:
            acquisition = fetch_pdf(args.pdf_url, pdf)
        else:
            check(args.local_pdf.is_file() and args.local_pdf.stat().st_size <= MAX_PDF, "Local PDF is missing or too large")
            shutil.copyfile(args.local_pdf, pdf)
            acquisition = "用户选择的已获授权 PDF"
        reader = open_pdf(pdf, meta["paperId"], meta["title"])
        assets = ["paper.pdf", "report.md"]
        report = [f"# {meta['title']}\n", meta["citation"], f"- 原文来源：<{meta['sourceUrl']}>",
                  f"- 获取方式：{meta['access']} · {acquisition}", f"- 权利依据：{meta['rights']}",
                  f"- 原文 PDF：[paper.pdf](paper.pdf) · {len(reader.pages)} 页",
                  "\n## 摘要\n", meta["summary"], "\n" + analysis]
        if meta["licenseUrl"]:
            report.insert(5, f"- 许可条款：<{meta['licenseUrl']}>")
        if meta["figures"]:
            (bundle / "figures").mkdir()
            report.append("\n## 原文关键图片\n")
        for figure in meta["figures"]:
            check(figure["page"] <= len(reader.pages), "Figure page is outside the PDF")
            relative = f"figures/{figure['name']}.png"
            render_figure(pdf, bundle / relative, figure, renderer)
            assets.append(relative)
            report.extend([f"![{figure['label']}]({relative})",
                           f"出处：{figure['label']}，PDF 第 {figure['page']} 页。本图从原文裁剪。{figure['rights']}\n"])
        (bundle / "report.md").write_text("\n".join(report) + "\n", encoding="utf-8")
        manifest = {"schemaVersion": 1, "paperId": meta["paperId"], "summary": meta["summary"],
                    "reportPath": str(out / "report.md"), "verifiedAt": timestamp(),
                    "files": [file_info(bundle, path) for path in assets]}
        dump_json(bundle / "registration.json", manifest)
        check(not out.exists(), "Output folder appeared while preparing the report")
        bundle.rename(out)
    return verify(out)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    create = commands.add_parser("build")
    source = create.add_mutually_exclusive_group(required=True)
    source.add_argument("--pdf-url")
    source.add_argument("--local-pdf", type=Path)
    for field in ("metadata", "analysis", "output", "scratch"):
        create.add_argument("--" + field, required=True, type=Path)
    create.add_argument("--renderer", default="pdftoppm")
    verify_command = commands.add_parser("verify")
    verify_command.add_argument("folder", type=Path)
    verify_command.add_argument("--refresh", action="store_true")
    extract = commands.add_parser("extract")
    extract.add_argument("pdf", type=Path)
    extract.add_argument("--text-out", type=Path, required=True)
    args = parser.parse_args()
    try:
        if args.action == "extract":
            reader = open_pdf(args.pdf)
            with args.text_out.open("x", encoding="utf-8") as stream:
                for n, page in enumerate(reader.pages, 1):
                    stream.write(f"\n--- PDF page {n} ---\n{page.extract_text() or ''}\n")
            print(f"Extracted {len(reader.pages)} PDF pages locally")
        else:
            manifest = build(args) if args.action == "build" else verify(args.folder, args.refresh)
            print(json.dumps({"reportPath": manifest["reportPath"], "verifiedAt": manifest["verifiedAt"],
                              "assets": len(manifest["files"])}, ensure_ascii=False))
    except (OSError, ValueError, PdfReadError, subprocess.SubprocessError) as error:
        print(error, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
