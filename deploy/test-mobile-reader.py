"""Offline regression for the phone drawer and the movable assistant. No accounts required."""
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


STATIC = Path(__file__).resolve().parents[1] / 'src/main/resources/static'
HTML = """<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<div class="reader-tools"><details><summary class="tool-toggle">目录</summary>
<aside class="tree-pane"><nav class="desk-outline"><a href="#part">测试章节</a></nav>
<ul class="tree" data-load-directory></ul></aside>
</details></div>
<div class="lib-meta"><button style="position:absolute;right:28px;top:655px;width:40px;height:40px">删除</button></div>
<button class="ai-fab"></button><div style="height:1200px"></div><div id="part">测试</div>"""


def check(engine):
    browser = engine.launch()
    page = browser.new_page(viewport={"width": 360, "height": 726}, has_touch=True, is_mobile=True)
    page.route('https://mobile.test/**', lambda route: route.fulfill(content_type='text/html', body=HTML))
    page.route('**/?part=directory', lambda route: route.fulfill(content_type='text/html', body=(
        '<ul class="tree"><li style="height:980px"></li><li><a class="on">当前笔记</a></li></ul>')))
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto('https://mobile.test/')
    page.add_style_tag(path=STATIC / 'css/app.css')
    for script in ('layout.js', 'detail.js', 'float.js'):
        page.add_script_tag(path=STATIC / 'js' / script)
    page.evaluate("Float.attach(document.querySelector('.ai-fab'), 'assistant')")
    page.wait_for_function("""() => {
        const b = document.querySelector('.lib-meta button').getBoundingClientRect();
        const f = document.querySelector('.ai-fab').getBoundingClientRect();
        return b.width && f.bottom <= b.top && f.right === innerWidth - 14
    }""", timeout=3000)
    page.locator('summary').tap()
    pane = page.locator('.tree-pane')
    expect(pane).to_be_visible()
    expect(pane.locator('.tree .on')).to_have_count(1)
    assert pane.evaluate('n => n.scrollTop') == 0
    rect = pane.bounding_box()
    width, height = page.evaluate('[innerWidth, innerHeight]')
    assert rect['x'] == 0 and rect['width'] == width and abs(rect['y'] + rect['height'] - height) < 1, rect
    page.touchscreen.tap(180, 125)
    expect(pane).to_be_hidden()
    page.locator('summary').tap()
    page.locator('.desk-outline a').tap()
    expect(pane).to_be_hidden()
    page.wait_for_url('**/#part')
    page.wait_for_function("document.querySelector('.ai-fab').getBoundingClientRect().top === innerHeight - 80")
    assert page.evaluate("localStorage.getItem('float-pos:assistant:mobile')") is None
    page.set_viewport_size({'width': 899, 'height': 787})
    page.locator('summary').click()
    expect(pane).to_have_css('position', 'absolute')
    page.wait_for_function("!document.querySelector('.ai-fab').style.top")
    assert not errors, errors
    browser.close()
    print(engine.name, 'OK')


if __name__ == '__main__':
    with sync_playwright() as playwright:
        for browser_type in (playwright.chromium, playwright.webkit):
            check(browser_type)
