# K'os Mos profile site

Static page for the FFXIV character K'os Mos: a WebGL red room (photo on a depth mesh) with a seated 3D particle figure, a click-to-enter 18+ gate, one profile card with a portrait carousel, and a Links dropdown.

- `index.html` holds all page code. Scene data: `assets/room2.webp`, `assets/depth.png`, `assets/kos-points.js`.
- Fonts are self-hosted in `assets/fonts/` (Atkinson Hyperlegible, Noto Serif JP).
- `404.html` is the same room without the figure, showing just the 404 message.
- Checks: `python -m unittest discover -s tests`.
