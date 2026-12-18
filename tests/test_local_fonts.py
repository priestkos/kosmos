import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

class LocalFontTest(unittest.TestCase):
    def test_site_fonts_are_local(self):
        for path in (ROOT / 'index.html', ROOT / 'assets/fonts/fonts.css'):
            with self.subTest(path=path.name):
                content = path.read_text(encoding='utf-8')
                self.assertFalse(any(host in content for host in ('fonts.' + 'googleapis.com', 'fonts.' + 'gstatic.com')))
        self.assertIn('href="assets/fonts/fonts.css"', (ROOT / 'index.html').read_text(encoding='utf-8'))

    def test_every_font_file_referenced_exists(self):
        import re
        css = (ROOT / 'assets/fonts/fonts.css').read_text(encoding='utf-8')
        refs = re.findall(r"url\(['\"]?(?:\./)?(files/[^'\")]+)", css)
        self.assertGreater(len(refs), 0)
        for ref in refs:
            self.assertTrue((ROOT / 'assets/fonts' / ref).is_file(), ref)
