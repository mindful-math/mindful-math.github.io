from pathlib import Path
import re
import unittest

from navigation import ITEMS, render_navigation, update_navigation
from convert_md import wrap_in_page


class NavigationTests(unittest.TestCase):
    def test_all_site_headers_share_navigation_and_resolve_locally(self):
        root = Path(__file__).resolve().parents[1]
        count = 0
        for page in root.rglob('*.html'):
            text = page.read_text()
            match = re.search(r'<header\b[^>]*>\s*(<nav\b.*?</nav>)', text, re.S)
            if not match:
                continue
            count += 1
            nav = match[1]
            self.assertNotIn('>experiments</a>',nav)
            self.assertNotIn('>notes</a>',nav)
            self.assertEqual(nav.count('>coffee prices</a>'),1)
            for href in re.findall(r'href="([^"]+)"',nav):
                self.assertTrue((page.parent / href).is_file(), (page,href))
        self.assertGreater(count,60)

    def test_generator_and_nested_page_use_same_definition(self):
        generated = wrap_in_page('Hello','','Text',False,'thoughts')
        self.assertIn(render_navigation('thoughts'),generated)
        nested = update_navigation('<header><nav>old</nav></header>','thoughts/archive/test.html')
        self.assertIn('href="../../coffee/index.html"',nested)
        self.assertEqual(nested,update_navigation(nested,'thoughts/archive/test.html'))
