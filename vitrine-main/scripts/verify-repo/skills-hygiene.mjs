import fs from 'node:fs';
import path from 'node:path';

const SKILL_MD_MAX_BYTES = 10_752;
const SKILL_MD_MAX_LINES = 180;
const SKILL_MD_MAX_CODE_LINES = 30;
const SKILL_DESC_MIN_CHARS = 150;
const SKILL_DESC_MAX_CHARS = 300;
const REF_MD_MAX_LINES = 320;
const REF_MD_MAX_BYTES = 16_384;

function countLines(text) {
  if (!text) return 0;
  return text.endsWith('\n') ? text.slice(0, -1).split('\n').length : text.split('\n').length;
}

function countFencedCodeLines(text) {
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let count = 0;

  for (const line of text.split('\n')) {
    const trimmed = line.trimStart();
    if (!inFence) {
      const open = trimmed.match(/^(`{3,}|~{3,})/);
      if (open) {
        inFence = true;
        fenceChar = open[1][0];
        fenceLen = open[1].length;
      }
      continue;
    }
    const closeRe = new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`);
    if (closeRe.test(trimmed)) {
      inFence = false;
      continue;
    }
    count += 1;
  }

  return count;
}

function extractFrontmatterDescription(text) {
  const fmMatch = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!fmMatch) return null;
  const lines = fmMatch[1].split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^description\s*:\s*(.*)$/);
    if (!match) continue;
    const rest = match[1].trim();
    if (rest === '>' || rest === '|') {
      const block = [];
      for (let j = i + 1; j < lines.length; j += 1) {
        if (lines[j].trim() === '' || /^\s+/.test(lines[j])) {
          block.push(lines[j].trim());
        } else {
          break;
        }
      }
      return block.join(rest === '>' ? ' ' : '\n').trim();
    }
    if (
      (rest.startsWith("'") && rest.endsWith("'")) ||
      (rest.startsWith('"') && rest.endsWith('"'))
    ) {
      return rest.slice(1, -1).replace(/''/g, "'").replace(/\\"/g, '"');
    }
    return rest;
  }

  return null;
}

function extractSkillAssetLinks(text) {
  const links = [];
  const re =
    /(?:(?<cross>skills\/[a-z0-9-]+\/)|(?<relCross>\.\.\/[a-z0-9-]+\/)|(?<prefix>[A-Za-z0-9_.<>-]+\/))?(?<kind>references|scripts)\/(?<file>[A-Za-z0-9_.-]+\.[A-Za-z0-9]+)/g;

  for (const match of text.matchAll(re)) {
    const { cross, relCross, prefix, kind, file } = match.groups;
    if (cross) {
      links.push({ scope: 'repo', kind, file, rel: `${cross}${kind}/${file}` });
    } else if (relCross) {
      links.push({
        scope: 'repo',
        kind,
        file,
        rel: `skills/${relCross.slice(3)}${kind}/${file}`,
      });
    } else if (!prefix || prefix === '<skill-dir>/') {
      links.push({ scope: 'skill', kind, file, rel: `${kind}/${file}` });
    }
  }

  return links;
}

export function verifySkillsHygiene({ root, diskSkills, fail }) {
  const skillsRoot = path.join(root, 'skills');

  for (const skill of diskSkills) {
    const skillDir = path.join(skillsRoot, skill);
    const skillMdPath = path.join(skillDir, 'SKILL.md');
    const skillMdRel = `skills/${skill}/SKILL.md`;
    const skillMd = fs.readFileSync(skillMdPath, 'utf8');

    const skillBytes = Buffer.byteLength(skillMd, 'utf8');
    if (skillBytes > SKILL_MD_MAX_BYTES) {
      fail(
        'skills',
        `${skillMdRel} is ${skillBytes} bytes (max ${SKILL_MD_MAX_BYTES} bytes / 10.5 KB).`,
      );
    }

    const skillLines = countLines(skillMd);
    if (skillLines > SKILL_MD_MAX_LINES) {
      fail('skills', `${skillMdRel} has ${skillLines} lines (max ${SKILL_MD_MAX_LINES}).`);
    }

    const codeLines = countFencedCodeLines(skillMd);
    if (codeLines > SKILL_MD_MAX_CODE_LINES) {
      fail(
        'skills',
        `${skillMdRel} has ${codeLines} fenced code lines (max ${SKILL_MD_MAX_CODE_LINES}).`,
      );
    }

    const description = extractFrontmatterDescription(skillMd);
    if (description === null) {
      fail('skills', `${skillMdRel} is missing frontmatter description.`);
    } else if (
      description.length < SKILL_DESC_MIN_CHARS ||
      description.length > SKILL_DESC_MAX_CHARS
    ) {
      fail(
        'skills',
        `${skillMdRel} description is ${description.length} chars (must be ${SKILL_DESC_MIN_CHARS}..${SKILL_DESC_MAX_CHARS}).`,
      );
    }

    const linkedRefs = new Set();
    const checkLinks = (docRel, text) => {
      for (const link of extractSkillAssetLinks(text)) {
        const target =
          link.scope === 'repo' ? path.join(root, link.rel) : path.join(skillDir, link.rel);
        if (!fs.existsSync(target)) {
          fail('skills', `${docRel} links to missing file "${link.rel}".`);
          continue;
        }
        if (
          link.kind === 'references' &&
          (link.scope === 'skill' || link.rel === `skills/${skill}/references/${link.file}`)
        ) {
          linkedRefs.add(link.file);
        }
      }
    };

    checkLinks(skillMdRel, skillMd);

    const refsDir = path.join(skillDir, 'references');
    if (!fs.existsSync(refsDir)) continue;

    const refFiles = fs
      .readdirSync(refsDir, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .toSorted();

    for (const refFile of refFiles) {
      const refPath = path.join(refsDir, refFile);
      const refRel = `skills/${skill}/references/${refFile}`;

      if (!refFile.endsWith('.md')) {
        fail('skills', `${refRel} must be a Markdown (.md) file.`);
        continue;
      }

      const refContent = fs.readFileSync(refPath, 'utf8');
      const refBytes = Buffer.byteLength(refContent, 'utf8');
      if (refBytes > REF_MD_MAX_BYTES) {
        fail('skills', `${refRel} is ${refBytes} bytes (max ${REF_MD_MAX_BYTES} bytes / 16 KB).`);
      }

      const refLines = countLines(refContent);
      if (refLines > REF_MD_MAX_LINES) {
        fail('skills', `${refRel} has ${refLines} lines (max ${REF_MD_MAX_LINES}).`);
      }

      checkLinks(refRel, refContent);
    }

    for (const refFile of refFiles) {
      if (!linkedRefs.has(refFile)) {
        fail(
          'skills',
          `skills/${skill}/references/${refFile} is orphaned (not linked from SKILL.md or references/*.md).`,
        );
      }
    }
  }
}
