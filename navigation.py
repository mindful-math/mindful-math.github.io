"""One navigation definition for existing pages and future generated content."""

from pathlib import PurePosixPath
import re

ITEMS = (("notebooks", "notebooks"), ("thoughts", "thoughts"), ("quotes", "quotes"),
         ("books", "books"), ("papers", "papers"), ("photos", "photos"), ("coffee", "coffee prices"))


def render_navigation(section="", prefix="../"):
    links = [f'<a href="{prefix}index.html" class="site-title">ikigai</a>']
    for folder, title in ITEMS:
        active = ' class="active" aria-current="page"' if folder == section else ""
        links.append(f'<a href="{prefix}{folder}/index.html"{active}>{title}</a>')
    return '<nav aria-label="Main navigation">\n' + '\n'.join('  ' + link for link in links) + '\n</nav>'


def update_navigation(page, relative_path):
    path = PurePosixPath(relative_path)
    prefix = "../" * (len(path.parts) - 1)
    section = path.parts[0] if len(path.parts) > 1 else ""
    # Only the site header is owned here; article examples and notebook exports stay intact.
    return re.sub(r'(<header\b[^>]*>\s*)<nav\b[^>]*>.*?</nav>',
                  lambda match: match[1] + render_navigation(section, prefix), page, count=1, flags=re.S)
