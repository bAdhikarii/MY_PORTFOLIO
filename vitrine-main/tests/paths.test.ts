import { withBaseUrl } from '@app/paths';
import { afterEach, describe, expect, it, vi } from 'vitest';

describe('withBaseUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns empty and external URLs unchanged', () => {
    vi.stubEnv('BASE_URL', '/vitrine/');

    expect(withBaseUrl('')).toBe('');
    expect(withBaseUrl('https://cdn.example.com/model.glb')).toBe(
      'https://cdn.example.com/model.glb',
    );
    expect(withBaseUrl('http://localhost:8787/assets/a.png')).toBe(
      'http://localhost:8787/assets/a.png',
    );
    expect(withBaseUrl('//cdn.example.com/a.webp')).toBe('//cdn.example.com/a.webp');
    expect(withBaseUrl('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
    expect(withBaseUrl('blob:https://felixpy.com/1234')).toBe('blob:https://felixpy.com/1234');
  });

  it('resolves relative and absolute paths under root base "/" and empty BASE_URL', () => {
    vi.stubEnv('BASE_URL', '/');
    vi.stubEnv('VITE_ASSET_ORIGIN', '');

    expect(withBaseUrl('/assets/scene/model.glb')).toBe('/assets/scene/model.glb');
    expect(withBaseUrl('assets/scene/model.glb')).toBe('/assets/scene/model.glb');
    expect(withBaseUrl('/previews/demo.webp?v=2')).toBe('/previews/demo.webp?v=2');
    expect(withBaseUrl('/draco/')).toBe('/draco/');

    vi.stubEnv('BASE_URL', '');
    expect(withBaseUrl('assets/scene/model.glb')).toBe('/assets/scene/model.glb');
  });

  it('prefixes subpath base regardless of trailing slash', () => {
    vi.stubEnv('VITE_ASSET_ORIGIN', '');

    vi.stubEnv('BASE_URL', '/vitrine/');
    expect(withBaseUrl('/assets/model.glb')).toBe('/vitrine/assets/model.glb');
    expect(withBaseUrl('assets/model.glb')).toBe('/vitrine/assets/model.glb');
    expect(withBaseUrl('/draco/draco_decoder.wasm')).toBe('/vitrine/draco/draco_decoder.wasm');

    vi.stubEnv('BASE_URL', '/vitrine');
    expect(withBaseUrl('/assets/model.glb')).toBe('/vitrine/assets/model.glb');
    expect(withBaseUrl('previews/demo.mp4')).toBe('/vitrine/previews/demo.mp4');
  });

  it('does not double-prefix paths that already include the base path', () => {
    vi.stubEnv('BASE_URL', '/vitrine/');
    vi.stubEnv('VITE_ASSET_ORIGIN', '');

    expect(withBaseUrl('/vitrine/assets/model.glb')).toBe('/vitrine/assets/model.glb');
    expect(withBaseUrl('/vitrine')).toBe('/vitrine');
    expect(withBaseUrl('/vitrine/')).toBe('/vitrine/');
  });

  it('routes direct CDN asset paths through VITE_ASSET_ORIGIN when configured', () => {
    vi.stubEnv('BASE_URL', '/vitrine/');
    vi.stubEnv('VITE_ASSET_ORIGIN', 'https://vitrine.felixpy.com///');

    expect(withBaseUrl('/assets/three-cirrus-flight/cirrus.glb')).toBe(
      'https://vitrine.felixpy.com/vitrine/assets/three-cirrus-flight/cirrus.glb',
    );
    expect(withBaseUrl('previews/three-cirrus-flight.webp')).toBe(
      'https://vitrine.felixpy.com/vitrine/previews/three-cirrus-flight.webp',
    );
    // Non-CDN routes stay relative to the app host.
    expect(withBaseUrl('/scenes/three-cirrus-flight')).toBe('/vitrine/scenes/three-cirrus-flight');
  });
});
