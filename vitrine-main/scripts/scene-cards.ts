import { existsSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Plugin } from 'vite';
import type { SceneMeta } from '../src/app/scene-types';

function escape(text: string) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function sceneHead(
  html: string,
  meta: Pick<SceneMeta, 'id' | 'title' | 'subtitle' | 'siteName'>,
  base: string,
) {
  const root = new URL(base, 'https://felixpy.com/');
  const siteName = meta.siteName ?? 'Vitrine';
  const title = meta.title + ' — ' + siteName;
  const image = new URL('previews/' + meta.id + '-social.jpg', root).href;
  const url = new URL('scenes/' + meta.id, root).href;
  const fields: Record<string, string> = {
    description: meta.subtitle,
    'og:site_name': siteName,
    'og:title': title,
    'twitter:title': title,
    'og:description': meta.subtitle,
    'twitter:description': meta.subtitle,
    'og:image': image,
    'twitter:image': image,
    'og:url': url,
  };
  return html
    .replace(/<meta\s+(name|property)="([^"]+)"\s+content="[^"]*"\s*\/?>/g, (tag, attr, key) => {
      const value = Object.hasOwn(fields, key) ? fields[key] : undefined;
      return value ? '<meta ' + attr + '="' + key + '" content="' + escape(value) + '" />' : tag;
    })
    .replace(/<title>[^<]+<\/title>/, () =>
      [
        '<title>' + escape(title) + '</title>',
        '<meta property="og:image:alt" content="' + escape(meta.title) + '" />',
        '<meta name="twitter:image:alt" content="' + escape(meta.title) + '" />',
        '<link rel="canonical" href="' + escape(url) + '" />',
      ].join('\n    '),
    );
}

// Link unfurlers request a route once and normally never run the React application.
export function sceneCards(base: string): Plugin {
  const scenes = resolve('src/scenes');
  async function page(html: string, slug: string) {
    const file = resolve(scenes, slug, 'meta.ts');
    const source = pathToFileURL(file);
    source.searchParams.set('v', String(statSync(file).mtimeMs));
    const mod = await import(/* @vite-ignore */ source.href);
    return sceneHead(html, mod.meta ?? mod.default, base);
  }
  return {
    name: 'vitrine-scene-cards',
    enforce: 'post',
    async transformIndexHtml(html, ctx) {
      if (!ctx.server) return;
      const match = /\/scenes\/([a-z0-9-]+)\/?$/.exec(
        (ctx.originalUrl ?? ctx.path).split('?')[0] ?? '',
      );
      if (match?.[1] && existsSync(resolve(scenes, match[1], 'meta.ts')))
        return page(html, match[1]);
    },
    async generateBundle(_, bundle) {
      const index = bundle['index.html'];
      if (index?.type !== 'asset') return;
      const html = String(index.source);
      for (const slug of readdirSync(scenes)) {
        if (!existsSync(resolve(scenes, slug, 'meta.ts'))) continue;
        this.emitFile({
          type: 'asset',
          fileName: 'scenes/' + slug + '.html',
          source: await page(html, slug),
        });
      }
    },
  };
}
