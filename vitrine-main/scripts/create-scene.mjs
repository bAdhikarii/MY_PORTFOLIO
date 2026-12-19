#!/usr/bin/env node
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCreateSceneArgs, printUsage } from './create-scene/cli.mjs';
import { buildMetaTemplate } from './create-scene/templates-meta.mjs';
import { buildPixiTemplates } from './create-scene/templates-pixi.mjs';
import { buildThreeTemplates } from './create-scene/templates-three.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');

const parsed = parseCreateSceneArgs(process.argv.slice(2));
if (parsed.help) {
  printUsage();
  process.exit(0);
}

const { id, engine, mode, backend, preset, title, today } = parsed;
const sceneDir = resolve(rootDir, 'src/scenes', id);
if (existsSync(sceneDir)) {
  console.error(`Error: Scene directory already exists: src/scenes/${id}`);
  process.exit(1);
}

mkdirSync(resolve(sceneDir, 'config'), { recursive: true });
mkdirSync(resolve(sceneDir, 'ui'), { recursive: true });

writeFileSync(
  resolve(sceneDir, 'meta.ts'),
  buildMetaTemplate({ id, title, engine, mode, backend, preset, today }),
  'utf8',
);

const files =
  engine === 'three'
    ? buildThreeTemplates({ mode, backend, preset, title })
    : buildPixiTemplates({ mode, title });

for (const [relPath, content] of Object.entries(files)) {
  writeFileSync(resolve(sceneDir, relPath), content, 'utf8');
}

console.log(`Created scene: src/scenes/${id}/`);
console.log(`Route:         /scenes/${id}`);
console.log(
  `Engine:        ${engine} (${mode}, ${backend}${engine === 'three' && mode === 'imperative' && backend === 'webgpu' ? `, preset=${preset}` : ''})`,
);
