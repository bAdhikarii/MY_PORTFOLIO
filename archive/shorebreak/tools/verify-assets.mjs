// Verifies the hand-written asset layer of the reconstruction: registry
// completeness, byte lengths, the gzip-only fallback and image URL remapping.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const dist = fs.readFileSync(path.join(ROOT,'dist/index.html'), 'utf8');
const grab = (marker) => {
  const i = dist.indexOf(marker);
  const open = dist.lastIndexOf('<script', i);
  return dist.slice(dist.indexOf('>', open) + 1, dist.indexOf('</script>', open));
};

// --- browser surface the shim touches -------------------------------------
const proto = Object.create(Object.prototype);
proto.loading = '';
let store = new WeakMap();
Object.defineProperty(proto, 'src', {
  configurable: true,
  get() { return store.get(this) ?? ''; },
  set(v) { store.set(this, v); },
});
function FakeImage() {}
FakeImage.prototype = proto;
proto.constructor = FakeImage;
proto.setAttribute = function (n, v) { if (n === 'src') this.src = v; };

const win = { location: { href: 'https://shore.test/' } };
win.HTMLImageElement = FakeImage;
globalThis.location = win.location;
globalThis.HTMLImageElement = FakeImage;

const native = async (u) => {
  const s = String(u);
  if (!s.startsWith('data:')) return { ok: false, status: 404 };
  const b = Buffer.from(s.slice(s.indexOf(';base64,') + 8), 'base64');
  return { ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) };
};
win.fetch = native;
win.Response = Response;
globalThis.window = win;

// Run the shipped registry + shim exactly as embedded in the document.
const context = new Function('window', 'location', 'HTMLImageElement', 'DecompressionStream', 'Response',
  grab('window.__SHORE_ASSETS__=') + '\n' + grab('Single-file asset bridge'));
context(win, win.location, FakeImage, globalThis.DecompressionStream, globalThis.Response);

const registry = win.__SHORE_ASSETS__;
const fetchPatched = win.fetch;
if (fetchPatched === native) throw new Error('shim did not install the fetch patch');

// --- every URL the shipped engine asks for --------------------------------
const V = path.join(ROOT,'vendor/shore/assets/') + '/';
const manifest = JSON.parse(fs.readFileSync(V + 'palms-r6/manifest.json', 'utf8'));
const expected = new Map();
for (const e of manifest) {
  expected.set('/assets/palms-r6/' + e.file, zlib.gunzipSync(fs.readFileSync(V + 'palms-r6/' + e.file + '.gz')).length);
  expected.set('/assets/palms-r6/' + e.file + '.gz', fs.statSync(V + 'palms-r6/' + e.file + '.gz').size);
}
const sets = {
  'palms-r6': ['bark-diff.webp', 'bark-normal.webp', 'bark-rough.webp', 'manifest.json'],
  'coast-r8': ['rock-diff.webp', 'rock-normal-rough.webp', 'rock-height.jpg', 'sand-diff.webp',
    'sand-normal-rough.webp', 'sand-height.jpg', 'swash.mp3', 'churn.mp3'],
  'stone-r6': ['stone-diff.webp', 'stone-normal.webp', 'stone-rough.webp'],
};
for (const [dir, files] of Object.entries(sets))
  for (const f of files) expected.set(`/assets/${dir}/${f}`, fs.statSync(V + dir + '/' + f).size);

let ok = 0; const wrong = []; const missing = [];
for (const [url, size] of expected) {
  if (!registry[url] && !registry[url + '.gz']) { missing.push(url); continue; }
  const res = await fetchPatched(url);
  if (!res.ok) { wrong.push(url + ' -> not ok'); continue; }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length !== size) wrong.push(`${url} ${buf.length} != ${size}`); else ok++;
}

// --- image remapping ------------------------------------------------------
const abs = new FakeImage(); abs.src = '/assets/coast-r8/rock-diff.webp';
const rel = new FakeImage(); rel.src = 'assets/stone-r6/stone-normal.webp';
const attr = new FakeImage(); attr.setAttribute('src', '/assets/palms-r6/bark-rough.webp');
const query = new FakeImage(); query.src = '/assets/coast-r8/sand-height.jpg?v=2';
const unknown = new FakeImage(); unknown.src = '/assets/not-captured.png';
const external = new FakeImage(); external.src = 'https://example.com/a.png';

// --- dedupe check ---------------------------------------------------------
const bytes = async (u) => Buffer.from(await (await fetchPatched(u)).arrayBuffer());
const a = await bytes('/assets/palms-r6/palm-44-0-trunk.bin.gz');
const b = await bytes('/assets/palms-r6/palm-44-2-trunk.bin.gz');
const c = await bytes('/assets/palms-r6/palm-288-0-trunk.bin.gz');
const d = await bytes('/assets/palms-r6/palm-288-2-trunk.bin.gz');

console.log(JSON.stringify({
  registryEntries: Object.keys(registry).length,
  uniqueDataUrls: new Set(Object.values(registry)).size,
  urlsTested: expected.size,
  byteLengthExact: ok,
  wrong,
  missing,
  imageAbsolute: abs.src.startsWith('data:image/webp'),
  imageRelative: rel.src.startsWith('data:image/webp'),
  imageSetAttribute: attr.src.startsWith('data:image/webp'),
  imageWithQuery: query.src.startsWith('data:image/jpeg'),
  unknownLeftAlone: unknown.src === '/assets/not-captured.png',
  externalLeftAlone: external.src === 'https://example.com/a.png',
  trunkDedupe: a.equals(b) && c.equals(d) && a.length !== c.length,
  aliasesShareBlob: registry['/assets/palms-r6/palm-44-0-trunk.bin.gz'] === registry['/assets/palms-r6/palm-44-2-trunk.bin.gz'],
}, null, 1));
