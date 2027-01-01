/*
 * Single-file asset bridge for the shipped Shorebreak bundle.
 *
 * The application asks for its coast / palm / stone payloads over absolute
 * `/assets/...` URLs. In this reconstruction every byte of those payloads lives
 * inside the document as a data URL, so `fetch` and image loads are answered
 * locally without touching the shipped engine code at all.
 */
(() => {
  const registry = window.__SHORE_ASSETS__ || {};
  // Never let the bridge be the reason the page breaks: if a host has no
  // fetch at all, the scene cannot run regardless, so install nothing.
  const nativeFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  if (!nativeFetch || typeof window.Response !== 'function') {
    window.__shoreAssetBridge = { installed: false, reason: 'fetch or Response unavailable' };
    return;
  }

  const keyFor = (input) => {
    let raw = typeof input === 'string' ? input : (input && input.url) || '';
    if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return null;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) && !raw.startsWith('/')) {
      raw = new URL(raw, location.href).href;
    }
    try {
      const u = new URL(raw, location.href);
      return u.pathname.replace(/\/{2,}/g, '/');
    } catch { return null; }
  };

  const inflate = async (bytes) => {
    // Same capability test the shipped loader uses to choose `.bin` over
    // `.bin.gz`, so the two never disagree about what is available.
    if (typeof DecompressionStream !== 'function') {
      throw new Error('Shorebreak assets need DecompressionStream (Chrome/Edge 80+, Safari 16.4+, Firefox 113+).');
    }
    const stream = new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  };

  const dataToBytes = async (dataUrl) => new Uint8Array(await (await nativeFetch(dataUrl)).arrayBuffer());

  const resolveBytes = async (key) => {
    const hit = registry[key];
    if (hit) return await dataToBytes(hit);
    if (registry[key + '.gz']) return await inflate(await dataToBytes(registry[key + '.gz']));
    return null;
  };

  window.__shoreAssetBridge = { installed: true, entries: Object.keys(registry).length };
  window.fetch = (input, init) => {
    const key = keyFor(typeof input === 'string' || input instanceof URL ? String(input) : input);
    if (key && registry[key]) return nativeFetch(registry[key]);
    if (key && registry[key + '.gz']) {
      // Only the compressed form is stored: hand the caller the inflated bytes
      // so the shipped "no DecompressionStream" branch keeps working.
      return (async () => {
        const bytes = await resolveBytes(key);
        return new Response(bytes, { status: 200, statusText: 'OK', headers: { 'Content-Type': 'application/octet-stream' } });
      })();
    }
    return nativeFetch(input, init);
  };

  if (typeof HTMLImageElement === 'function' && 'loading' in HTMLImageElement.prototype) {
    const proto = HTMLImageElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'src');
    const setSrc = (value) => (typeof value === 'string' ? registry[keyFor(value) || ''] || value : value);
    Object.defineProperty(proto, 'src', {
      configurable: true,
      enumerable: desc && desc.enumerable,
      get() { return desc.get.call(this); },
      set(value) { desc.set.call(this, setSrc(value)); },
    });
    const setAttribute = proto.setAttribute;
    proto.setAttribute = function (name, value) {
      return setAttribute.call(this, name, name === 'src' ? setSrc(value) : value);
    };
  }
})();
