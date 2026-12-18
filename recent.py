"""Build the homepage feed from published sources and dated legacy listings."""

from html import escape
from html.parser import HTMLParser
import re
from urllib.parse import urljoin, urlsplit


RECENT_SECTIONS = ('notebooks', 'thoughts', 'quotes', 'books', 'papers', 'photos')


class Element:
    def __init__(self, tag='', attrs=()):
        self.tag = tag
        self.attrs = dict(attrs)
        self.children = []

    def walk(self):
        yield self
        for child in self.children:
            if isinstance(child, Element):
                yield from child.walk()

    def has_class(self, name):
        return name in self.attrs.get('class', '').split()

    def text(self):
        return ''.join(child.text() if isinstance(child, Element) else child
                       for child in self.children)

    def find(self, name):
        return next((node for node in self.walk() if node.has_class(name)), Element())


class ListingParser(HTMLParser):
    def __init__(self, page):
        super().__init__()
        self.root = Element()
        self.stack = [self.root]
        self.feed(page)

    def handle_starttag(self, tag, attrs):
        node = Element(tag, attrs)
        self.stack[-1].children.append(node)
        if tag not in {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
                       'link', 'meta', 'param', 'source', 'track', 'wbr'}:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.stack[-1].children.append(Element(tag, attrs))

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, 0, -1):
            if self.stack[index].tag == tag:
                del self.stack[index:]
                break

    def handle_data(self, data):
        self.stack[-1].children.append(data)


def legacy_entries(page, section):
    # Managed entries come directly from their sources, including dates that
    # aren't displayed in a quote card or book table. Ignore commented examples.
    page = re.sub(r'<!-- cli:entries:start -->.*?<!-- cli:entries:end -->', '', page, flags=re.S)
    for node in ListingParser(page).root.walk():
        title, href, dated = '', '', ''
        if node.tag == 'li' and node.find('entry-link').tag:
            title = node.find('entry-title').text()
            href = node.find('entry-link').attrs.get('href', '')
            dated = node.find('entry-date').text()
        elif node.has_class('thought-card'):
            title = node.find('thought-title').text()
            href = node.find('thought-title').attrs.get('href', '')
            dated = node.find('thought-date').text()
        elif node.has_class('paper-entry'):
            title = node.find('paper-title').text()
            href = node.find('paper-title').attrs.get('href', '')
            dated = node.find('paper-date').text()
        elif node.has_class('photo-item'):
            title = node.attrs.get('data-title', '')
            href = 'index.html'
        elif node.has_class('quote-card'):
            title = node.find('quote-text').text()
            href = 'index.html'
        elif node.tag == 'tr' and 'data-cat' in node.attrs:
            cell = next((child for child in node.children
                         if isinstance(child, Element) and child.tag == 'td'), Element())
            title = cell.text()
            href = 'index.html'
        dated = node.attrs.get('data-date', dated).strip()
        # Undated historical entries stay in their sections, without invented dates.
        if title and href and re.fullmatch(r'\d{4}-\d{2}-\d{2}', dated):
            if urlsplit(href).scheme not in ('', 'http', 'https'):
                continue
            yield {'title': ' '.join(title.split()), 'date': dated,
                   'section': section, 'href': urljoin(section + '/', href)}


def render_recent(site, plan, groups, limit=15):
    entries = {}
    for section in RECENT_SECTIONS:
        path = site / section / 'index.html'
        page = plan[path].decode('utf-8') if path in plan else (
            path.read_text(encoding='utf-8') if path.exists() else '')
        for entry in legacy_entries(page, section):
            entries[(entry['href'], entry['title'])] = entry
        for entry, _ in groups.get(section, []):
            href = f"{section}/{entry['slug']}.html"
            entries = {key: value for key, value in entries.items() if key[0] != href}
            entries[(href, entry['title'])] = {**entry, 'href': href}
    ordered = sorted(entries.values(), key=lambda entry: (entry['date'], entry['href']), reverse=True)
    rows = []
    for entry in ordered[:limit]:
        title = entry['title']
        if len(title) > 110:
            title = title[:107].rsplit(' ', 1)[0] + '…'
        rows.append(f'''      <li>
        <a href="{escape(entry['href'], quote=True)}" class="entry-link">
          <span class="entry-title">{escape(title)}</span>
          <span class="entry-tag">{entry['section'][:-1]}</span>
          <time class="entry-date" datetime="{escape(entry['date'], quote=True)}">{escape(entry['date'])}</time>
        </a>
      </li>''')
    return '\n'.join(rows)
