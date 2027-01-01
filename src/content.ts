import type { Ink } from "./art/ink";

/** All copy, links and project data in one place. */
export const BRAND = {
  name: "bikram",
  display: "Bikram",
  native: "बिक्रम",
  studio: "Consica Labs",
  wordmark: "consica labs",
  title: "Bikram Adhikari — Co-Founder & CEO, Consica Labs",
};

export const HERO = {
  eyebrow: "Shivasatakshi, Jhapa, Nepal",
  before: "Hello, I'm",
  english: "Bikram",
  native: "बिक्रम",
  after: "Adhikari",
  line: "Co-Founder & CEO at Consica Labs — software developer, AI & robotics educator, building an EdTech, AI and hardware ecosystem from rural Nepal.",
  primary: { label: "Explore Projects", href: "#work" },
  secondary: { label: "Consica Labs", href: "https://www.consicalabs.com", external: true },
  tertiary: { label: "Get in Touch", href: "#contact" },
};

export type Category = "Web & EdTech" | "AI & Voice" | "Hardware & 3D";
export const CATEGORIES: Category[] = ["Web & EdTech", "AI & Voice", "Hardware & 3D"];

export interface Project {
  slug: string;
  name: string;
  native?: string;
  category: Category;
  ink: Ink;
  role: string;
  when?: string;
  summary: string;
  url?: string;
  tags: string[];
  note?: string;
}

/** Seven pieces of the ecosystem. The first match takes the large card. */
export const PROJECTS: Project[] = [
  {
    slug: "nebians",
    name: "NEBians",
    category: "Web & EdTech",
    ink: "red",
    role: "Creator / Lead Developer · Consica Labs",
    url: "https://nebians.consica.com.np/",
    summary:
      "A free, ad-free learning community and study library — web and Android — for Nepali students from Class 8 through Bachelor's, CEE and IOE. Ships with Neby AI, Ask PDF, syllabus libraries and Q&A forums.",
    tags: ["React", "Android", "Neby AI", "Ask PDF", "Class 8–Bachelor's"],
  },
  {
    slug: "consica",
    name: "Consica Labs & School Packages",
    category: "Web & EdTech",
    ink: "pink",
    role: "Co-Founder & CEO",
    url: "https://www.consicalabs.com",
    summary:
      "IT, software, hardware, AI and EdTech company delivering school coding, AI and robotics packages — the Explorer Pack for Classes 5–7 and the Builder Pack for Classes 8–10. Ecosystem includes Consica AI, Zeus, the Consica Study OS mobile app and a planned School Management System.",
    tags: ["Explorer Pack · 5–7", "Builder Pack · 8–10", "Consica AI", "Zeus", "Study OS", "SIMS"],
  },
  {
    slug: "sakhiya",
    name: "Sakhiya — Offline Nepali TTS",
    native: "सखिया",
    category: "AI & Voice",
    ink: "amber",
    role: "Creator / AI Engineer",
    when: "Dec 2026",
    url: "https://ai.consicalabs.com/community/?model=sakhiya",
    summary:
      "A lightweight offline Nepali text-to-speech model, engineered to run locally on mobile phones and laptops with no internet connection at all. Announced through the Nebians News Series in December 2026.",
    tags: ["PyTorch", "Unsloth fine-tuning", "Offline TTS", "On-device"],
  },
  {
    slug: "orion",
    name: "ORION — Personal AI Assistant HUD",
    category: "AI & Voice",
    ink: "blue",
    role: "Creator",
    note: "Prototype",
    summary:
      "A futuristic, constellation-themed personal AI assistant HUD inspired by J.A.R.V.I.S. — built with HTML, CSS and vanilla JavaScript, with Canvas waveform visuals and WebSocket auto-reconnect.",
    tags: ["Canvas waveforms", "WebSocket", "HUD", "Vanilla JS"],
  },
  {
    slug: "mathmotion",
    name: "MathMotion Studio",
    category: "Web & EdTech",
    ink: "green",
    role: "Creator",
    summary:
      "An interactive mathematics teaching web app with animated 2D lessons and Three.js 3D solids, aligned with Nepal's Grade 5–10 curriculum.",
    tags: ["Three.js", "Animated 2D", "Grade 5–10", "Nepal curriculum"],
  },
  {
    slug: "hardware",
    name: "Hardware, ESP32 & Robotics Prototypes",
    category: "Hardware & 3D",
    ink: "amber",
    role: "Builder & Robotics Educator",
    summary:
      "Physical computing circuits and interactive 3D Three.js simulations — including an ESP32 Bluetooth smart irrigation car with capacitive soil-moisture sensing and an L298N driver. Arduino UNO R3, MPU-6050 and YL-83 rain-sensor prototypes; a project-based robotics textbook for Classes 6–10 is in progress.",
    tags: ["ESP32", "Arduino UNO R3", "MPU-6050", "L298N", "Three.js sims"],
  },
  {
    slug: "aidpro",
    name: "AidPro",
    category: "Web & EdTech",
    ink: "red",
    role: "Creator",
    note: "Concept",
    summary:
      "An on-demand mobile service booking app connecting customers with verified local plumbers, electricians, cleaners, nurses and paramedics.",
    tags: ["Mobile", "On-demand services", "Local first"],
  },
];

