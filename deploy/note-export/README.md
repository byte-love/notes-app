# 单篇笔记导出

入口为本人笔记的「更多操作 → 导出笔记」。项目页使用项目操作区，结构化试卷从「原文与操作」进入。只读取已保存版本。弹窗中勾选作者、我的注解、补充卡片或隐藏文字才会附加对应内容。试卷题图按题号附在末尾，扫描原卷和评论区不在导出范围。

Markdown 由 Java 直接输出。正文以 CommonMark 的图片节点为准，代码示例中的图片语法保持原样。无图时下载 UTF-8 文本，有图时下载 ZIP，正文和 images 目录要一起解压。图片仅来自获准的站内资源。外链、无权限或缺图时提示检查或关闭图片，不由服务器请求外网。一次最多 150 张不同图片、原图合计 32 MiB。资源限制下同时只生成一份文件。

PDF 通过 NOTES_PDF_RENDERER 指向独立的 render 可执行文件。服务从标准输入接收内部生成的 ZIP，包含已转义的正文 HTML 和校验过的图片。输出写入临时文件，响应后端读取完立即清理。PDF 不保留动画，常用美元符号包围的行内公式转换为矢量图，转换不支持的语法保留原文。不要把用户文档用作开发样例。

## 测试环境

使用 Ubuntu 24.04、Python 3.12，应用以 root 运行时由 render 切换到 nobody 并清空额外组。字体和运行库放在应用独立目录中。只在对应部署获得授权时准备目标目录，禁止复用或修改另一环境的目录。将 render、render.py、print.css、fonts.conf 放到工作目录，render 需要可执行。用 apt-get download 下载 fonts-wqy-microhei、libpango-1.0-0、libpangoft2-1.0-0、libharfbuzz-subset0、libthai0、libdatrie1、libfribidi0、libharfbuzz0b、libgraphite2-3、libthai-data，用 dpkg-deb -x 各自解压至工作目录的 lib 子目录。创建 fontcache 目录，仅此目录授予排版用户写权限。Python 依赖使用独立 packages 目录。

```sh
python3 -m pip install --only-binary=:all: --target packages -r requirements.txt
```

部署脚本与应用配置分离。未配置排版器时 Markdown 仍可用，PDF 请求会给出提示。排版进程一次限制为 35 秒 CPU 时间、48 秒运行时间、600 MiB 地址空间、40 MiB 文件。遇到超大图片优先选择含原图的 Markdown 压缩包。

## 验证

从仓库根目录构建应用后运行 `bash deploy/note-export/test.sh`，得到 target/export-input.zip 与 target/export-test.zip。在已配置的排版目录中以 `./render < export-input.zip > example.pdf` 验证合成内容，检查中文提取、目录链接、图文、代码、表格和末页。浏览器另测带图和不带图、默认隐私选项、错误提示、取消后重试。
