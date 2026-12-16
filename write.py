#!/usr/bin/env python3
"""Create, import, and build content for the static site (Python 3.10+)."""

import argparse
import hashlib
import html
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
from datetime import date
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

from convert_md import (first_paragraph, md_to_html, parse_front_matter,
                        slugify, wrap_in_page)
from navigation import update_navigation


SECTIONS = {
    'book': 'books', 'experiment': 'experiments', 'notebook': 'notebooks',
    'note': 'notes', 'paper': 'papers', 'photo': 'photos',
    'quote': 'quotes', 'thought': 'thoughts',
}
KINDS = {section: kind for kind, section in SECTIONS.items()}
IMAGE_TYPES = {'.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.svg'}
START = '<!-- cli:entries:start -->'
END = '<!-- cli:entries:end -->'
LINK = re.compile(r'(?<![\\!])(!?\[[^\]\n]*\]\()([^\s)]+)(\))')


def escape(value):
    return html.escape(str(value), quote=True)


def checked_slug(value):
    slug = slugify(value)
    if not slug or slug == 'index':
        raise ValueError('Choose a nonempty slug other than "index".')
    return slug


def checked_url(value):
    if value and urlsplit(value).scheme.lower() not in ('http', 'https'):
        raise ValueError('--url must start with https:// or http://')
    return value


def read_entries(site):
    entries = []
    for path in sorted((site / 'content').glob('*/*/entry.json')):
        entry = json.loads(path.read_text(encoding='utf-8'))
        section, slug = path.parent.parent.name, path.parent.name
        if (section not in KINDS or checked_slug(slug) != slug
                or entry.get('section') != section or entry.get('slug') != slug):
            raise ValueError(f'Invalid content location or metadata: {path}')
        checked_url(entry.get('url', ''))
        entries.append((entry, path.parent))
    return entries


def markdown_body(entry, folder, assets):
    source = folder / 'source.md'
    if not source.exists():
        return md_to_html(entry.get('text') or entry.get('description') or '')
    meta, body = parse_front_matter(source.read_text(encoding='utf-8'))
    # Editing front matter updates the next build without touching entry.json.
    for key in ('title', 'date', 'description', 'author', 'category', 'score', 'url', 'alt', 'file'):
        if key in meta:
            entry[key] = meta[key]
    checked_url(entry.get('url', ''))
    parts = re.split(r'(```.*?```|`[^`\n]+`)', body, flags=re.S)
    body = ''.join(part if index % 2 else re.sub(r'<!--.*?-->', '', part, flags=re.S)
                   for index, part in enumerate(parts))
    body = import_links(body, source, folder, entry['slug'], assets)
    return md_to_html(body)


def draft_attachment(entry, folder, assets, plan):
    """Resolve a photo/PDF path filled in through the Markdown form."""
    if not entry.get('file'):
        return
    source = Path(entry['file']).expanduser()
    if not source.is_absolute():
        source = folder / source
    if not source.is_file():
        raise ValueError(f'Attachment not found: {source}')
    suffix = source.suffix.lower()
    if entry['section'] == 'photos' and suffix not in IMAGE_TYPES:
        raise ValueError(f'Unsupported image format: {suffix}')
    if entry['section'] == 'papers' and suffix != '.pdf':
        raise ValueError('The paper file must be a PDF; use url for an external link.')
    filename = 'image' + suffix if entry['section'] == 'photos' else 'paper.pdf'
    relative = Path('assets') / entry['slug'] / filename
    assets[relative] = source.read_bytes()
    entry['asset'] = relative.as_posix()
    # Keep the attachment in the repository, then make future builds independent
    # of the original Downloads/Pictures location.
    saved = folder / relative
    if source.resolve() != saved.resolve():
        plan[saved] = assets[relative]
        markdown = folder / 'source.md'
        text = markdown.read_text(encoding='utf-8')
        text = re.sub(r'^file:\s*[^\n]*$', lambda _: 'file: ' + json.dumps(relative.as_posix()),
                      text, count=1, flags=re.M)
        plan[markdown] = text.encode('utf-8')