export const SKILLS: { title: string; ink: Ink; items: string[] }[] = [
  { title: "Languages", ink: "blue", items: ["TypeScript", "Python", "Kotlin · native Android", "JavaScript", "HTML5 / CSS3"] },
  { title: "Frameworks & 3D", ink: "pink", items: ["React", "Next.js", "Node.js", "Framer Motion", "Three.js", "Flutter"] },
  { title: "AI & Local ML", ink: "amber", items: ["PyTorch", "Unsloth fine-tuning", "Offline TTS", "Prompt Engineering"] },
  { title: "Hardware & IoT", ink: "green", items: ["Arduino UNO R3", "ESP32", "MPU-6050", "Capacitive soil sensors", "L298N", "Breadboard prototyping"] },
  { title: "Design & Tooling", ink: "red", items: ["Material 3 Expressive", "ElevenLabs · SSML", "VS Code", "cPanel DNS & servers"] },
];

export const JOURNEY = {
  eyebrow: "02 / Journey",
  statement: "From a classroom in Jhapa to a company building for Nepal.",
  bio: [
    "I'm a self-taught software developer and builder-educator. In 2025 I stepped out of a 12+ year full-time teaching career to co-found CONSICALABS PVT. LTD. — and I've been building an EdTech, AI and hardware ecosystem from rural Nepal ever since.",
    "I still teach Robotics, AI, HTML and programming to Grade 6–10 students part-time, because the classroom and the workshop feed each other. Practical, project-based learning beats rote memorisation — every time.",
  ],
  events: [
    {
      span: "2025 — Present",
      title: "Co-Founder & CEO · CONSICALABS PVT. LTD.",
      place: "Shivasatakshi, Jhapa",
      body: "Co-founded with Nikit Hamal (CTO) and Utshav Kafle (COO). One company, one ecosystem: school packages, study platforms, offline voice AI and hardware kits.",
      ink: "red" as Ink,
    },
    {
      span: "2026",
      title: "The year of shipping",
      place: "Schools across Jhapa",
      body: "Hosted the Robotic Expo at Angelica Academy; taught hands-on HTML classes at Oasis Academy; launched NEBians and teased सखिया — Sakhiya, the offline Nepali voice model.",
      ink: "amber" as Ink,
    },
    {
      span: "Before 2025",
      title: "12+ years as a full-time educator",
      place: "Jhapa, Nepal",
      body: "A decade and more of teaching, before the transition to building full-time — now continued part-time as Robotics, AI, HTML and programming instruction for Grades 6–10.",
      ink: "blue" as Ink,
    },
  ],
};

export const CLOSING = {
  eyebrow: "03 / Say hello",
  title: "Let's build something Nepal can use.",
  primary: { label: "Get in Touch", href: "mailto:hello@consicalabs.com" },
  secondary: { label: "Consica Labs", href: "https://www.consicalabs.com", external: true },
};

export const NAV = [
  { label: "Work", href: "#work" },
  { label: "Stack", href: "#stack" },
  { label: "Journey", href: "#journey" },
  { label: "Contact", href: "#contact" },
];

export const FOOTER_LINKS = [
  { label: "Consica Labs", href: "https://www.consicalabs.com" },
  { label: "NEBians", href: "https://nebians.consica.com.np/" },
  { label: "Consica AI", href: "https://ai.consicalabs.com/" },
];

export const SEARCH = [
  ...PROJECTS.map((p) => ({ label: p.name, kind: `${p.category} · ${p.role.split("·")[0].trim()}`, href: `#${p.slug}` })),
  { label: "Technical stack", kind: "Section", href: "#stack" },
  { label: "Journey & timeline", kind: "Section", href: "#journey" },
  { label: "Get in touch", kind: "Section", href: "#contact" },
];
