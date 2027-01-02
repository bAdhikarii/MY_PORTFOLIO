import consicaImg from "../assets/projects/consica.svg";
import orionImg from "../assets/projects/orion.svg";
import mathImg from "../assets/projects/math.svg";
import scienceImg from "../assets/projects/science.svg";
import roboticsImg from "../assets/projects/robotics.svg";
import aidproImg from "../assets/projects/aidpro.svg";
import blockCodeImg from "../assets/projects/block-code.svg";

export const SITE_URL = "https://badhikari.com.np";
export const EMAIL = "hello@consicalabs.com";
export const WEBSITE = "https://www.consicalabs.com";

export const PROFILE = {
  name: "Bikram Adhikari",
  handle: "bAdhikarii",
  wordmark: "BIKRAM",
  title: "Software Developer & AI Educator",
  roles: ["Software Developer", "AI & Robotics Educator", "Co-Founder & CEO at Consica Labs"],
  location: "Shivasatakshi, Jhapa, Nepal",
  timezone: "Asia/Kathmandu",
  status: "Now: building Science Engine and teaching robotics in Jhapa.",
  bio: "I'm Bikram, a software developer and AI & robotics educator from Shivasatakshi, Jhapa, Nepal. I build tools for students who have one phone and patchy internet — and I co-founded Consica Labs to bring coding, AI and robotics to schools across Nepal.",
};

export const ABOUT = [
  "I'm Bikram, a software developer and AI & robotics educator from Shivasatakshi, Jhapa, Nepal. I build tools for students who have one phone and patchy internet.",
  "I co-founded Consica Labs in 2025 with Nikit Hamal and Utshav Kafle. We bring coding, AI and robotics to schools across Nepal.",
  "We build NEBians, a free study library for Nepali students, and Sakhiya, an offline Nepali voice model. Our team also builds more AI tools at Consica Labs AI.",
  "Before 2025, I taught full-time in the classroom for more than twelve years. I am a teacher first, and I still teach Robotics, AI, HTML and programming to students in Grades 6–10 in Jhapa, Nepal.",
  "We hosted the Robotic Expo at Angelica Academy and taught HTML at Oasis Academy. Every tool I build starts with a classroom problem.",
];

export interface Project {
  slug: string;
  title: string;
  subheading: string;
  description: string;
  stack: string;
  image: string;
  status: "live" | "building";
  links: { label: string; href: string; kind: "live" | "source" | "video" }[];
}

export const PROJECTS: Project[] = [
  {
    slug: "consica",
    title: "Consica Labs",
    subheading: "EdTech, AI and robotics",
    description: "School coding, AI and robotics packages, plus Consica AI, Zeus and the Study OS app.",
    stack: "React · Node.js · Kotlin · Python · Next.js",
    image: consicaImg,
    status: "live",
    links: [{ label: "Consica Labs live site", href: WEBSITE, kind: "live" }],
  },
  {
    slug: "orion",
    title: "ORION",
    subheading: "Personal AI assistant HUD",
    description: "A constellation-themed assistant with Canvas waveforms and auto-reconnecting WebSockets.",
    stack: "JavaScript · HTML5 · CSS3",
    image: orionImg,
    status: "building",
    links: [],
  },
  {
    slug: "math-studio",
    title: "Math Studio",
    subheading: "Interactive maths lessons",
    description: "Animated 2D lessons and Three.js 3D solids mapped to Nepal's Grade 5–10 curriculum.",
    stack: "Three.js · React · JavaScript",
    image: mathImg,
    status: "building",
    links: [{ label: "Math Studio source code", href: "https://github.com/bAdhikarii/MATH_Engine", kind: "source" }],
  },
  {
    slug: "science-engine",
    title: "Science Engine",
    subheading: "Interactive science lessons",
    description: "Animated 2D lessons and Three.js 3D models mapped to Nepal's Grade 5–10 science curriculum.",
    stack: "Three.js · React · JavaScript",
    image: scienceImg,
    status: "building",
    links: [],
  },
  {
    slug: "hardware",
    title: "Robotics Builds",
    subheading: "ESP32, Arduino and classroom kits",
    description: "A smart-irrigation car, sensor boards and Three.js circuit simulations built for teaching.",
    stack: "ESP32 · Arduino · Three.js · Python",
    image: roboticsImg,
    status: "building",
    links: [{ label: "Robotics Builds source code", href: "https://github.com/bAdhikarii", kind: "source" }],
  },
  {
    slug: "aidpro",
    title: "AidPro",
    subheading: "Local on-demand services",
    description: "A concept app that connects people with verified local plumbers, electricians and nurses.",
    stack: "React · Mobile · UI/UX",
    image: aidproImg,
    status: "building",
    links: [{ label: "AidPro source code", href: "https://github.com/bAdhikarii", kind: "source" }],
  },
  {
    slug: "block-code",
    title: "BLOCK Code",
    subheading: "Block-based coding",
    description: "A visual coding tool that turns drag-and-drop blocks into real programs.",
    stack: "React · JavaScript · HTML5",
    image: blockCodeImg,
    status: "building",
    links: [],
  },
];

