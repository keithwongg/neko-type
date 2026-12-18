import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function readPngSize(filePath) {
  const buf = fs.readFileSync(filePath);
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(buf.length >= 24 && buf.subarray(0, 8).equals(sig), `${filePath} is not a valid PNG`);
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test('all 7 PWA app icon presets exist as valid PNGs with exact dimensions and no stale static manifest remains', async () => {
  assert.equal(fs.existsSync('static/manifest.webmanifest'), false, 'manifest is served dynamically by src/main.rs');
  assert.deepEqual(readPngSize('static/icons/icon-192.png'), { width: 192, height: 192 });
  assert.deepEqual(readPngSize('static/icons/icon-512.png'), { width: 512, height: 512 });
  assert.deepEqual(readPngSize('static/icons/icon-maskable-512.png'), { width: 512, height: 512 });
  assert.deepEqual(readPngSize('static/icons/apple-touch-icon.png'), { width: 180, height: 180 });
  assert.deepEqual(readPngSize('static/icons/icon-paw-dark-maskable-512.png'), { width: 512, height: 512 });

  for (const id of ['paw-dark', 'code', 'sheet', 'chat', 'spark', 'note']) {
    assert.deepEqual(readPngSize(`static/icons/icon-${id}-192.png`), { width: 192, height: 192 });
    assert.deepEqual(readPngSize(`static/icons/icon-${id}-512.png`), { width: 512, height: 512 });
  }

  // Default light & dark icons render Mochi (not the old pink paw) using #e89c52 fur
  const zlib = await import('node:zlib');
  const readPngRgb = (filePath) => {
    const buf = fs.readFileSync(filePath);
    const w = buf.readUInt32BE(16);
    const h = buf.readUInt32BE(20);
    const colorType = buf[25];
    assert.ok(colorType === 2 || colorType === 6, `expected RGB/RGBA PNG for ${filePath}`);
    const bpp = colorType === 6 ? 4 : 3;
    const chunks = [];
    for (let off = 8; off < buf.length; ) {
      const len = buf.readUInt32BE(off);
      const type = buf.toString('ascii', off + 4, off + 8);
      if (type === 'IDAT') chunks.push(buf.subarray(off + 8, off + 8 + len));
      off += 12 + len;
    }
    const raw = zlib.inflateSync(Buffer.concat(chunks));
    const stride = 1 + w * bpp;
    const px = (x, y) => {
      const i = y * stride + 1 + x * bpp;
      return `${raw[i].toString(16).padStart(2, '0')}${raw[i + 1].toString(16).padStart(2, '0')}${raw[i + 2].toString(16).padStart(2, '0')}`;
    };
    const colors = new Set();
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) colors.add(px(x, y));
    return { w, h, px, colors };
  };
  for (const [file, bg] of [
    ['static/icons/icon-192.png', 'f4ece0'],
    ['static/icons/icon-512.png', 'f4ece0'],
    ['static/icons/icon-maskable-512.png', 'f4ece0'],
    ['static/icons/apple-touch-icon.png', 'f4ece0'],
    ['static/icons/icon-paw-dark-192.png', '19130f'],
    ['static/icons/icon-paw-dark-512.png', '19130f'],
    ['static/icons/icon-paw-dark-maskable-512.png', '19130f'],
  ]) {
    const img = readPngRgb(file);
    assert.equal(img.px(0, 0), bg, `${file} corner bg should be #${bg}`);
    assert.ok(img.colors.has('e89c52'), `${file} should contain Mochi orange fur #e89c52`);
    assert.equal(img.colors.has('ff709d'), false, `${file} must not contain old pink paw #ff709d`);
  }
});

test('sw.js parses cleanly, only intercepts navigate requests, and serves /offline.html on failure', async () => {
  const src = fs.readFileSync('static/sw.js', 'utf8');
  new vm.Script(src);
  assert.ok(src.includes("mode !== 'navigate'"), 'sw.js must only intercept navigate requests');
  assert.ok(!src.includes('/api/'), 'sw.js must not cache or intercept /api/ routes');

  const listeners = new Map();
  const cached = new Map();
  const sandbox = {
    Response: class { constructor(body, init) { this.body = body; this.status = init?.status ?? 200; } },
    Request: class { constructor(url, init) { this.url = url; this.cache = init?.cache; } },
    caches: {
      async open() { return { async add(req) { cached.set(req.url, { body: '<html>offline</html>', status: 200 }); } }; },
      async keys() { return ['neko-type-offline-old', 'neko-type-offline-v1']; },
      async delete() { return true; },
      async match(url) { return cached.get(url) || null; },
    },
    fetch: async () => { throw new Error('network down'); },
    self: {
      addEventListener(type, fn) { listeners.set(type, fn); },
      skipWaiting: () => Promise.resolve(),
      clients: { claim: () => Promise.resolve() },
    },
  };
  vm.runInNewContext(src, sandbox);

  let installPromise;
  listeners.get('install')({ waitUntil(p) { installPromise = p; } });
  await installPromise;
  assert.ok(cached.has('/offline.html'), 'install must precache /offline.html');

  let responded = false;
  listeners.get('fetch')({ request: { mode: 'cors', url: '/api/profile' }, respondWith() { responded = true; } });
  assert.equal(responded, false, 'non-navigate request must pass through untouched');

  let navPromise;
  listeners.get('fetch')({ request: { mode: 'navigate', url: '/' }, respondWith(p) { navPromise = p; } });
  const res = await navPromise;
  assert.equal(res.body, '<html>offline</html>');
});