def list_item(entry, prefix=''):
    return f'''<li>
  <a href="{prefix}{entry['slug']}.html" class="entry-link">
    <span class="entry-title">{escape(entry['title'])}</span>
    <span class="entry-tag">{KINDS[entry['section']]}</span>
    <span class="entry-date">{escape(entry['date'])}</span>
  </a>
</li>'''


def index_item(entry, body):
    section = entry['section']
    title = escape(entry['title'])
    slug = entry['slug']
    description = escape(entry.get('description') or first_paragraph(body))
    if section == 'books':
        score = str(entry.get('score', ''))
        if score and '/' not in score:
            score += '/10'
        author = escape(entry.get('author', ''))
        return f'''<tr data-cat="{escape(entry.get('category') or 'nonfiction')}">
  <td><a href="{slug}.html">{title}</a>{'<br>' + author if author else ''}</td>
  <td class="score">{escape(score)}</td>
  <td class="thoughts-cell">{description}</td>
</tr>'''
    if section == 'quotes':
        return f'''<div class="quote-card">
  <div class="quote-text">{body}</div>
  <p class="quote-attr">{escape(entry.get('author', ''))}</p>
</div>'''
    if section == 'photos':
        return f'''<div class="photo-item" data-cat="{escape(entry.get('category') or 'digital')}"
     data-title="{title}" data-info="{escape(entry.get('description', ''))}">
  <img src="{escape(entry['asset'])}" alt="{escape(entry.get('alt') or entry['title'])}" loading="lazy">
  <div class="photo-caption"><strong>{title}</strong>{description}</div>
</div>'''
    if section == 'papers':
        links = f'<a class="paper-link" href="{slug}.html">notes</a>'
        if entry.get('asset'):
            links += f' <a class="paper-link" href="{escape(entry["asset"])}">pdf</a>'
        if entry.get('url'):
            links += f' <a class="paper-link arxiv" href="{escape(entry["url"])}">source</a>'
        return f'''<li class="paper-entry">
  <div class="paper-top">
    <a href="{slug}.html" class="paper-title">{title}</a>
    <div class="paper-meta"><span class="paper-date">{escape(entry['date'])}</span>
      <span class="paper-tag">{escape(entry.get('category') or 'paper')}</span></div>
  </div>
  <p class="paper-abstract">{description}</p>
  <div class="paper-links">{links}</div>
</li>'''
    if section == 'notebooks':
        return list_item(entry)
    return f'''<div class="thought-card">
  <p class="thought-date">{escape(entry['date'])}</p>
  <a href="{slug}.html" class="thought-title">{title}</a>
  <p class="thought-excerpt">{description}</p>
</div>'''


def notebook_html(entry, folder):
    try:
        import nbformat
        from nbconvert import HTMLExporter
    except ImportError as exc:
        raise ValueError('Notebook export requires: python3 -m pip install nbconvert') from exc
    notebook = nbformat.read(folder / 'source.ipynb', as_version=4)
    if notebook.metadata.get('mindful_math', {}).get('editable_header') and notebook.cells:
        header = notebook.cells[0].source
        title = re.search(r'^#\s+(.+)$', header, re.M)
        created = re.search(r'^Date:\s*(\d{4}-\d{2}-\d{2})\s*$', header, re.M)
        if title:
            entry['title'] = title[1].strip()
        if created:
            entry['date'] = created[1]
    # Export saved outputs only. Publishing never executes notebook code.
    exporter = HTMLExporter(embed_images=True)
    raw, _ = exporter.from_notebook_node(notebook, resources={'metadata': {'path': str(folder)}})
    raw = raw.replace('</head>', '<link rel="stylesheet" href="../assets/css/notebook.css">\n</head>', 1)
    slug = entry['slug']
    body = f'''<div class="notebook-actions">
  <a class="btn" href="{slug}_raw.html" target="_blank" rel="noopener">open full page</a>
  <a class="btn" href="{slug}.ipynb" download>download notebook</a>
</div>
<iframe src="{slug}_raw.html" class="notebook-embed" title="{escape(entry['title'])}"
        onload="fitIframe(this)"></iframe>'''
    return body, raw


