"""Render only the supplied archive. All image URLs resolve inside this invocation."""
import io
import json
import re
import sys
import zipfile
from html import escape

from lxml import html, etree
from PIL import Image
from pygments import highlight
from pygments.formatters import HtmlFormatter
from pygments.lexers import get_lexer_by_name
from pygments.util import ClassNotFound
from weasyprint import HTML, CSS


def code_blocks(root):
    formatter = HtmlFormatter(nowrap=True, noclasses=True)
    for code in root.xpath('.//pre/code[@class]'):
        lang = code.get("class").removeprefix("language-")
        if not re.fullmatch(r"[a-zA-Z0-9+#.-]{1,25}", lang):
            continue
        try:
            lexer = get_lexer_by_name(lang, stripnl=False)
        except ClassNotFound:
            continue
        text = code.text_content()
        if len(text) <= 30000:
            code.getparent().replace(code, html.fragment_fromstring(
                "<code>" + highlight(text, lexer, formatter) + "</code>"))


def formulas(root, assets):
    # Keep unmatched TeX as readable source. Never process literal code or links.
    pattern = re.compile(r'(\${1,2})(?!\s)([^$\n]{1,600}?)(?<!\s)\1')
    for node in root.xpath('.//text()[contains(., "$") and not(ancestor::code or ancestor::pre or ancestor::a)]'):
        part = str(node)
        current = node.getparent()
        tail = node.is_tail
        pos = 0
        for match in pattern.finditer(part):
            if len(assets) >= 300:
                break
            try:
                import ziamath
                svg = ziamath.Math.fromlatex(match[2], size=17).svg().encode()
            except Exception:
                continue
            name = f'formula-{len(assets)}.svg'
            assets[name] = svg
            img = etree.Element('img', src=name, **{'class':'equation'})
            if tail:
                current.tail = part[pos:match.start()]
                current.addnext(img)
            else:
                current.text = part[pos:match.start()]
                current.insert(0, img)
            current, tail, pos = img, True, match.end()
            img.tail = part[pos:]


def render(archive):
    doc = json.loads(archive.read("document.json"))
    root = html.fragment_fromstring(doc['body'], create_parent='main')
    for link in root.xpath('.//a[@href]'):
        if not re.match(r'^(https?://|mailto:|#)', link.get('href'), re.I):
            link.attrib.pop('href')
    assets = {}
    for img in root.xpath('.//img'):
        path = img.get('src', '')
        if not re.fullmatch(r'images/[0-9]{3}\.(png|jpe?g|gif|webp|svg)', path):
            raise ValueError("Unexpected image")
        if path in assets:
            continue
        data = archive.read(path)
        if path.endswith('.svg'):
            # Only the application's bundled project diagram is allowed by the Java resolver.
            assets[path] = data
            continue
        with Image.open(io.BytesIO(data), formats=['PNG','JPEG','GIF','WEBP']) as pic:
            if pic.width * pic.height > 18000000:
                raise ValueError("Image too large")
            pic.load()
            if pic.format == 'JPEG' and max(pic.size) <= 2200:
                assets[path] = data
            else:
                pic.thumbnail((2000, 2200))
                out = io.BytesIO()
                if pic.mode in ('RGBA', 'LA', 'P'):
                    rgba = pic.convert('RGBA')
                    white = Image.new('RGB', pic.size, 'white')
                    white.paste(rgba, mask=rgba.getchannel('A'))
                    pic = white
                pic.convert('RGB').save(out, 'JPEG', quality=91, subsampling=0)
                assets[path] = out.getvalue()

    code_blocks(root)
    formulas(root, assets)
    headings = root.xpath('.//h1|.//h2|.//h3')
    toc = []
    for i, h in enumerate(headings):
        h.set('id', f'part-{i}')
        toc.append(f'<a href="#part-{i}">{escape(h.text_content())}</a>')
    index = '<nav><b>目录</b>' + ''.join(toc) + '</nav>' if len(toc) >= 3 else ''
    title = escape(doc['title'])
    source = f'''<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>{title}</title></head>
    <body><header><h1>{title}</h1><div>{escape(doc["byline"])}</div></header>
    {index}{html.tostring(root, encoding="unicode")}</body></html>'''
    base = 'https://note.invalid/'
    used = set()
    def fetch(url, *args, **kw):
        name = url.removeprefix(base)
        if not url.startswith(base) or name not in assets:
            raise ValueError("No external resource access")
        used.add(name)
        return {'string':assets[name], 'mime_type':'image/svg+xml' if name.endswith('.svg') else 'image/jpeg'}

    document = HTML(string=source, base_url=base, url_fetcher=fetch).render(
        stylesheets=[CSS(filename='print.css')])
    if used != set(assets):
        raise ValueError("Incomplete images")
    document.write_pdf(sys.stdout.buffer)


if __name__ == '__main__':
    with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as bundle:
        render(bundle)