export interface SkillGroup {
  label: string;
  items: string[];
}

export const SKILL_GROUPS: SkillGroup[] = [
  { label: "Languages", items: ["TypeScript", "JavaScript", "Python", "Kotlin", "HTML5", "CSS3"] },
  { label: "Web & Apps", items: ["React", "Next.js", "Node.js", "Three.js", "Flutter", "Material 3", "Framer Motion"] },
  { label: "AI & Data", items: ["PyTorch", "Unsloth", "Prompt Engineering", "ElevenLabs"] },
  { label: "Hardware", items: ["Arduino", "ESP32", "MPU-6050", "L298N"] },
  { label: "Tools", items: ["VS Code", "cPanel"] },
];

export interface ExpWord {
  text: string;
  glyph?: "sparkle" | "wave" | "book";
  href?: string;
  cursor?: string;
}

export interface Experience {
  company: string;
  url?: string;
  role: string;
  location: string;
  start: string;
  end: string;
  details: string;
  /** Bold title shown in the tree timeline */
  name: string;
  /** Mono label on the right, rendered as "// label" */
  label: string;
  /** Expanded story, as inline segments with optional glyph + link */
  words: ExpWord[];
}

export const EXPERIENCE: Experience[] = [
  {
    company: "Consica Labs",
    url: WEBSITE,
    role: "Co-Founder & CEO",
    location: "Shivasatakshi, Jhapa, Nepal",
    start: "2025",
    end: "Present",
    details: "Building NEBians, Sakhiya and classroom tools for schools across Nepal.",
    name: "Co-Founder & CEO",
    label: "Consica Labs",
    words: [
      { text: "Building " },
      { text: "NEBians", glyph: "book", href: "https://nebians.consica.com.np/", cursor: "open nebians" },
      { text: ", a free study library for Nepali students, and " },
      { text: "Sakhiya", glyph: "wave", href: "https://ai.consicalabs.com/models/sakhiya", cursor: "open sakhiya" },
      { text: ", an offline Nepali voice model. Plus classroom tools for schools across Nepal." },
    ],
  },
  {
    company: "Classroom Educator",
    role: "Robotics, AI, HTML & Programming · Grades 6–10",
    location: "Jhapa, Nepal",
    start: "2012",
    end: "Present",
    details: "We hosted the Robotic Expo at Angelica Academy. Taught HTML at Oasis Academy.",
    name: "Classroom Educator",
    label: "Jhapa, Nepal",
    words: [
      { text: "Robotics, AI, HTML & Programming for Grades 6–10. Hosted the " },
      { text: "Robotic Expo", glyph: "sparkle" },
      { text: " at Angelica Academy and taught HTML at Oasis Academy." },
    ],
  },
];

export interface Achievement {
  title: string;
  period: string;
  description: string;
}

export const ACHIEVEMENTS: Achievement[] = [
  {
    title: "Co-founded Consica Labs",
    period: "2025",
    description: "Started Consica Labs with Nikit Hamal and Utshav Kafle to bring coding, AI and robotics to schools across Nepal.",
  },
  {
    title: "Robotic Expo, NEBians and Sakhiya",
    period: "2026",
    description: "We hosted the Robotic Expo at Angelica Academy, taught HTML at Oasis Academy, and released NEBians and Sakhiya.",
  },
];

export const INTERESTS = ["Software Engineering", "Offline Voice AI", "EdTech", "Robotics & Hardware"];

export const QUOTE = {
  text: "The soul becomes dyed with the color of its thoughts.",
  attribution: "Marcus Aurelius",
};

export type SocialName = "GitHub" | "LinkedIn" | "X" | "Facebook" | "Email" | "Consica Labs";

export const SOCIALS: { name: SocialName; href: string }[] = [
  { name: "GitHub", href: "https://github.com/bAdhikarii" },
  { name: "LinkedIn", href: "https://www.linkedin.com/in/badhikari-consica/" },
  { name: "X", href: "https://x.com/bikram_consica" },
  { name: "Facebook", href: "https://www.facebook.com/badhikari.consica" },
  { name: "Email", href: `mailto:${EMAIL}` },
  { name: "Consica Labs", href: WEBSITE },
];