def replace_region(page, content, opener=None):
    """Replace only CLI-owned HTML, leaving handwritten entries intact."""
    block = f'{START}\n{content}\n{END}'
    if START in page and END in page:
        return re.sub(re.escape(START) + r'.*?' + re.escape(END),
                      lambda _: block, page, count=1, flags=re.S)
    if opener is None:
        raise ValueError('Cannot find the content insertion point.')
    match = re.search(opener, page, flags=re.S)
    if not match:
        raise ValueError('Cannot find the content insertion point.')
    return page[:match.end()] + '\n' + block + page[match.end():]


def remove_legacy_item(page, entry, homepage=False):
    """When adopting an existing page, remove its old listing without duplicates.

    HTMLParser ignores the example cards inside HTML comments and identifies
    complete nested elements, so an excerpt containing a div is safe too.
    """
    from html.parser import HTMLParser

    target = f"{entry['section'] + '/' if homepage else ''}{entry['slug']}.html"
    removals = []

    class Listings(HTMLParser):
        def __init__(self):
            super().__init__()
            self.stack = []
            self.offsets = [0]
            for line in page.splitlines(keepends=True):
                self.offsets.append(self.offsets[-1] + len(line))

        def position(self):
            line, col = self.getpos()
            return self.offsets[line - 1] + col

        def handle_starttag(self, tag, attrs):
            attrs = dict(attrs)
            if tag == 'a' and attrs.get('href') == target:
                for element in reversed(self.stack):
                    if element['listing']:
                        element['remove'] = True
                        break
            if tag not in {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
                           'link', 'meta', 'param', 'source', 'track', 'wbr'}:
                self.stack.append({'tag': tag, 'start': self.position(), 'remove': False,
                                   'listing': tag == 'li' or 'thought-card' in attrs.get('class', '').split()})

        def handle_endtag(self, tag):
            for index in range(len(self.stack) - 1, -1, -1):
                if self.stack[index]['tag'] == tag:
                    closing = self.stack[index:]
                    del self.stack[index:]
                    end = page.find('>', self.position()) + 1
                    removals.extend((element['start'], end) for element in closing if element['remove'])
                    break

    Listings().feed(page)
    for start, end in sorted(removals, reverse=True):
        page = page[:start] + page[end:]
    return page


def blank_index(section):
    listing = '<ul class="entry-list">\n' + START + '\n' + END + '\n</ul>' if section == 'notebooks' else START + '\n' + END
    return wrap_in_page(section.title(), '', listing, False, section)