test('offline.html, index.html, styles.css, stealth.js, and app.js wire PWA metadata and offline indicator', async () => {
  const offlineHtml = fs.readFileSync('static/offline.html', 'utf8');
  assert.ok(/offline/i.test(offlineHtml), 'offline.html must explain offline status');
  assert.ok(/reload/i.test(offlineHtml), 'offline.html must offer retry/reload');
  assert.ok(offlineHtml.includes("addEventListener('online'"), 'offline.html should reload when online');

  const html = fs.readFileSync('static/index.html', 'utf8');
  assert.ok(html.includes('rel="manifest" href="/manifest.webmanifest"'), 'missing manifest link');
  assert.ok(html.includes('rel="apple-touch-icon" href="/icons/apple-touch-icon.png"'), 'missing apple-touch-icon');
  assert.ok(html.includes('name="theme-color"'), 'missing theme-color meta tag');
  assert.ok(html.includes('id="offline-banner"') && html.includes('role="status"'), 'missing #offline-banner');
  assert.ok(html.includes('id="btn-offline-retry"'), 'missing #btn-offline-retry');
  assert.ok(!html.includes('id="btn-install-pwa"'), 'should rely on browser install icon without extra button');

  const headScript = html.match(/<head>[\s\S]*?<script>([\s\S]*?)<\/script>/i);
  assert.ok(headScript, 'missing head bootstrap script');
  new vm.Script(headScript[1]);
  assert.ok(headScript[1].includes('neko_app_icon'), 'head bootstrap must read neko_app_icon');
  assert.ok(headScript[1].includes('/manifest.webmanifest?icon='), 'head bootstrap must swap manifest link');

  for (const id of ['paw', 'paw-dark', 'code', 'sheet', 'chat', 'spark', 'note']) {
    assert.ok(html.includes(`data-app-icon="${id}"`), `missing Profile app icon picker button for ${id}`);
  }
  assert.ok(html.includes('<span>Mochi</span>') && html.includes('<span>Mochi Dark</span>'), 'Profile picker should label default presets Mochi / Mochi Dark');
  assert.ok(/reinstall/i.test(html), 'Profile picker should mention reinstalling for already-installed apps');

  const css = fs.readFileSync('static/styles.css', 'utf8');
  assert.ok(css.includes('.offline-banner'), 'missing .offline-banner CSS');
  assert.ok(css.includes('.app-icon-grid') && css.includes('.app-icon-btn'), 'missing .app-icon-grid/.app-icon-btn CSS');

  const { getStealthMeta, STEALTH_SKINS } = await import(`../static/js/stealth.js?t=${Date.now()}`);
  for (const skin of STEALTH_SKINS) {
    assert.match(getStealthMeta(skin, 'speed-30', false).themeColor, /^#[0-9a-f]{6}$/i, `missing themeColor for ${skin}`);
  }
  assert.equal(getStealthMeta('excel', 'speed-30', true).themeColor, '#0b4ab8');

  const appSrc = fs.readFileSync('static/js/app.js', 'utf8');
  assert.ok(appSrc.includes("serviceWorker.register('/sw.js')"), 'app.js must register /sw.js');
  assert.ok(appSrc.includes("addEventListener('offline'"), 'app.js must listen for offline event');
  assert.ok(appSrc.includes("addEventListener('online'"), 'app.js must listen for online event');
  assert.ok(appSrc.includes('syncThemeColor'), 'app.js must sync theme-color meta tag');
  assert.ok(appSrc.includes("STORAGE_APP_ICON = 'neko_app_icon'"), 'app.js must define STORAGE_APP_ICON');
  assert.ok(appSrc.includes('applyAppIcon') && appSrc.includes('syncAppIcon'), 'app.js must wire applyAppIcon/syncAppIcon');
});
