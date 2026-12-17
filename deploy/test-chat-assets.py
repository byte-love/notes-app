"""Smoke test the deployed assistant renderer without logging in or sending a chat."""
import hashlib
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

assets = Path(__file__).resolve().parents[1] / 'src/main/resources/static/js'
base = sys.argv[1].rstrip('/') if len(sys.argv) > 1 else 'http://127.0.0.1:8180/app'
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True)
    page.set_default_timeout(15000)
    assert page.goto(base + '/login').status == 200
    for script in ('vendor/chat/syntax.js', 'chat-markdown.js'):
        data = (assets / script).read_bytes()
        digest = hashlib.md5(data).hexdigest()
        url = base + '/ui/js/' + script[:-3] + '-' + digest + '.js'
        with page.expect_response(url) as response:
            page.add_script_tag(url=url)
        assert response.value.status == 200 and response.value.body() == data, url
        assert 'immutable' in response.value.headers.get('cache-control', ''), url
        print(script, 'OK')
    result = page.evaluate(r"""() => {
        const root = document.createElement('div');
        ChatMarkdown.render(root, '## 回答\n\n|项目|结果|\n|---|---|\n|检查|通过|\n\n~~~js\nconst total = 42;\n~~~');
        return ['h4', 'table tbody td', '.md-code code .hljs-keyword', '.md-code button']
            .map(selector => root.querySelector(selector)?.textContent);
    }""")
    assert result == ['回答', '检查', 'const', '复制代码'], result
    print('Heading, table, syntax highlighting and copy button OK')
    browser.close()
