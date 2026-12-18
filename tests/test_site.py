"""Static checks on index.html. Run: python3 -m unittest discover -s tests"""
import re
import unittest
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags = []  # (tag, attrs, parent gallery-tile attrs or None)
        self.tile = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if 'gallery-tile' in (a.get('class') or '').split():
            self.tile = a
        self.tags.append((tag, a, self.tile))


def page():
    p = Page()
    p.feed((ROOT / 'index.html').read_text(encoding='utf-8'))
    return p


class SiteTest(unittest.TestCase):
    def test_portraits_point_at_existing_images(self):
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        m = re.search(r"const SHOTS=\[([\d,\s]+)\]", html)
        self.assertTrue(m, 'SHOTS list missing')
        shots = [int(n) for n in m.group(1).split(',') if n.strip()]
        self.assertGreater(len(shots), 0)
        self.assertIn("const IMG='assets/images/'", html)
        for n in shots:
            self.assertTrue((ROOT / f'assets/images/{n}.jpg').is_file(), n)
            self.assertTrue((ROOT / f'assets/images/thumbs/{n}.webp').is_file(), n)

    def test_scene_assets_exist(self):
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        refs = set(re.findall(r"assets/[\w./-]+\.(?:webp|png|js|css)", html))
        for need in ('assets/room2.webp', 'assets/depth.png', 'assets/kos-points.js', 'assets/fonts/fonts.css'):
            self.assertIn(need, refs)
        for ref in refs:
            self.assertTrue((ROOT / ref).is_file(), ref)

    def test_age_gate_contract(self):
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        self.assertIn("localStorage.getItem('kosmos-age-ok')==='1'", html)
        self.assertIn("localStorage.setItem('kosmos-age-ok','1')", html)
        self.assertIn("location.replace('https://www.google.com/')", html)

    def test_cut_content_stays_cut(self):
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        for gone in ('TRAITS', 'trait-tabs', 'id="xy"', 'FFXIV', '>Elsewhere<', '>Archive<', 'data-go="2"'):
            self.assertNotIn(gone, html)
        self.assertEqual(len(re.findall(r'class="pane"', html)), 1)
        self.assertNotIn('class="linkgrid"', html)
        self.assertEqual(html.count('class="dd-menu"'), 1)
        self.assertIn('id="car-track"', html)

    def test_archived_v1_assets_resolve(self):
        p = ROOT / 'redesign/v1-panels/index.html'
        html = p.read_text(encoding='utf-8')
        self.assertIn('noindex', html)
        for ref in re.findall(r"\.\./\.\./assets/[\w./-]*", html):
            self.assertTrue((p.parent / ref).resolve().exists(), ref)

    def test_404_page_loads_game_from_external_script(self):
        html = (ROOT / '404.html').read_text(encoding='utf-8')
        self.assertRegex(html, r'<script\s+src="/assets/404\.js"\s*>\s*</script>')
        self.assertFalse(re.search(r'<script>(?!\s*src)', html), 'unexpected inline <script> block')
        for m in re.finditer(r'<(?:script|link|img)\s[^>]*\b(?:src|href)="([^"]+)"', html, re.I):
            ref = m.group(1)
            if ref.startswith(('/', '#', 'mailto:', 'tel:')):
                continue
            if ref.startswith(('http://', 'https://', 'data:')):
                continue
            self.fail(f'404.html must not use relative asset refs (found {ref!r})')
        game = (ROOT / 'assets/404.js').read_text(encoding='utf-8')
        self.assertIn('requestAnimationFrame(frame)', game)


if __name__ == '__main__':
    unittest.main()
