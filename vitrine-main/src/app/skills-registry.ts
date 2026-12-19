export interface SkillEntry {
  slug: string;
  role: string;
  summary: string;
  githubUrl: string;
}

export const SKILLS_INSTALL_COMMAND = 'npx skills add felixpy/vitrine';
export const SKILLS_INSTALL_PROMPT =
  'Install the 3D agent skills from https://github.com/felixpy/vitrine';
export const SKILLS_GITHUB_ROOT_URL = 'https://github.com/felixpy/vitrine/tree/main/skills';

const RAW_SKILLS: ReadonlyArray<Omit<SkillEntry, 'githubUrl'>> = [
  {
    slug: 'vitrine-director',
    role: 'Orchestrator',
    summary:
      'Clean-room ideation, capability-boundary honesty, unconstrained sourcing, and adaptive budgets.',
  },
  {
    slug: 'vitrine-blender',
    role: 'Blender 5.x',
    summary:
      'Headless Python modeling, 4-view EEVEE pre-flight, Cycles bakes, Draco GLB export, and mesh QA.',
  },
  {
    slug: 'vitrine-threejs-webgpu',
    role: 'WebGPU + TSL',
    summary:
      'TSL node materials, calibrated AgX LookDev, optical water, volumetric clouds, NPR, and physics.',
  },
  {
    slug: 'vitrine-soundscape',
    role: 'Web Audio',
    summary:
      'Procedural ambience and foley, hybrid live or external audio, IR reverb, and loudness mastering.',
  },
  {
    slug: 'vitrine-visual-qa',
    role: 'QA & Capture',
    summary:
      '0.5-second perceptual QA, ruthless subtraction, CDP audits, lens optics, and 60fps BT.709 capture.',
  },
];

export const SKILLS: readonly SkillEntry[] = RAW_SKILLS.map((skill) => ({
  ...skill,
  githubUrl: `${SKILLS_GITHUB_ROOT_URL}/${skill.slug}`,
}));
