import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

import write
from convert_md import md_to_html


ROOT = Path(__file__).resolve().parents[1]


class ContentCLI(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.site = Path(self.temp.name) / 'site'
        self.site.mkdir()
        self.sources = Path(self.temp.name) / 'sources'
        self.sources.mkdir()
        shutil.copyfile(ROOT / 'index.html', self.site / 'index.html')
        for section in write.KINDS:
            (self.site / section).mkdir()
            if (ROOT / section / 'index.html').exists():
                shutil.copyfile(ROOT / section / 'index.html', self.site / section / 'index.html')

    def run_cli(self, *args):
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            write.main([*args, '--site', str(self.site)])

    def source(self, filename='hello.md', text='A first paragraph.\n\nMath: $x_i^2$.'):
        path = self.sources / filename
        path.write_text(text, encoding='utf-8')
        return str(path)

    def snapshot(self):
        return {str(p.relative_to(self.site)): p.read_bytes()
                for p in self.site.rglob('*') if p.is_file()}

    def test_import_updates_both_listings_and_rebuild_is_idempotent(self):
        self.run_cli('add', 'thought', self.source())
        self.assertIn('hello.html', (self.site / 'thoughts/index.html').read_text())
        self.assertIn('thoughts/hello.html', (self.site / 'index.html').read_text())
        self.assertIn('more-pourovers.html', (self.site / 'thoughts/index.html').read_text())
        self.assertIn('$x_i^2$', (self.site / 'thoughts/hello.html').read_text())
        before = self.snapshot()
        self.run_cli('build')
        self.assertEqual(before, self.snapshot())
        self.assertEqual((self.site / 'thoughts/index.html').read_text().count('href="hello.html"'), 1)

    def test_dry_run_and_slug_collision_do_not_write(self):
        source = self.source()
        before = self.snapshot()
        self.run_cli('add', 'thought', source, '--dry-run')
        self.assertEqual(before, self.snapshot())
        self.run_cli('add', 'thought', source)
        before = self.snapshot()
        with self.assertRaises(SystemExit):
            self.run_cli('add', 'thought', source)
        self.assertEqual(before, self.snapshot())

    def test_existing_handwritten_listing_is_adopted_once(self):
        source = self.source('more-pourovers.md', 'A new coffee review.')
        self.run_cli('add', 'thought', source, '--force')
        self.run_cli('build')
        index = (self.site / 'thoughts/index.html').read_text()
        self.assertEqual(index.count('href="more-pourovers.html"'), 1)
        self.assertIn('iced-pourover.html', index)
        self.assertEqual((self.site / 'index.html').read_text().count('href="thoughts/more-pourovers.html"'), 1)

    def test_local_links_are_copied_and_work_after_original_is_gone(self):
        (self.sources / 'figure.png').write_bytes(b'image bytes')
        (self.sources / 'appendix.pdf').write_bytes(b'%PDF-1.4')
        source = self.source(text='![Figure](figure.png)\n\n[Appendix](appendix.pdf)\n\n`![Example](missing.png)`')
        self.run_cli('add', 'note', source)
        shutil.rmtree(self.sources)
        self.run_cli('build')
        assets = list((self.site / 'notes/assets/hello').iterdir())
        self.assertEqual(len(assets), 2)
        page = (self.site / 'notes/hello.html').read_text()
        for asset in assets:
            self.assertIn('assets/hello/' + asset.name, page)

    def test_missing_attachment_fails_before_any_site_writes(self):
        before = self.snapshot()
        with self.assertRaises(SystemExit):
            self.run_cli('add', 'note', self.source(text='![Oops](missing.png)'))
        self.assertEqual(before, self.snapshot())

    def test_new_attachment_beside_saved_source_is_published_on_build(self):
        self.run_cli('new', 'note', 'My note')
        folder = self.site / 'content/notes/my-note'
        (folder / 'figure_a_b.png').write_bytes(b'new figure')
        (folder / 'source.md').write_text('![A figure](figure_a_b.png)')
        before = self.snapshot()
        self.run_cli('build', '--dry-run')
        self.assertEqual(before, self.snapshot())
        self.run_cli('build')
        assets = list((self.site / 'notes/assets/my-note').iterdir())
        self.assertEqual(len(assets), 1)
        self.assertIn('assets/my-note/' + assets[0].name, (self.site / 'notes/my-note.html').read_text())

    def test_new_markdown_stays_unpublished_until_build_and_edits_are_used(self):
        self.run_cli('new', 'experiment', 'A trial')
        source = self.site / 'content/experiments/a-trial/source.md'
        self.assertTrue(source.exists())
        self.assertFalse((self.site / 'experiments/a-trial.html').exists())
        source.write_text('---\ntitle: "Updated title"\ndate: 2020-01-01\n---\n\nUpdated body.')
        self.run_cli('build')
        self.assertIn('Updated body.', (self.site / 'experiments/a-trial.html').read_text())
        index = (self.site / 'experiments/index.html').read_text()
        self.assertIn('Updated title', index)
        self.assertIn('2020-01-01', index)

    def test_books_quotes_papers_and_photos(self):
        self.run_cli('add', 'book', '--title', 'A Book', '--score', '8', '--author', 'An Author',
                     '--text', 'Worth reading.', '--category', 'fiction', '--url', 'https://example.com/book')
        books = (self.site / 'books/index.html').read_text()
        self.assertIn('Worth reading.', books)
        self.assertIn('8/10', books)
        self.assertIn('Siddhartha', books)
        self.run_cli('add', 'quote', '--text', 'A useful observation.', '--author', 'An Author')
        quotes = (self.site / 'quotes/index.html').read_text()
        self.assertIn('A useful observation.', quotes)
        # The attribution appears exactly once in this generated entry.
        generated = quotes.split(write.START)[1].split(write.END)[0]
        self.assertEqual(generated.count('An Author'), 1)
        pdf = self.sources / 'my paper.pdf'
        pdf.write_bytes(b'%PDF-1.4')
        self.run_cli('add', 'paper', str(pdf), '--title', 'My paper')
        self.assertEqual((self.site / 'papers/assets/my-paper/paper.pdf').read_bytes(), pdf.read_bytes())
        self.assertIn('stochastic_optimization.pdf', (self.site / 'papers/index.html').read_text())
        image = self.sources / 'my photo.png'
        image.write_bytes(b'photo bytes')
        self.run_cli('add', 'photo', str(image), '--title', 'A scene', '--alt', 'A tree & sky')
        photos = (self.site / 'photos/index.html').read_text()
        self.assertIn('alt="A tree &amp; sky"', photos)
        self.assertIn('class="photo-item" data-cat="digital"', photos)

    def test_recent_feed_combines_all_six_types_and_rebuilds_without_duplicates(self):
        for kind, day in [('notebook', 1), ('thought', 2), ('quote', 3),
                          ('book', 4), ('paper', 5), ('photo', 6)]:
            source = self.source(kind + '.md', f'Notes on {kind}.')
            if kind == 'photo':
                image = self.sources / 'scene.png'
                image.write_bytes(b'image')
                source = str(image)
            self.run_cli('add', kind, source, '--title', 'Recent ' + kind,
                         '--date', f'2026-12-{day:02d}')
        home = (self.site / 'index.html').read_text()
        positions = []
        for section in ('photos', 'papers', 'books', 'quotes', 'thoughts', 'notebooks'):
            kind = write.KINDS[section]
            slug = 'scene' if kind == 'photo' else kind
            href = f'href="{section}/{slug}.html"'
            self.assertEqual(home.count(href), 1)
            self.assertIn(f'class="entry-tag">{kind}</span>', home)
            positions.append(home.index(href))
        self.assertEqual(positions, sorted(positions))
        self.assertNotIn('class="entry-tag"', (self.site / 'notebooks/index.html').read_text())
        before = self.snapshot()
        self.run_cli('build')
        self.assertEqual(before, self.snapshot())

    def test_recent_feed_uses_edited_dates_and_skips_untouched_drafts(self):
        self.run_cli('add', 'quote', '--title', 'Dated quote', '--text', 'Observation.', '--date', '2026-12-01')
        self.create('thought', 'Untouched thought')
        source = self.site / 'content/quotes/dated-quote/source.md'
        source.write_text('---\ntitle: Revised quote\ndate: 2026-12-18\n---\n\nObservation.')
        self.run_cli('build')
        home = (self.site / 'index.html').read_text()
        self.assertIn('Revised quote', home)
        self.assertIn('datetime="2026-12-18"', home)
        self.assertNotIn('Untouched thought', home)

    def test_imported_metadata_and_cli_overrides(self):
        source = self.source(text='---\ntitle: "Original"\ndescription: "Custom summary"\n---\n\nBody.')
        self.run_cli('add', 'note', source, '--title', 'A "quoted" title')
        self.run_cli('build')
        page = (self.site / 'notes/hello.html').read_text()
        self.assertIn('<h1>A "quoted" title</h1>', page)
        self.assertIn('Custom summary', (self.site / 'notes/index.html').read_text())

    def test_reserved_slugs_and_unsafe_urls_fail_without_writes(self):
        before = self.snapshot()
        for options in [('--slug', 'index'), ('--url', 'javascript:alert(1)')]:
            with self.assertRaises(SystemExit):
                self.run_cli('add', 'book', '--title', 'A book', *options)
        self.assertEqual(before, self.snapshot())

    def test_original_markdown_command_imports_from_another_directory(self):
        source = self.source()
        result = subprocess.run([sys.executable, str(ROOT / 'convert_md.py'), source,
                                 '--site', str(self.site)], cwd=self.sources,
                                capture_output=True, text=True, check=True)
        self.assertNotIn('Paste into', result.stdout)
        self.assertTrue((self.site / 'thoughts/hello.html').exists())
        self.assertIn('thoughts/hello.html', (self.site / 'index.html').read_text())

    @unittest.skipUnless(importlib.util.find_spec('nbconvert'), 'nbconvert is optional')
    def test_jupyter_scaffold_and_export_preserve_outputs_without_execution(self):
        self.run_cli('new', 'notebook', 'A notebook')
        source = self.site / 'content/notebooks/a-notebook/source.ipynb'
        notebook = json.loads(source.read_text())
        notebook['cells'][1].update({
            'source': 'raise RuntimeError("Publishing must never execute me")',
            'execution_count': 1,
            'outputs': [{'output_type': 'stream', 'name': 'stdout', 'text': 'Saved output\n'}],
        })
        source.write_text(json.dumps(notebook))
        self.run_cli('build')
        raw = (self.site / 'notebooks/a-notebook_raw.html').read_text()
        self.assertIn('Saved output', raw)
        self.assertIn('../assets/css/notebook.css', raw)
        self.assertIn('download notebook', (self.site / 'notebooks/a-notebook.html').read_text())
        self.assertTrue((self.site / 'notebooks/a-notebook.ipynb').exists())
        self.assertIn('notebooks/a-notebook.html', (self.site / 'index.html').read_text())
        before = self.snapshot()
        self.run_cli('build')
        self.assertEqual(before, self.snapshot())

    @unittest.skipUnless(importlib.util.find_spec('nbconvert'), 'nbconvert is optional')
    def test_import_jupyter_as_experiment(self):
        notebook = {
            'cells': [{'cell_type': 'markdown', 'metadata': {}, 'id': 'markdown', 'source': ['# Test\n', '$x_i$']}],
            'metadata': {}, 'nbformat': 4, 'nbformat_minor': 5,
        }
        source = self.sources / 'experiment.ipynb'
        source.write_text(json.dumps(notebook))
        self.run_cli('add', 'experiment', str(source))
        self.assertTrue((self.site / 'experiments/experiment_raw.html').exists())
        self.assertTrue((self.site / 'experiments/experiment.ipynb').exists())

    @unittest.skipUnless(importlib.util.find_spec('nbconvert'), 'nbconvert is optional')
    def test_original_notebook_command_without_optional_flags(self):
        source = self.sources / 'old workflow.ipynb'
        source.write_text(json.dumps({'cells': [], 'metadata': {}, 'nbformat': 4, 'nbformat_minor': 5}))
        subprocess.run(['bash', str(ROOT / 'convert_notebooks.sh'), str(source),
                        '--site', str(self.site)], cwd=self.sources,
                       capture_output=True, text=True, check=True)
        self.assertTrue((self.site / 'notebooks/old-workflow.html').exists())
        self.assertIn('notebooks/old-workflow.html', (self.site / 'index.html').read_text())

    def test_math_delimiters_survive_conversion(self):
        text = r'$x_i$ $$x_i^2$$ \(x_i\) \[x_i^2\]'
        self.assertIn(text, md_to_html(text))

    def create(self, kind, *args):
        with contextlib.redirect_stdout(io.StringIO()):
            write.create_main([kind, *args, '--site', str(self.site), '--no-open'])
        return sorted((self.site / 'content' / write.SECTIONS[kind]).glob('*/entry.json'))[-1].parent

    def test_create_every_kind_with_date_boilerplate_and_no_title_required(self):
        today = write.date.today().isoformat()
        for kind in write.SECTIONS:
            with self.subTest(kind=kind):
                folder = self.create(kind)
                self.assertTrue(folder.name.startswith(today + '-'))
                suffix = '.ipynb' if kind in ('notebook', 'experiment') else '.md'
                source = folder / ('source' + suffix)
                self.assertTrue(source.is_file())
                self.assertIn(today, source.read_text())
        before = self.snapshot()
        self.run_cli('build')
        self.assertEqual(before, self.snapshot(), 'Untouched boilerplate should stay unlisted')

    def test_create_multiple_drafts_in_one_day_and_optional_titles(self):
        first = self.create('thought')
        second = self.create('thought')
        self.assertNotEqual(first, second)
        self.assertTrue(second.name.endswith('-2'))
        third = self.create('book', 'A book title')
        self.assertIn('A book title', (third / 'source.md').read_text())

    def test_create_saves_and_builds_after_editor_closes(self):
        editor = self.sources / 'editor.py'
        editor.write_text('''from pathlib import Path
import sys
source = Path(sys.argv[-1])
source.write_text(source.read_text().replace('Untitled thought', 'My thought') + '\\nAn actual thought.\\n')
''')
        env = dict(os.environ, VISUAL=f'{sys.executable} {editor}')
        subprocess.run([str(ROOT / 'create'), 'thought', '--site', str(self.site)],
                       env=env, capture_output=True, text=True, check=True)
        today = write.date.today().isoformat()
        self.assertIn('My thought', (self.site / 'thoughts/index.html').read_text())
        self.assertIn('An actual thought.', (self.site / f'thoughts/{today}-thought.html').read_text())

    def test_vscode_opener_waits_and_preserves_paths_with_spaces(self):
        source = Path('/tmp/a folder/source.ipynb')
        with mock.patch.dict(os.environ, {'VISUAL': 'code'}, clear=True), mock.patch('write.subprocess.run') as run:
            write.open_draft(source)
        run.assert_called_once_with(['code', '--wait', str(source)], check=True)

    def test_photo_and_paper_forms_copy_external_files_once(self):
        for kind, suffix in [('photo', '.png'), ('paper', '.pdf')]:
            with self.subTest(kind=kind):
                folder = self.create(kind)
                external = self.sources / ('a file' + suffix)
                external.write_bytes(b'attachment')
                source = folder / 'source.md'
                source.write_text(source.read_text().replace('file: ""', 'file: ' + json.dumps(str(external))))
                before = self.snapshot()
                self.run_cli('build', '--dry-run')
                self.assertEqual(before, self.snapshot())
                self.run_cli('build')
                self.assertNotIn(str(external), source.read_text())
                external.unlink()
                self.run_cli('build')
                published = self.site / write.SECTIONS[kind] / 'assets' / folder.name
                self.assertEqual(next(published.iterdir()).read_bytes(), b'attachment')

    def test_photo_can_take_a_file_directly_and_paper_can_take_a_url(self):
        external = self.sources / 'some trees.png'
        external.write_bytes(b'photo')
        folder = self.create('photo', str(external))
        external.unlink()
        self.run_cli('build')
        self.assertTrue((self.site / f'photos/{folder.name}.html').exists())
        paper = self.create('paper', 'https://example.com/paper')
        self.run_cli('build')
        self.assertIn('https://example.com/paper', (self.site / f'papers/{paper.name}.html').read_text())

    def test_quote_and_book_can_be_completed_entirely_in_the_draft(self):
        quote = self.create('quote') / 'source.md'
        quote.write_text(quote.read_text().replace('author: ""', 'author: "A writer"') + '\nA useful quote.\n')
        book = self.create('book', 'A real book') / 'source.md'
        book.write_text(book.read_text().replace('score: ""', 'score: 8') + '\nMy reading notes.\n')
        self.run_cli('build')
        quotes = (self.site / 'quotes/index.html').read_text()
        books = (self.site / 'books/index.html').read_text()
        self.assertIn('A useful quote.', quotes)
        self.assertIn('A writer', quotes)
        self.assertIn('A real book', books)
        self.assertIn('8/10', books)
        self.assertIn('My reading notes.', books)

    @unittest.skipUnless(importlib.util.find_spec('nbconvert'), 'nbconvert is optional')
    def test_created_notebook_title_and_date_are_editable_inside_notebook(self):
        folder = self.create('notebook')
        source = folder / 'source.ipynb'
        notebook = json.loads(source.read_text())
        notebook['cells'][0]['source'] = '# A real analysis\n\nDate: 2020-02-03\n'
        source.write_text(json.dumps(notebook))
        self.run_cli('build')
        index = (self.site / 'notebooks/index.html').read_text()
        self.assertIn('A real analysis', index)
        self.assertIn('2020-02-03', index)


if __name__ == '__main__':
    unittest.main()
