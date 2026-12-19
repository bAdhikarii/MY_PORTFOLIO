#!/usr/bin/env node
/**
 * Deterministic repository invariant verifier for Vitrine.
 * Replaces prose rules in AGENTS.md / docs/architecture.md with fast mechanical checks:
 *  1. Scene folder structure, kebab-case slug, meta.ts contract (id, subtitle <= 75 chars,
 *     1..3 tags & non-empty prompt, existing previewPoster & previewVideo files).
 *  2. Module boundary isolation (scenes cannot cross-import scenes or pages; engine cannot
 *     import scenes or pages; intra-scene non-ui/non-index files cannot import ./ui/*).
 *  3. Interactive UI primitive enforcement (no raw <button>/<input>/<select> in src/scenes or src/pages).
 *  4. Naming conventions (kebab-case .ts, PascalCase .tsx except main.tsx & scene index.tsx)
 *     and canonical @engine/* / @app/* imports.
 *  5. File size guardrail (<= 500 non-blank code lines across src/, scripts/, worker/, tests/,
 *     and studio/ Python files, excluding *.catalog.ts and skills-registry.ts).
 *  6. Public texture folder kebab-case naming, skills hygiene/progressive-disclosure budgets,
 *     and bilingual README.md / README.zh-CN.md / skills/README.md / skills-registry / badge sync.
 *  7. Static WebGPU/TSL/WebAudio invariant check via check_webgpu.mjs.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { verifySkillsHygiene } from './verify-repo/skills-hygiene.mjs';

const ROOT = process.cwd();
const errors = [];

function fail(scope, msg) {
  errors.push(`[${scope}] ${msg}`);
}

function walkFiles(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, exts, out);
    } else if (!exts || exts.has(path.extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

function countNonBlankLines(src) {
  let count = 0;
  for (const line of src.split('\n')) {
    if (line.trim().length > 0) count += 1;
  }
  return count;
}

const KEBAB_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const KEBAB_TS_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)*\.ts$/;
const PASCAL_TSX_RE = /^[A-Z][A-Za-z0-9]*\.tsx$/;
const MAX_NON_BLANK_LINES = 500;
const MAX_SCENE_TAGS = 3;

const LEGACY_IMPORT_MAP = new Map([
  ['@engine/three/assetLoader', '@engine/three/asset-loader'],
  ['@engine/three/proceduralBump', '@engine/three/procedural-bump'],
  ['@engine/three/volumetricWater', '@engine/three/volumetric-water'],
  ['@engine/core/scene-context', '@engine/core/SceneContext'],
  ['@app/useMediaQuery', '@app/use-media-query'],
  ['@app/theme', '@app/ThemeContext'],
]);

// 1. Discover and verify every scene under src/scenes/<slug>/
const scenesRoot = path.join(ROOT, 'src/scenes');
const sceneSlugs = fs
  .readdirSync(scenesRoot, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .toSorted();

for (const slug of sceneSlugs) {
  const sceneDir = path.join(scenesRoot, slug);
  if (!KEBAB_RE.test(slug)) {
    fail('scenes', `Scene directory "${slug}" must be lowercase kebab-case.`);
  }
  const metaPath = path.join(sceneDir, 'meta.ts');
  const indexPath = path.join(sceneDir, 'index.tsx');
  if (!fs.existsSync(metaPath)) fail('scenes', `Missing ${path.relative(ROOT, metaPath)}.`);
  if (!fs.existsSync(indexPath)) fail('scenes', `Missing ${path.relative(ROOT, indexPath)}.`);
  if (!fs.existsSync(metaPath)) continue;

  const metaSrc = fs.readFileSync(metaPath, 'utf8');
  const idMatch = metaSrc.match(/\bid\s*:\s*['"]([^'"]+)['"]/);
  if (!idMatch || idMatch[1] !== slug) {
    fail('scenes', `${slug}/meta.ts id "${idMatch?.[1] ?? ''}" must match folder slug "${slug}".`);
  }

  const subMatch = metaSrc.match(/\bsubtitle\s*:\s*\n?\s*(['"])((?:\\.|(?!\1)[\s\S])*?)\1/);
  if (!subMatch) {
    fail('scenes', `${slug}/meta.ts is missing a string literal subtitle.`);
  } else {
    const subtitle = subMatch[2].replace(/\\(['"\\])/g, '$1');
    if (subtitle.length === 0 || subtitle.length > 75) {
      fail('scenes', `${slug}/meta.ts subtitle is ${subtitle.length} chars (must be 1..75).`);
    }
  }

  const tagsMatch = metaSrc.match(/\btags\s*:\s*\[([^\]]*)\]/);
  const tagItems = tagsMatch ? [...tagsMatch[1].matchAll(/(['"])(?:\\.|(?!\1)[^\\])+\1/g)] : [];
  if (tagItems.length === 0 || tagItems.length > MAX_SCENE_TAGS) {
    fail(
      'scenes',
      `${slug}/meta.ts declares ${tagItems.length} tag(s) (must be 1..${MAX_SCENE_TAGS}).`,
    );
  }

  if (!/\bprompt\s*:\s*(?:['"`])/.test(metaSrc)) {
    fail('scenes', `${slug}/meta.ts must include a concise implementation prompt.`);
  }

  if (!fs.existsSync(path.join(ROOT, 'public', 'previews', slug + '-social.jpg'))) {
    fail(
      'scenes',
      `Missing social card for ${slug}. Run node scripts/capture-previews.mjs ${slug} --social.`,
    );
  }
  for (const field of ['previewPoster', 'previewVideo']) {
    const m = metaSrc.match(new RegExp(`\\b${field}\\s*:\\s*['"]([^'"]+)['"]`));
    if (!m) {
      fail('scenes', `${slug}/meta.ts is missing ${field}.`);
      continue;
    }
    const assetRel = m[1].replace(/^\/+/, '');
    const publicPath = path.join(ROOT, 'public', assetRel);
    if (!fs.existsSync(publicPath)) {
      fail('scenes', `${slug}/meta.ts ${field} points to missing file public/${assetRel}.`);
    }
  }
}

// 2. Module boundaries, naming contract, legacy imports, size guardrails, and raw JSX controls
const TS_EXTS = new Set(['.ts', '.tsx']);
const allSrcFiles = walkFiles(path.join(ROOT, 'src'), TS_EXTS);

for (const file of allSrcFiles) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  const base = path.basename(file);
  const src = fs.readFileSync(file, 'utf8');
  const inScene = rel.startsWith('src/scenes/');

  // 2a. Strict naming contract
  if (rel.endsWith('.ts')) {
    if (!KEBAB_TS_RE.test(base)) {
      fail('naming', `${rel} must use kebab-case for .ts modules.`);
    }
  } else if (rel.endsWith('.tsx')) {
    const isAllowedLowercaseTsx =
      rel === 'src/main.tsx' || (inScene && base === 'index.tsx' && rel.split('/').length === 4);
    if (!isAllowedLowercaseTsx && !PASCAL_TSX_RE.test(base)) {
      fail('naming', `${rel} must use PascalCase for React component .tsx files.`);
    }
  }

  // 2b. File size guardrail (<= 500 non-blank code lines, excluding catalogs & skills-registry)
  const isSizeExempt = rel.endsWith('.catalog.ts') || rel === 'src/app/skills-registry.ts';
  if (!isSizeExempt) {
    const nonBlank = countNonBlankLines(src);
    if (nonBlank > MAX_NON_BLANK_LINES) {
      fail(
        'size',
        `${rel} has ${nonBlank} non-blank lines (max ${MAX_NON_BLANK_LINES}); decompose into focused modules.`,
      );
    }
  }

  // 2c. Module boundary & legacy import enforcement
  const importRe = /(?:from|import)\s*\(?['"]([^'"]+)['"]\)?/g;
  let im;
  while ((im = importRe.exec(src)) !== null) {
    const spec = im[1];

    const canonical = LEGACY_IMPORT_MAP.get(spec);
    if (canonical) {
      fail('imports', `${rel} imports legacy path "${spec}"; use "${canonical}".`);
    }

    if (rel.startsWith('src/engine/')) {
      if (
        spec.startsWith('@scenes/') ||
        spec.startsWith('@pages/') ||
        spec.includes('/scenes/') ||
        spec.includes('/pages/')
      ) {
        fail(
          'boundaries',
          `${rel} must not import "${spec}" (engine layer cannot depend on scenes/pages).`,
        );
      }
    }

    if (inScene) {
      const ownSlug = rel.split('/')[2];
      const innerRel = rel.slice(`src/scenes/${ownSlug}/`.length);
      if (spec.startsWith('@pages/') || spec.includes('/pages/')) {
        fail('boundaries', `${rel} must not import page module "${spec}".`);
      }
      const crossScene = spec.match(/(?:@scenes\/|\.\.\/)(three-[a-z0-9-]+|pixi-[a-z0-9-]+)/);
      if (crossScene && crossScene[1] !== ownSlug) {
        fail(
          'boundaries',
          `${rel} cross-imports another scene "${crossScene[1]}"; move shared code to src/engine/.`,
        );
      }
      // Unidirectional intra-scene rule: non-ui, non-index modules cannot depend on ./ui/*
      if (innerRel !== 'index.tsx' && !innerRel.startsWith('ui/')) {
        const importsOwnUi =
          (spec.startsWith('.') && /(?:^|\/)ui(?:\/|$)/.test(spec)) ||
          spec === `@scenes/${ownSlug}/ui` ||
          spec.startsWith(`@scenes/${ownSlug}/ui/`);
        if (importsOwnUi) {
          fail(
            'boundaries',
            `${rel} must not import UI module "${spec}" (non-ui scene modules cannot depend on ./ui/*).`,
          );
        }
      }
    }
  }

  // 2d. Raw interactive HTML control check in scenes and pages (enforce @ui-sdk/react)
  if ((inScene || rel.startsWith('src/pages/')) && rel.endsWith('.tsx')) {
    const rawControlRe = /<(button|input|select)(?=[\s>/])/g;
    let rc;
    while ((rc = rawControlRe.exec(src)) !== null) {
      fail(
        'ui-sdk',
        `${rel} renders raw <${rc[1]}>; use @ui-sdk/react primitives instead of ad-hoc HTML controls.`,
      );
    }
  }
}

// 2e. File size guardrail across scripts/, worker/, tests/, and studio/ Python modules
const EXTRA_SIZE_SCOPES = [
  { dir: 'scripts', exts: new Set(['.mjs']) },
  { dir: 'worker', exts: new Set(['.ts']) },
  { dir: 'tests', exts: new Set(['.ts']) },
  { dir: 'studio', exts: new Set(['.py']) },
];
for (const scope of EXTRA_SIZE_SCOPES) {
  for (const file of walkFiles(path.join(ROOT, scope.dir), scope.exts)) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    const nonBlank = countNonBlankLines(fs.readFileSync(file, 'utf8'));
    if (nonBlank > MAX_NON_BLANK_LINES) {
      fail(
        'size',
        `${rel} has ${nonBlank} non-blank lines (max ${MAX_NON_BLANK_LINES}); decompose into focused modules.`,
      );
    }
  }
}

// 2f. Enforce kebab-case directory names for public/assets/*/textures/*
const publicAssetsRoot = path.join(ROOT, 'public/assets');
if (fs.existsSync(publicAssetsRoot)) {
  for (const sceneEntry of fs.readdirSync(publicAssetsRoot, { withFileTypes: true })) {
    if (!sceneEntry.isDirectory()) continue;
    const texturesDir = path.join(publicAssetsRoot, sceneEntry.name, 'textures');
    if (!fs.existsSync(texturesDir)) continue;
    for (const texEntry of fs.readdirSync(texturesDir, { withFileTypes: true })) {
      if (!texEntry.isDirectory()) continue;
      if (!/^[a-z0-9-]+$/.test(texEntry.name)) {
        fail(
          'assets',
          `public/assets/${sceneEntry.name}/textures/${texEntry.name} must use kebab-case (/^[a-z0-9-]+$/).`,
        );
      }
    }
  }
}

// 3. Skills, Registry, Badge, and Bilingual README Synchronization
const skillsRoot = path.join(ROOT, 'skills');
const diskSkills = fs
  .readdirSync(skillsRoot, { withFileTypes: true })
  .filter((d) => d.isDirectory() && fs.existsSync(path.join(skillsRoot, d.name, 'SKILL.md')))
  .map((d) => d.name)
  .toSorted();

const registrySrc = fs.readFileSync(path.join(ROOT, 'src/app/skills-registry.ts'), 'utf8');
const registrySkills = [...registrySrc.matchAll(/\bslug\s*:\s*['"]([^'"]+)['"]/g)]
  .map((m) => m[1])
  .toSorted();

if (JSON.stringify(diskSkills) !== JSON.stringify(registrySkills)) {
  fail(
    'sync',
    `src/app/skills-registry.ts slugs [${registrySkills.join(', ')}] do not match skills/ directories [${diskSkills.join(', ')}].`,
  );
}

const badgeSvg = fs.readFileSync(path.join(ROOT, 'docs/badges/skills.svg'), 'utf8');
if (!badgeSvg.includes(`Agent Skills: ${diskSkills.length}`)) {
  fail('sync', `docs/badges/skills.svg count does not match ${diskSkills.length} skills on disk.`);
}

const skillsReadme = fs.readFileSync(path.join(ROOT, 'skills/README.md'), 'utf8');
for (const skill of diskSkills) {
  if (!skillsReadme.includes(skill)) {
    fail('sync', `skills/README.md is missing skill "${skill}".`);
  }
}

for (const readmeName of ['README.md', 'README.zh-CN.md']) {
  const content = fs.readFileSync(path.join(ROOT, readmeName), 'utf8');
  for (const slug of sceneSlugs) {
    if (!content.includes(slug)) {
      fail('sync', `${readmeName} is missing scene "${slug}".`);
    }
  }
  for (const skill of diskSkills) {
    if (!content.includes(skill)) {
      fail('sync', `${readmeName} is missing skill "${skill}".`);
    }
  }
}

verifySkillsHygiene({ root: ROOT, diskSkills, fail });

// 4. Portable WebGPU / TSL / Web Audio static checker
const webgpuCheck = spawnSync(
  process.execPath,
  [
    path.join(ROOT, 'skills/vitrine-threejs-webgpu/scripts/check_webgpu.mjs'),
    '--quiet-warnings',
    'src/scenes',
    'src/engine',
  ],
  { encoding: 'utf8' },
);
if (webgpuCheck.stdout) process.stdout.write(webgpuCheck.stdout);
if (webgpuCheck.stderr) process.stderr.write(webgpuCheck.stderr);
if (webgpuCheck.status !== 0) {
  fail('webgpu', 'check_webgpu.mjs reported error(s).');
}

if (errors.length > 0) {
  for (const err of errors) console.error(err);
  console.error(`[verify-repo] FAILED with ${errors.length} error(s).`);
  process.exit(1);
}

console.log(
  `[verify-repo] PASS — ${sceneSlugs.length} scenes, ${diskSkills.length} skills, boundaries, @ui-sdk/react, naming, size, and README sync verified.`,
);
