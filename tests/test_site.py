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

    def test_favicon_is_the_kitsune_svg(self):
        icons = [a for t, a, _ in page().tags if t == 'link' and a.get('rel') == 'icon']
        self.assertEqual(len(icons), 1)
        self.assertEqual(icons[0].get('href'), 'assets/favicon.svg')
        self.assertEqual(icons[0].get('type'), 'image/svg+xml')
        svg = (ROOT / 'assets/favicon.svg').read_text(encoding='utf-8')
        self.assertIn('viewBox="0 0 32 32"', svg)
        # the kanji is outlined so it renders without a CJK font installed
        self.assertNotIn('<text', svg)

    def test_age_gate_contract(self):
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        self.assertIn("localStorage.getItem('kosmos-age-ok')==='1'", html)
        self.assertIn("localStorage.setItem('kosmos-age-ok','1')", html)
        self.assertIn("location.replace('https://www.google.com/')", html)

    def test_cut_content_stays_cut(self):
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        for gone in ('TRAITS', 'trait-tabs', 'id="xy"', 'FFXIV', '>Elsewhere<', '>Archive<'):
            self.assertNotIn(gone, html)
        self.assertEqual(len(re.findall(r'class="pane"', html)), 1)
        self.assertNotIn('class="linkgrid"', html)
        self.assertEqual(html.count('class="dd-menu"'), 1)
        self.assertIn('id="car-track"', html)

    def test_single_page_no_routes(self):
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        self.assertFalse((ROOT / 'redesign').exists())
        for gone in ('data-go', 'id="index"', "'#'+HASH", '>Profile<'):
            self.assertNotIn(gone, html)

    def test_gate_is_click_to_enter(self):
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        self.assertIn("btn.addEventListener('click',enter", html)
        for gone in ('HOLD', 'holdbtn', 'This dossier', 'Continue only', 'id="pct"'):
            self.assertNotIn(gone, html)

    def test_scramble_avoids_html_sinks(self):
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        m = re.search(r'function scramble\(el\)\{', html)
        self.assertIsNotNone(m, 'scramble() missing')
        end = html.index('\n}', m.start())
        body = html[m.start() : end + 1]
        for sink in ('innerHTML', 'outerHTML', 'insertAdjacentHTML'):
            self.assertNotIn(sink, body, sink)
        self.assertIn('replaceChildren', body)
        self.assertIn('createTextNode', body)
        self.assertNotIn('innerHTML', html)

    def test_404_is_the_room_without_the_figure(self):
        html = (ROOT / '404.html').read_text(encoding='utf-8')
        self.assertIn('<h1>404</h1>', html)
        self.assertIn("You're looking in the wrong place for me~", html)
        self.assertIn('noindex', html)
        self.assertNotIn('kos-points', html)
        self.assertFalse((ROOT / 'assets/404.js').exists())
        # served at any depth, so every local ref must be root-absolute and exist
        refs = re.findall(r"""(?:src|href)=["']([^"']+)|url\(([^)]+)\)|mkTex\('([^']+)'""", html)
        for ref in [next(x for x in r if x) for r in refs]:
            ref = ref.strip('"\'')
            if ref.startswith(('data:', 'http')):
                continue
            self.assertTrue(ref.startswith('/'), ref)
            self.assertTrue((ROOT / ref.lstrip('/')).exists(), ref)


if __name__ == '__main__':
    unittest.main()
