"""Check guest note and guide cards with Playwright Chromium and WebKit.

Usage: python3 deploy/test-mobile-cards.py http://localhost:8180/app
"""
import argparse

from playwright.sync_api import expect, sync_playwright


def check_card(card):
    arrow = card.locator(".practice-arrow")
    expect(arrow).to_have_count(1)
    expect(arrow).to_have_text("")
    layout = arrow.evaluate("""arrow => {
        const box = arrow.getBoundingClientRect();
        const card = arrow.closest('a').getBoundingClientRect();
        const heading = arrow.previousElementSibling.querySelector('strong');
        const range = document.createRange();
        range.selectNodeContents(heading);
        return {
            chevron: parseFloat(getComputedStyle(arrow, '::after').borderRightWidth) > 0,
            inset: card.right - box.right,
            round: Math.abs(box.width - box.height) < 1,
            clear: [...range.getClientRects()].every(text =>
                text.right <= box.left + 1 || text.bottom <= box.top || text.top >= box.bottom)
        };
    }""")
    assert layout["chevron"] and layout["round"] and layout["clear"] and layout["inset"] >= 6, layout


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base")
    args = parser.parse_args()
    with sync_playwright() as pw:
        for engine in (pw.chromium, pw.webkit):
            browser = engine.launch()
            for width, height in ((320, 700), (360, 800), (390, 844), (430, 900),
                                  (650, 850), (768, 900), (844, 390)):
                page = browser.new_page(viewport={"width": width, "height": height},
                                        is_mobile=True, has_touch=True, device_scale_factor=2)
                for route, count in (("notes", 2), ("guide", 3)):
                    page.goto(f"{args.base.rstrip('/')}/{route}")
                    cards = page.locator(".practice-card")
                    expect(cards).to_have_count(count)
                    for card in cards.all():
                        check_card(card)
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
                page.close()
            browser.close()
            print(f"{engine.name}: all viewport checks passed")


if __name__ == "__main__":
    main()