def build_plan(site, entries):
    """Render everything before writing anything, including optional exports."""
    plan, groups = {}, {}
    for original, folder in entries:
        entry = dict(original)
        section, slug = entry['section'], entry['slug']
        source = folder / ('source.ipynb' if (folder / 'source.ipynb').exists() else 'source.md')
        if entry.get('template_hash') and source.exists():
            if hashlib.sha256(source.read_bytes()).hexdigest() == entry['template_hash']:
                print(f'Skip untouched draft: {source}')
                continue
        linked_assets = {}
        body = markdown_body(entry, folder, linked_assets)
        if section in ('photos', 'papers'):
            draft_attachment(entry, folder, linked_assets, plan)
        if section == 'photos' and not entry.get('asset'):
            print(f'Skip unfinished photo: fill in file in {source}')
            continue
        if section == 'quotes' and not re.sub(r'<[^>]+>', '', body).strip():
            print(f'Skip unfinished quote: write the quote in {source}')
            continue
        for relative, data in linked_assets.items():
            plan[site / section / relative] = data
        raw = None
        if (folder / 'source.ipynb').exists():
            body, raw = notebook_html(entry, folder)
            plan[site / section / f'{slug}.ipynb'] = (folder / 'source.ipynb').read_bytes()
        listing_body = body
        if entry.get('url'):
            body = f'<p><a href="{escape(entry["url"])}">Original source</a></p>\n' + body
        if entry.get('asset'):
            asset = escape(entry['asset'])
            if section == 'photos':
                body = f'<p><img src="{asset}" alt="{escape(entry.get("alt") or entry["title"])}"></p>\n' + body
            else:
                body = f'<p><a href="{asset}">Download PDF</a></p>\n' + body
        if entry.get('author'):
            body = f'<p class="meta">{escape(entry["author"])}</p>\n' + body
        if raw is not None:
            plan[site / section / f'{slug}_raw.html'] = raw.encode('utf-8')
        page = wrap_in_page(entry['title'], escape(entry['date']), body, True, section)
        if raw is not None:
            page = page.replace('<article class="prose">', '<article>')
        plan[site / section / f'{slug}.html'] = page.encode('utf-8')
        for asset in (folder / 'assets').rglob('*'):
            if asset.is_file():
                plan[site / section / asset.relative_to(folder)] = asset.read_bytes()
        groups.setdefault(section, []).append((entry, listing_body))

    openers = {
        'books': r'<tbody\b[^>]*>', 'quotes': r'<div class="quote-grid"[^>]*>',
        'photos': r'<div class="photo-grid"[^>]*>', 'papers': r'<ul class="papers-list"[^>]*>',
        'notebooks': r'<ul class="entry-list"[^>]*>',
    }
    for section, items in groups.items():
        path = site / section / 'index.html'
        page = path.read_text(encoding='utf-8') if path.exists() else blank_index(section)
        # Clear the managed region before looking for handwritten duplicates.
        if START in page:
            page = replace_region(page, '')
        items.sort(key=lambda item: (item[0]['date'], item[0]['slug']), reverse=True)
        for entry, _ in items:
            page = remove_legacy_item(page, entry)
        listing = '\n'.join(index_item(entry, body) for entry, body in items)
        opener = openers.get(section, r'<div class="page-header">.*?</div>')
        page = replace_region(page, listing, opener)
        plan[path] = page.encode('utf-8')

    home_path = site / 'index.html'
    home = home_path.read_text(encoding='utf-8')
    for section in ('notebooks', 'thoughts'):
        if section not in groups:
            continue
        pattern = r'(<ul\b[^>]*\bid="' + section + r'-list"[^>]*>)(.*?)(</ul>)'
        match = re.search(pattern, home, flags=re.S)
        if not match:
            raise ValueError(f'Cannot find {section}-list in {home_path}')
        region = match.group(0)
        if START in region:
            region = replace_region(region, '')
        for entry, _ in groups[section]:
            region = remove_legacy_item(region, entry, homepage=True)
        listing = '\n'.join(list_item(entry, section + '/') for entry, _ in groups[section][:5])
        region = replace_region(region, listing, r'<ul\b[^>]*>')
        home = home[:match.start()] + region + home[match.end():]
    plan[home_path] = home.encode('utf-8')
    # Keep handwritten pages and section indexes consistent with generated pages.
    pages = set(site.rglob('*.html')) | {p for p in plan if p.suffix == '.html'}
    for path in pages:
        page = plan[path].decode('utf-8') if path in plan else path.read_text(encoding='utf-8')
        updated = update_navigation(page, path.relative_to(site).as_posix())
        if updated != page:
            plan[path] = updated.encode('utf-8')
    return plan


def open_draft(source):
    """Wait for the editor so closing a saved draft can finish the workflow."""
    editor = os.environ.get('VISUAL') or os.environ.get('EDITOR')
    if editor:
        command = shlex.split(editor)
    else:
        command = []
        for name in ('code', 'cursor', 'codium'):
            executable = shutil.which(name)
            if executable:
                command = [executable]
                break
        if not command and sys.platform == 'darwin':
            for app, binary in (('Visual Studio Code', 'code'), ('Cursor', 'cursor')):
                executable = Path('/Applications') / f'{app}.app/Contents/Resources/app/bin/{binary}'
                if executable.exists():
                    command = [str(executable)]
                    break
        if not command:
            if source.suffix == '.ipynb':
                raise ValueError('Set VISUAL to your notebook editor, for example: export VISUAL="code --wait"')
            command = [shutil.which('nano') or shutil.which('vi') or 'vi']
    if Path(command[0]).name in ('code', 'code-insiders', 'cursor', 'codium') and not any(
            option in command for option in ('--wait', '-w')):
        command.append('--wait')
    subprocess.run([*command, str(source)], check=True)


