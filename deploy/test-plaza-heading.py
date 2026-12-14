"""Check the rendered gap between the plaza heading and its search form."""
import argparse

from playwright.sync_api import sync_playwright


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base", help="App base URL, such as http://127.0.0.1:8180/app")
    args = parser.parse_args()
    base = args.base.rstrip("/")
    failures = []
    with sync_playwright() as playwright:
        for engine in (playwright.chromium, playwright.webkit):
            browser = engine.launch()
            for width in (320, 390, 720, 1280):
                page = browser.new_page(viewport={"width": width, "height": 850})
                for query in ("", "?area=technology", "?copied=1"):
                    url = base + "/explore" + query
                    response = page.goto(url)
                    assert response and response.ok, url
                    heading = page.locator(".plaza-catalog > .section-title").bounding_box()
                    search = page.get_by_role("searchbox", name="搜索资料").bounding_box()
                    assert heading and search, f"Missing plaza heading or search on {url}"
                    gap = search["y"] - heading["y"] - heading["height"]
                    print(f"{engine.name} {width}px {query or '/explore'}: {gap:.1f}px")
                    max_gap = 96 if query == "?copied=1" else 32
                    if not 16 <= gap <= max_gap:
                        failures.append(f"{engine.name} {width}px {query or '/explore'}: {gap:.1f}px")
                    if query == "?copied=1":
                        notice = page.locator(".plaza-catalog > .notice").bounding_box()
                        assert notice and notice["y"] - heading["y"] - heading["height"] >= 16
                        assert search["y"] - notice["y"] - notice["height"] >= 12
                page.close()
            browser.close()
    if failures:
        raise SystemExit("Invalid plaza heading-to-search spacing:\n" + "\n".join(failures))


if __name__ == "__main__":
    main()
