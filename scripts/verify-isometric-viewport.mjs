import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile('isometric/index.html', 'utf8');
assert.match(html, /viewport-fit=cover/, 'The page opts into the device safe area');
assert.match(html, /name="apple-mobile-web-app-capable" content="yes"/);
assert.match(html, /name="apple-mobile-web-app-status-bar-style" content="black-translucent"/);
const manifestUrl = html.match(/rel="manifest" href="([^"]+)"/)?.[1];
assert.ok(manifestUrl?.startsWith('/isometric/'));
const manifest = JSON.parse(await readFile(`public${manifestUrl}`, 'utf8'));
assert.equal(manifest.display, 'standalone');
assert.equal(manifest.start_url, '/isometric/');
assert.equal(manifest.scope, '/isometric/');
const appleIcon = html.match(/rel="apple-touch-icon" href="([^"]+)"/)?.[1];
for (const [url, size] of [[appleIcon, 180], ...manifest.icons.map(icon => [icon.src, Number.parseInt(icon.sizes, 10)])]) {
  assert.ok(url?.startsWith('/isometric/'));
  const png = await readFile(`public${url}`);
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), size);
  assert.equal(png.readUInt32BE(20), size);
}
console.log('InkClash viewport: safe-area coverage, standalone metadata and app icons passed.');