def create_main(argv=None):
    parser = argparse.ArgumentParser(
        description='Open a dated draft. Save and close the editor tab to update the site.',
        epilog='Examples: ./create thought | ./create book "A book" | ./create photo ~/Pictures/tree.jpg')
    parser.add_argument('kind', choices=SECTIONS)
    parser.add_argument('name', nargs='*', help='Optional title, or an image/PDF path for photos and papers')
    parser.add_argument('--md', action='store_true', help='Use Markdown for a notebook or experiment')
    parser.add_argument('--no-open', action='store_true', help='Only create the draft')
    parser.add_argument('--site', type=Path, default=Path(__file__).resolve().parent)
    args = parser.parse_args(argv)
    try:
        site = args.site.expanduser().resolve()
        if not (site / 'index.html').is_file():
            raise ValueError(f'Site index not found: {site / "index.html"}')
        source, plan = create_draft(site, args.kind, ' '.join(args.name), args.md)
        apply_plan(plan)
        if args.no_open:
            print(f'Draft: {source}\nAfter editing, run ./build')
            return
        print('Save and close the editor tab to update the site.', flush=True)
        open_draft(source)
        apply_plan(build_plan(site, read_entries(site)))
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f'Error: {exc}\n')
    except KeyboardInterrupt:
        print('\nDraft kept. Run ./build when ready.')


def create_draft(site, kind, name='', markdown=False):
    today = date.today().isoformat()
    section = SECTIONS[kind]
    attachment, url = None, ''
    if name and kind in ('photo', 'paper'):
        candidate = Path(name).expanduser()
        if candidate.is_file():
            attachment = candidate.resolve()
            name = attachment.stem.replace('_', ' ').replace('-', ' ')
        elif kind == 'paper' and urlsplit(name).scheme in ('http', 'https'):
            url, name = checked_url(name), ''
        elif candidate.suffix.lower() in IMAGE_TYPES | {'.pdf'}:
            raise ValueError(f'File not found: {candidate}')
    title = name or f'Untitled {kind}'
    base = checked_slug(f'{today}-{name or kind}')
    slug, number = base, 2
    while (site / 'content' / section / slug).exists() or (site / section / f'{slug}.html').exists():
        slug, number = f'{base}-{number}', number + 1
    folder = site / 'content' / section / slug
    entry = {'section': section, 'slug': slug, 'title': title, 'date': today}
    plan = {}
    if kind in ('notebook', 'experiment') and not markdown:
        source = folder / 'source.ipynb'
        heading = f'# {title}\n\nDate: {today}\n'
        cells = [{'cell_type': 'markdown', 'metadata': {}, 'id': 'introduction', 'source': heading}]
        for index, label in enumerate(('Question', 'Method', 'Results') if kind == 'experiment' else ('Notes',)):
            cells.extend([
                {'cell_type': 'markdown', 'metadata': {}, 'id': f'heading-{index}', 'source': f'## {label}\n\n'},
                {'cell_type': 'code', 'metadata': {}, 'id': f'code-{index}',
                 'execution_count': None, 'outputs': [], 'source': []},
            ])
        notebook = {'cells': cells, 'metadata': {
            'kernelspec': {'display_name': 'Python 3', 'language': 'python', 'name': 'python3'},
            'language_info': {'name': 'python'}, 'mindful_math': {'editable_header': True}},
            'nbformat': 4, 'nbformat_minor': 5}
        data = (json.dumps(notebook, indent=2) + '\n').encode('utf-8')
    else:
        source = folder / 'source.md'
        fields = {'title': title, 'date': today}
        if kind in ('book', 'paper', 'quote'):
            fields['author'] = ''
        if kind == 'book':
            fields.update(score='', category='nonfiction', url='')
        elif kind == 'photo':
            fields.update(file='', alt='', category='digital')
        elif kind == 'paper':
            fields.update(file='', url=url)
        if kind not in ('quote',):
            fields['description'] = ''
        if attachment:
            suffix = attachment.suffix.lower()
            if kind == 'photo' and suffix not in IMAGE_TYPES:
                raise ValueError(f'Unsupported image format: {suffix}')
            if kind == 'paper' and suffix != '.pdf':
                raise ValueError('A paper attachment must be a PDF.')
            filename = 'image' + suffix if kind == 'photo' else 'paper.pdf'
            relative = Path('assets') / slug / filename
            fields['file'] = relative.as_posix()
            plan[folder / relative] = attachment.read_bytes()
        hints = {
            'thought': '<!-- Write your thought here. Math works: $x_i^2$. -->',
            'note': '<!-- Write your notes here. -->',
            'notebook': '<!-- Write here. Math works: $x_i^2$. -->',
            'experiment': '## Question\n\n\n## Method\n\n\n## Results\n\n\n## Next steps\n',
            'quote': '<!-- Replace this comment with the quote. Put its attribution in author above. -->',
            'book': '<!-- Write your reading notes here. Fill in title, author, and score above. -->',
            'paper': '<!-- Write a summary or notes here. Set file to a PDF path, or fill in url above. -->',
            'photo': '<!-- Add a caption here. Set file above to an image path (~/Pictures/... works). -->',
        }
        front = '\n'.join(f'{key}: {json.dumps(value)}' for key, value in fields.items())
        data = ('---\n' + front + '\n---\n\n' + hints[kind] + '\n').encode('utf-8')
    if not attachment and not url:
        entry['template_hash'] = hashlib.sha256(data).hexdigest()
    plan[source] = data
    plan[folder / 'entry.json'] = (json.dumps(entry, indent=2) + '\n').encode('utf-8')
    return source, plan


