import { readFileSync, readdirSync } from 'node:fs';
import { sceneHead } from '../scripts/scene-cards';
import { describe, it, expect } from 'vitest';

const shell = readFileSync('index.html', 'utf8');
describe('Static scene sharing cards', () => {
  it('sets both unfurlers before JS runs and preserves the app bootstrap', () => {
    const meta = { id: 'sample', title: 'Morning & "night" <demo>', subtitle: 'A <scene> & $&' };
    const html = sceneHead(shell, meta, '/vitrine/');
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain('Morning &amp; &quot;night&quot; &lt;demo&gt; — Vitrine');
    expect(html).not.toContain('og-image.png');
    expect(html.match(/A &lt;scene&gt; &amp; \$&amp;/g)).toHaveLength(3);
    expect(
      html.match(/https:\/\/felixpy\.com\/vitrine\/previews\/sample-social\.jpg/g),
    ).toHaveLength(2);
    expect(html).toContain(
      '<link rel="canonical" href="https://felixpy.com/vitrine/scenes/sample"',
    );
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('src="/src/main.tsx"');
    expect(sceneHead(shell, meta, '/')).toContain(
      'content="https://felixpy.com/previews/sample-social.jpg"',
    );
  });
  it('uses a scene’s own site name for the page and both sharing cards', () => {
    const card = sceneHead(
      shell,
      { id: 'test', siteName: 'Felix Yang', title: 'Test Flight', subtitle: 'Explore' },
      '/vitrine/',
    );
    expect(card.match(/Test Flight — Felix Yang/g)).toHaveLength(3);
    expect(card).toContain('property="og:site_name" content="Felix Yang"');
    expect(card).toContain('https://felixpy.com/vitrine/scenes/test');
  });
  it('gives every route a distinct 1200 by 630 JPEG', () => {
    const pictures = new Set<string>();
    for (const dir of readdirSync('src/scenes', { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      const bytes = readFileSync('public/previews/' + dir.name + '-social.jpg');
      expect(bytes.readUInt16BE()).toBe(0xffd8);
      const offset = bytes.indexOf(Buffer.from([0xff, 0xc0]));
      expect(offset).toBeGreaterThan(0);
      expect(bytes.readUInt16BE(offset + 5)).toBe(630);
      expect(bytes.readUInt16BE(offset + 7)).toBe(1200);
      const data = bytes.toString('base64');
      expect(pictures.has(data)).toBe(false);
      pictures.add(data);
    }
    expect(pictures.size).toBeGreaterThan(0);
  });
});
