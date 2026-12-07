import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

class LocalFontTest(unittest.TestCase):
    def test_site_fonts_are_local(self):
        for path in (ROOT / 'index.html', ROOT / 'assets/style.css'):
            with self.subTest(path=path.name):
                content = path.read_text(encoding='utf-8')
                self.assertFalse(any(host in content for host in ('fonts.' + 'googleapis.com', 'fonts.' + 'gstatic.com')))
        self.assertIn('href="assets/fonts/fonts.css"', (ROOT / 'index.html').read_text(encoding='utf-8'))