def apply_plan(plan, dry_run=False):
    changed = [(path, data) for path, data in plan.items()
               if not path.exists() or path.read_bytes() != data]
    for path, data in changed:
        print(f'{"Would write" if dry_run else "Write"}: {path}')
        if not dry_run:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
    print(f'{len(changed)} file(s) {"would change" if dry_run else "changed"}.')


def import_links(text, source, folder, slug, assets=None):
    """Bring local linked files along automatically."""
    def copy_link(match):
        url = urlsplit(match[2])
        if url.scheme or url.netloc or not url.path or url.path.startswith('/'):
            return match[0]
        asset = (source.parent / unquote(url.path)).resolve()
        if not asset.is_file():
            raise ValueError(f'Linked file not found: {asset}')
        if url.path.startswith(f'assets/{slug}/') and '..' not in Path(unquote(url.path)).parts:
            relative = Path(unquote(url.path))
        else:
            digest = hashlib.sha256(str(asset).encode()).hexdigest()[:8]
            relative = Path('assets') / slug / f'{digest}-{asset.name}'
        if assets is None:
            dest = folder / relative
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(asset.read_bytes())
        else:
            assets[relative] = asset.read_bytes()
        suffix = ('?' + url.query if url.query else '') + ('#' + url.fragment if url.fragment else '')
        from urllib.parse import quote
        return match[1] + quote(relative.as_posix()) + suffix + match[3]

    # Code examples may contain illustrative file paths; leave them alone.
    parts = re.split(r'(```.*?```|`[^`\n]+`)', text, flags=re.S)
    return ''.join(part if index % 2 else LINK.sub(copy_link, part)
                   for index, part in enumerate(parts))


def import_markdown(source, folder, slug):
    text = import_links(source.read_text(encoding='utf-8'), source, folder, slug)
    (folder / 'source.md').write_text(text, encoding='utf-8')


