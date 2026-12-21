"""Read-only guest smoke test through the test-site tunnel. Requires Playwright."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from urllib.parse import urljoin
import json
import struct

ROOT = "http://127.0.0.1:8180/app/"
RES = Path(__file__).resolve().parents[1] / "src/main/resources"


def verify(browser, engine):
    ctx = browser.new_context(viewport={"width":390, "height":844}, is_mobile=True, has_touch=True)
    page = ctx.new_page()
    for path in ("", "login", "guide"):
        assert page.goto(ROOT+path, wait_until="domcontentloaded").status == 200
        assert page.locator('link[rel="manifest"]').evaluate("e => e.href") == ROOT+"notes.webmanifest"
        assert page.locator('link[rel="apple-touch-icon"]').evaluate("e => e.href") == ROOT+"img/pwa/notebook-180.png"
        assert page.locator('meta[name="apple-mobile-web-app-capable"]').get_attribute('content') == 'yes'
        assert not page.locator(".ops-tab").count()
    res = ctx.request.get(ROOT+"notes.webmanifest")
    assert res.status == 200 and res.headers["content-type"].startswith("application/manifest+json")
    assert "no-cache" in res.headers["cache-control"]
    data = res.json()
    assert data == json.loads((RES/"notes.webmanifest").read_bytes())
    assert data["display"] == "standalone"
    assert urljoin(res.url,data["scope"]) == urljoin(res.url,data["id"]) == ROOT
    start = urljoin(res.url,data["start_url"])
    assert start == ROOT+"library/all"
    assert {i["sizes"] for i in data["icons"] if "purpose" not in i} == {"192x192","512x512"}
    for icon in data["icons"] + [dict(src="img/pwa/notebook-180.png",sizes="180x180")]:
        file = icon["src"]
        assert urljoin(res.url,file).startswith(ROOT+"img/pwa/")
        png = ctx.request.get(urljoin(res.url,file))
        assert png.status == 200 and png.headers["content-type"].startswith("image/png")
        assert png.body() == (RES/"static"/file).read_bytes()
        assert struct.unpack(">II",png.body()[16:24]) == tuple(map(int,icon["sizes"].split("x")))
    assert page.evaluate("window.isSecureContext")
    assert page.evaluate("async () => (await navigator.serviceWorker.getRegistrations()).length") == 0
    if engine == "chromium":
        cdp = ctx.new_cdp_session(page)
        manifest = cdp.send("Page.getAppManifest")
        assert not manifest["errors"], manifest["errors"]
        errors = cdp.send("Page.getInstallabilityErrors")["installabilityErrors"]
        print("Chromium install checks", [e["errorId"] for e in errors])
        assert not errors
    assert page.goto(start, wait_until="domcontentloaded").status == 200
    assert page.url.split("?")[0] == ROOT+"login"
    print(engine, "manifest, icons, guest login, no service worker OK")
    ctx.close()


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("requires assertions")
    with sync_playwright() as pw:
        for name in ("chromium","webkit"):
            b = getattr(pw,name).launch()
            try:
                verify(b,name)
            finally:
                b.close()
