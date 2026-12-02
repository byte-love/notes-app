"""核对书架两种分页游标的条目、顺序和总数。传入测试列表的完整 URL，可带筛选参数。"""
import sys
from html.parser import HTMLParser
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from urllib.request import urlopen


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.cards = []
        self.more = None
        self.total = None
        self.title = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'a' and 'item-title' in attrs.get('class', '').split():
            self.href = attrs['href']
            self.title = []
        if attrs.get('id') == 'list-more':
            self.more = int(attrs['data-from'])
        if attrs.get('id') == 'note-results':
            self.total = int(attrs['data-total'])

    def handle_data(self, data):
        if self.title is not None:
            self.title.append(data)

    def handle_endtag(self, tag):
        if tag == 'a' and self.title is not None:
            self.cards.append((self.href, ''.join(self.title).strip()))
            self.title = None


def load(url, **params):
    parts = urlsplit(url)
    query = dict(parse_qsl(parts.query), **params)
    with urlopen(urlunsplit(parts._replace(query=urlencode(query))), timeout=15) as response:
        page = Page()
        page.feed(response.read().decode('utf-8'))
        return page


def collect(url, page, unit):
    cards = list(page.cards)
    previous = -1
    while page.more is not None:
        assert page.more > previous, '分页游标未前进'
        previous = page.more
        page = load(url, **{'from': previous, 'fragment': 'true'}, **unit)
        cards.extend(page.cards)
    return cards


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit('用法：python deploy/test-list-pages.py <测试列表 URL> …')
    for url in sys.argv[1:]:
        first = load(url)
        assert first.total is not None and len(first.cards) == min(16, first.total)
        current = collect(url, first, {'unit': 'card'})
        legacy = collect(url, load(url, **{'from': 0, 'fragment': 'true'}), {})
        assert len(current) == first.total and current == legacy, '新旧游标的内容或顺序不一致'
        print(f'{url} 通过，共 {len(current)} 篇')