def prepare_entry(args, folder):
    section = SECTIONS[args.kind]
    source = Path(args.source).expanduser().resolve() if args.source else None
    if source and not source.is_file():
        raise ValueError(f'File not found: {source}')
    meta = {}
    if source and source.suffix.lower() == '.md':
        meta, _ = parse_front_matter(source.read_text(encoding='utf-8'))
    title = args.title or meta.get('title') or (source.stem.replace('_', ' ').replace('-', ' ') if source else '')
    if not title:
        if args.kind == 'quote' and args.text:
            title = args.text[:60]
        else:
            raise ValueError('Provide a source file or --title.')
    slug = checked_slug(args.slug or (source.stem if source else title))
    entry = {'section': section, 'slug': slug, 'title': title,
             'date': args.date or meta.get('date') or date.today().isoformat()}
    for key in ('description', 'author', 'score', 'category', 'url', 'alt'):
        entry[key] = getattr(args, key, None) or meta.get(key, '')
    checked_url(entry['url'])
    if args.text:
        entry['text'] = args.text
    if source:
        suffix = source.suffix.lower()
        if suffix == '.md' and args.kind != 'photo':
            import_markdown(source, folder, slug)
            # Explicit CLI metadata takes precedence over imported front matter.
            meta, body = parse_front_matter((folder / 'source.md').read_text(encoding='utf-8'))
            for key in ('title', 'date', 'description', 'author', 'score', 'category', 'url', 'alt'):
                if getattr(args, key, None) is not None:
                    meta[key] = getattr(args, key)
            front = '\n'.join(f'{key}: {json.dumps(value, ensure_ascii=False)}' for key, value in meta.items())
            (folder / 'source.md').write_text(('---\n' + front + '\n---\n' if meta else '') + body, encoding='utf-8')
        elif suffix == '.ipynb' and args.kind in ('notebook', 'experiment', 'note'):
            notebook = json.loads(source.read_text(encoding='utf-8'))
            for cell in notebook.get('cells', []):
                if cell.get('cell_type') == 'markdown':
                    cell['source'] = import_links(''.join(cell.get('source', [])), source, folder, slug)
            (folder / 'source.ipynb').write_text(json.dumps(notebook, indent=2) + '\n', encoding='utf-8')
        elif (args.kind == 'paper' and suffix == '.pdf') or (args.kind == 'photo' and suffix in IMAGE_TYPES):
            relative = Path('assets') / slug / ('image' + suffix if args.kind == 'photo' else 'paper.pdf')
            asset = folder / relative
            asset.parent.mkdir(parents=True, exist_ok=True)
            asset.write_bytes(source.read_bytes())
            entry['asset'] = relative.as_posix()
        else:
            raise ValueError(f'Unsupported file for {args.kind}: {source.name}')
    elif args.kind == 'photo':
        raise ValueError('A photo requires a local image file.')
    elif args.kind == 'quote' and not args.text:
        raise ValueError('A quote requires a Markdown file or --text.')
    elif args.kind == 'notebook':
        raise ValueError('Import an .ipynb or .md file, or use "new notebook TITLE".')
    if not source:
        (folder / 'source.md').write_text(args.text or args.description or '', encoding='utf-8')
    (folder / 'entry.json').write_text(json.dumps(entry, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    return entry


def add_content(args, site):
    with tempfile.TemporaryDirectory(prefix='mindful-math-') as temp:
        folder = Path(temp)
        entry = prepare_entry(args, folder)
        dest = site / 'content' / entry['section'] / entry['slug']
        entries = read_entries(site)
        existing = next((item for item in entries if item[0]['section'] == entry['section']
                         and item[0]['slug'] == entry['slug']), None)
        output = site / entry['section'] / f'{entry["slug"]}.html'
        if not args.force and (dest.exists() or output.exists()):
            raise ValueError(f'{output.name} already exists. Use --force to replace it.')
        if existing:
            entries.remove(existing)
        entries.append((entry, folder))
        plan = build_plan(site, entries)
        plan.update({dest / path.relative_to(folder): path.read_bytes()
                     for path in folder.rglob('*') if path.is_file()})
        # Replacing a notebook with Markdown (or vice versa) must not leave
        # the old source active. Keep one explicit source type in metadata.
        for source_name in ('source.md', 'source.ipynb'):
            if (dest / source_name).exists() and not (folder / source_name).exists():
                raise ValueError('Use a new slug when changing the source file type.')
        apply_plan(plan, args.dry_run)


def new_content(args, site):
    section, slug = SECTIONS[args.kind], checked_slug(args.slug or args.title)
    folder = site / 'content' / section / slug
    if folder.exists() or (site / section / f'{slug}.html').exists():
        raise ValueError('That slug already exists. Choose another title or --slug.')
    entry = {'section': section, 'slug': slug, 'title': args.title, 'date': date.today().isoformat()}
    if args.kind == 'notebook' or args.jupyter:
        if args.kind not in ('notebook', 'experiment', 'note'):
            raise ValueError('--jupyter is supported for notebooks, experiments, and notes.')
        source = folder / 'source.ipynb'
        notebook = {
            'cells': [{'cell_type': 'markdown', 'metadata': {}, 'id': 'introduction',
                       'source': [f'# {args.title}\n', '\n', 'Write here. Math: $E = mc^2$.']},
                      {'cell_type': 'code', 'metadata': {}, 'id': 'code', 'execution_count': None,
                       'outputs': [], 'source': []}],
            'metadata': {'kernelspec': {'display_name': 'Python 3', 'language': 'python', 'name': 'python3'},
                         'language_info': {'name': 'python'}},
            'nbformat': 4, 'nbformat_minor': 5,
        }
        data = json.dumps(notebook, indent=2).encode('utf-8') + b'\n'
    else:
        source = folder / 'source.md'
        front = f'---\ntitle: {json.dumps(args.title)}\ndate: {entry["date"]}\n'
        if args.kind in ('book', 'paper', 'quote'):
            front += 'author: ""\nurl: ""\n'
        if args.kind == 'book':
            front += 'score: ""\ncategory: nonfiction\n'
        data = (front + '---\n\nWrite here.\n').encode('utf-8')
    plan = {folder / 'entry.json': (json.dumps(entry, indent=2) + '\n').encode('utf-8'), source: data}
    apply_plan(plan, args.dry_run)
    if not args.dry_run:
        print(f'Edit {source}, then run: python3 {Path(__file__).resolve()} build --site {shlex.quote(str(site))}')
        if args.edit:
            editor = shlex.split(os.environ.get('VISUAL') or os.environ.get('EDITOR') or 'vi')
            subprocess.run([*editor, str(source)], check=True)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--site', type=Path, default=Path(__file__).resolve().parent)
    commands = parser.add_subparsers(dest='command', required=True)
    add = commands.add_parser('add', help='Import content and update its page and listings')
    add.add_argument('kind', choices=SECTIONS)
    add.add_argument('source', nargs='?', help='Path to Markdown, notebook, PDF, or image')
    for key in ('title', 'slug', 'date', 'description', 'author', 'score', 'category', 'url', 'alt', 'text'):
        add.add_argument('--' + key)
    add.add_argument('--force', action='store_true', help='Replace an existing entry with this slug')
    new = commands.add_parser('new', help='Create an editable source; publish later with build')
    new.add_argument('kind', choices=[kind for kind in SECTIONS if kind != 'photo'])
    new.add_argument('title')
    new.add_argument('--slug')
    new.add_argument('--jupyter', action='store_true', help='Create an .ipynb source for an experiment or note')
    new.add_argument('--edit', action='store_true', help='Open the source in $VISUAL or $EDITOR')
    commands.add_parser('build', help='Rebuild saved sources and update listings')
    commands.add_parser('list', help='List CLI-managed sources')
    serve = commands.add_parser('serve', help='Preview the site locally')
    serve.add_argument('--port', type=int, default=8000)
    for command in commands.choices.values():
        command.add_argument('--site', type=Path, default=argparse.SUPPRESS, help='Site root')
        command.add_argument('--dry-run', action='store_true', help='Show changes without writing files')
    args = parser.parse_args(argv)
    site = args.site.expanduser().resolve()
    try:
        if not (site / 'index.html').is_file():
            raise ValueError(f'Site index not found: {site / "index.html"}')
        if args.command == 'add':
            add_content(args, site)
        elif args.command == 'new':
            new_content(args, site)
        elif args.command == 'build':
            apply_plan(build_plan(site, read_entries(site)), args.dry_run)
        elif args.command == 'list':
            for entry, folder in read_entries(site):
                print(f'{KINDS[entry["section"]]:10} {entry["slug"]:30} {folder}')
        elif args.command == 'serve':
            print(f'Preview: http://localhost:{args.port}', flush=True)
            if not args.dry_run:
                handler = partial(SimpleHTTPRequestHandler, directory=str(site))
                with ThreadingHTTPServer(('127.0.0.1', args.port), handler) as server:
                    server.serve_forever()
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f'Error: {exc}\n')
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
