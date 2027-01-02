export type SkillGroup = {
  label: string;
  items: string[];
};

export const SKILL_GROUPS: SkillGroup[] = [
  {
    label: "Languages",
    items: ["TypeScript", "JavaScript", "Python", "Kotlin", "HTML5", "CSS3"],
  },
  {
    label: "Web & Apps",
    items: ["React", "Next.js", "Node.js", "Three.js", "Flutter", "Material 3", "Framer Motion"],
  },
  {
    label: "AI & Data",
    items: ["PyTorch", "Unsloth", "Prompt Engineering", "ElevenLabs"],
  },
  {
    label: "Hardware",
    items: ["Arduino", "ESP32", "MPU-6050", "L298N"],
  },
  {
    label: "Tools",
    items: ["VS Code", "cPanel"],
  },
];
