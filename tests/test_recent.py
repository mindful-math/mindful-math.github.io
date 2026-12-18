import unittest

from recent import legacy_entries


class LegacyFeedTests(unittest.TestCase):
    def test_dated_listings_ignore_examples_and_managed_regions(self):
        card = '''<div class="thought-card"><p class="thought-date">2026-12-18</p>
          <a class="thought-title" href="hello.html">Hello &amp; welcome</a></div>'''
        page = '<!--' + card + '-->' + card
        page += '<!-- cli:entries:start -->' + card + '<!-- cli:entries:end -->'
        entries = list(legacy_entries(page, 'thoughts'))
        self.assertEqual(entries, [{'title': 'Hello & welcome', 'date': '2026-12-18',
                                   'section': 'thoughts', 'href': 'thoughts/hello.html'}])

    def test_manual_cards_need_dates_and_preserve_inline_text(self):
        for section, card in [
            ('quotes', '<div class="quote-card" {date}><p class="quote-text">One <em>good</em> idea.</p></div>'),
            ('books', '<tr data-cat="fiction" {date}><td>One good idea.</td></tr>'),
            ('photos', '<div class="photo-item" data-title="One good idea." {date}></div>'),
        ]:
            self.assertEqual(list(legacy_entries(card.format(date=''), section)), [])
            entries = list(legacy_entries(card.format(date='data-date="2026-12-18"'), section))
            self.assertEqual(entries[0]['title'], 'One good idea.')
            self.assertEqual(entries[0]['date'], '2026-12-18')
