# Windows 本地精读与报告登记

## 取得可用的 PDF

对开放获取论文，核对出版商或合法开放仓储的文章、PDF 链接、许可和图片的个别权利标注。使用明示允许自动取得的 HTTPS PDF 直链。需要机构登录时，用已经授权的浏览器正常下载，再以 `--local-pdf` 选择文件。工具不读取登录会话。若收到网页、验证问答或非 PDF，切换到合法源或保留为待取全文。

安装 Python 3.11+、`pypdf` 和 `Pillow`。要提取原图区域，还需能从命令行运行 Poppler 的 `pdftoppm`。可在本地提取逐页文本到工作目录，用于精读。

```powershell
python research/local/reading_bundle.py extract C:\Research\input.pdf --text-out C:\Research\work\pages.txt
```

## 准备精读内容

正文用 UTF-8 Markdown，包含六个二级标题，每节注明页码或图表依据。

- 研究问题与创新
- 方法与假设
- 图表与证据
- 统计与局限
- 可迁移思路
- 反例与待解决问题

元数据是一个 JSON 对象。图像框 `box` 为相对于整页左上角的四个比例，按左、上、右、下排列。经确认不能保存的图可在 Markdown 保留原文链接，`figures` 可为空。

```json
{
  "paperId": "doi:10.1234/example",
  "title": "实际论文原标题",
  "citation": "作者、年份、期刊、DOI",
  "sourceUrl": "https://example.org/article",
  "access": "authorized-local",
  "rights": "记录从授权浏览器取得文件的依据",
  "licenseUrl": null,
  "summary": "简述结果、证据与适用范围",
  "figures": [
    {"name": "fig-1", "label": "原文图 1", "page": 3, "box": [0.1, 0.15, 0.9, 0.55], "rights": "注明作者及允许裁剪和本机保存的依据"}
  ]
}
```

开放下载将 `access` 设为 `open-access` 并提供许可链接。合法性由使用者按来源核对。工具验证 PDF 签名、页数及前三页 DOI 或原题，拒绝无法确认身份的文件。扫描 PDF 若没有可提取的文献标识，需要先用获准的 OCR 工具生成可搜索副本。

```powershell
python research/local/reading_bundle.py build --local-pdf C:\Research\input.pdf --metadata C:\Research\work\meta.json --analysis C:\Research\work\analysis.md --scratch C:\Research\work --output C:\Research\sample
python research/local/reading_bundle.py verify C:\Research\sample
```

开放下载以 `--pdf-url` 替换 `--local-pdf`。目标须为新目录，`--scratch` 与输出需在同一卷。成功后生成 `paper.pdf`、`report.md`、裁剪自原文的 `figures/` 和含绝对路径及 SHA-256 的 `registration.json`。移动未修改的文件夹后可用 `verify C:\...\sample --refresh` 重出路径证明。

## 在科研文献页登记

先将对应论文登记到文献库。在「精读报告」中选择整个输出目录，再点击「核验并登记报告」。网页只在本地读取所选文件，以清单核对字节数、类型和 SHA-256，保存路径、摘要与最近核验信息。Windows 工具检查绝对路径，浏览器的文件选择权限只提供目录内相对路径和内容。旧手工路径照常保留为未校验。缺件或内容变动会阻止本次登记，现有记录保留。文件、清单和摘要不进入 GitHub 科研同步。
