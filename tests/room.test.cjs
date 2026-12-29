// Run with node tests/room.test.cjs. Exercise the shipped callbacks without a GPU.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

function load(page, webgl = true) {
  const read = path => readFileSync(join(__dirname, '..', path), 'utf8');
  const html = read(page);
  let script = read('assets/main.js');
  if (page === '404.html') {
    const open = '<script>';
    const close = '</script>';
    const start = html.indexOf(open);
    assert.notEqual(start, -1, 'opening <script> tag not found');
    const contentStart = start + open.length;
    const end = html.indexOf(close, contentStart);
    assert.notEqual(end, -1, 'closing </script> tag not found');
    script = html.slice(contentStart, end);
  }
  const frames = [], images = [], nodes = new Map(), keys = [];
  let draws = 0;
  const gl = new Proxy({getParameter: () => 4, drawElements: () => draws++}, {
    get: (obj, key) => obj[key] ?? (() => ({}))
  });
  function element() {
    const flags = new Set();
    return {style: {}, children: [], attrs: {}, events: {},
      appendChild(child) { this.children.push(child); },
      setAttribute(key, val) { this.attrs[key] = String(val); },
      focus() { document.activeElement = this; }, querySelector: () => null,
      getContext: () => webgl ? gl : null,
      addEventListener(key, fn) { this.events[key] = fn; },
      classList: {add: key => flags.add(key), remove: key => flags.delete(key), contains: key => flags.has(key)}
    };
  }
  function get(key) {
    if (!nodes.has(key)) nodes.set(key, element());
    return nodes.get(key);
  }
  const document = {documentElement: element(), querySelector: get, createElement: element, addEventListener() {}};
  vm.runInNewContext(script, {document, window: {}, location: {hash: ''}, performance: {now: () => 0},
    innerHeight: 600, innerWidth: 800, devicePixelRatio: 1, matchMedia: () => ({matches: true}),
    Image: class { constructor() { images.push(this); } }, setInterval() {},
    addEventListener(key, fn) { if (key === 'keydown') keys.push(fn); },
    requestAnimationFrame: fn => frames.push(fn)
  }, {timeout: 3000});
  return {get, document, keys, frames, draws: () => draws, textures: images.filter(im => im.onload),
    fallback: () => document.documentElement.classList.contains('no-gl')};
}

for (const move of ['stay', 'next', 'prev']) {
  test(`lightbox: restore visible portrait focus after ${move}`, () => {
    const {get, document, keys} = load('index.html');
    const thumbs = get('#car-track').children;
    thumbs[0].focus();
    thumbs[0].events.click();
    assert.equal(document.activeElement, get('#lb-x'));
    if (move !== 'stay') get('#lb-' + move).onclick();
    if (move === 'prev') keys.forEach(fn => fn({key: 'Escape'}));
    else get('#lb-x').onclick();
    assert.equal(document.activeElement.attrs['aria-hidden'], 'false');
    assert.equal(document.activeElement.tabIndex, 0);
    assert.equal(document.activeElement, thumbs[move === 'prev' ? thumbs.length - 1 : Number(move === 'next')]);
  });
}

for (const page of ['index.html', '404.html']) {
  test(`${page}: WebGL unavailable or both textures ready`, () => {
    assert.ok(load(page, false).fallback());
    const room = load(page);
    assert.equal(room.textures.length, 2);
    room.textures.forEach(im => im.onload());
    room.frames.shift()(16);
    assert.equal(room.draws(), 1);
    assert.equal(room.fallback(), false);
  });
  for (const failed of ['depth.png', 'room2.webp']) {
    test(`${page}: ${failed} failure selects static fallback and stops rendering`, () => {
      const room = load(page);
      const image = room.textures.find(im => im.src.endsWith(failed));
      assert.ok(image);
      image.onerror?.();
      room.textures.find(im => im !== image).onload();
      room.frames.shift()?.(16);
      assert.equal(room.fallback(), true);
      assert.equal(room.draws(), 0);
      assert.equal(room.frames.length, 0);
    });
  }
}
