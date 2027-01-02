import { ME } from "@/lib/site";

export type ProjectStatus = "live" | "building";

export type Project = {
  slug: string;
  title: string;
  subheading: string;
  description: string;
  image?: { src: string; width: number; height: number };
  links: { website?: string; github?: string };
  technologies: string[];
  status: ProjectStatus;
};

export const PROJECTS: Project[] = [
  {
    slug: "consica",
    title: "Consica Labs",
    subheading: "EdTech, AI and robotics",
    description:
      "School coding, AI and robotics packages, plus Consica AI, Zeus and the Study OS app.",
    links: { website: ME.website },
    technologies: ["React", "Node.js", "Kotlin", "Python", "Next.js"],
    status: "live",
  },
  {
    slug: "orion",
    title: "ORION",
    subheading: "Personal AI assistant HUD",
    description:
      "A constellation-themed assistant with Canvas waveforms and auto-reconnecting WebSockets.",
    links: { github: "https://github.com/bAdhikarii/ORION" },
    technologies: ["JavaScript", "HTML5", "CSS3"],
    status: "building",
  },
  {
    slug: "mathmotion",
    title: "MathMotion Studio",
    subheading: "Interactive maths lessons",
    description:
      "Animated 2D lessons and Three.js 3D solids mapped to Nepal's Grade 5–10 curriculum.",
    links: { github: "https://github.com/bAdhikarii/MATH_Engine" },
    technologies: ["Three.js", "React", "JavaScript"],
    status: "building",
  },
  {
    slug: "sciencestudio",
    title: "Science Studio",
    subheading: "Interactive science lessons",
    description:
      "Animated 2D lessons and Three.js 3D models mapped to Nepal's Grade 5–10 science curriculum.",
    links: { github: "https://github.com/bAdhikarii/SCIENCE_Engine" },
    technologies: ["Three.js", "React", "JavaScript"],
    status: "building",
  },
  {
    slug: "hardware",
    title: "Robotics Builds",
    subheading: "ESP32, Arduino and classroom kits",
    description:
      "A smart-irrigation car, sensor boards and Three.js circuit simulations built for teaching.",
    links: { github: ME.github },
    technologies: ["ESP32", "Arduino", "Three.js", "Python"],
    status: "building",
  },
  {
    slug: "aidpro",
    title: "AidPro",
    subheading: "Local on-demand services",
    description:
      "A concept app that connects people with verified local plumbers, electricians and nurses.",
    links: { github: ME.github },
    technologies: ["React", "Mobile", "UI/UX"],
    status: "building",
  },
  {
    slug: "block-code",
    title: "BLOCK Code",
    subheading: "Block-based coding",
    description: "A visual coding tool that turns drag-and-drop blocks into real programs.",
    links: { github: "https://github.com/bAdhikarii/BLOCK_CODE" },
    technologies: ["React", "JavaScript", "HTML5"],
    status: "building",
  },
];

export const FEATURED_PROJECTS = PROJECTS.slice(0, 2);
