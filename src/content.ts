import type { Ink } from "./art/ink";

/** All copy, links and project data in one place. */
export const BRAND = {
  name: "bikram",
  display: "Bikram",
  native: "बिक्रम",
  surname: "Adhikari",
  full: "Bikram Adhikari",
  studio: "Consica Labs",
  role: "Software developer · AI & robotics educator",
  title: "Bikram Adhikari — Software developer & AI educator",
};

export const CONTACT = {
  email: "hello@consicalabs.com",
  github: "https://github.com/bAdhikarii",
  location: "Shivasatakshi, Jhapa, Nepal",
};

export const SOCIALS = [
  { label: "GitHub", href: CONTACT.github },
  { label: "Email", href: `mailto:${CONTACT.email}` },
  { label: "Consica Labs", href: "https://www.consicalabs.com" },
];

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
  /** Where the work happened — my own build, the classroom, or the company. */
  where?: string;
  when?: string;
  summary: string;
  url?: string;
  tags: string[];
  note?: string;
}

/** Things I have designed, built and shipped. The first match takes the large card. */
export const PROJECTS: Project[] = [
  {
    slug: "nebians",
    name: "NEBians",
    category: "Web & EdTech",
    ink: "red",
    role: "Creator & lead developer",
    where: "Side project, now live",
    url: "https://nebians.consica.com.np/",
    summary:
      "A free, ad-free study library for Nepali students from Class 8 through Bachelor's, CEE and IOE — web and Android. I built the syllabus libraries, Neby AI and Ask PDF so a student with one phone has what a coaching centre charges for.",
    tags: ["React", "Android", "Neby AI", "Ask PDF", "Class 8–Bachelor's"],
  },
  {
    slug: "consica",
    name: "Consica Labs",
    category: "Web & EdTech",
    ink: "pink",
    role: "Co-founder · product & engineering",
    where: "The company I started",
    url: "https://www.consicalabs.com",
    summary:
      "Co-founded in 2025 with Nikit Hamal and Utshav Kafle out of a classroom in Jhapa. School coding, AI and robotics packages — the Explorer Pack for Classes 5–7 and the Builder Pack for Classes 8–10 — plus Consica AI, Zeus and the Study OS app. I write most of the software and the curriculum it ships with.",
    tags: ["Explorer Pack · 5–7", "Builder Pack · 8–10", "Consica AI", "Zeus", "Study OS"],
  },
  {
    slug: "sakhiya",
    name: "Sakhiya — Offline Nepali TTS",
    native: "सखिया",
    category: "AI & Voice",
    ink: "amber",
    role: "Creator · fine-tuning & on-device packaging",
    where: "Personal research",
    when: "Dec 2026",
    url: "https://ai.consicalabs.com/community/?model=sakhiya",
    summary:
      "A lightweight Nepali text-to-speech model that runs entirely on the phone or laptop in front of it — no internet, no API bill. Built because half the classrooms I teach in have neither, and a voice that speaks Nepali is the fastest way to reach a student who can't read well yet.",
    tags: ["PyTorch", "Unsloth fine-tuning", "Offline TTS", "On-device"],
  },
  {
    slug: "orion",
    name: "ORION — Personal AI Assistant HUD",
    category: "AI & Voice",
    ink: "blue",
    role: "Weekend build",
    where: "Personal project",
    note: "Prototype",
    summary:
      "A constellation-themed assistant interface I built after J.A.R.V.I.S. — plain HTML, CSS and vanilla JavaScript, with Canvas waveform visuals and WebSocket auto-reconnect. No framework on purpose: it runs anywhere a school laptop runs.",
    tags: ["Canvas waveforms", "WebSocket", "HUD", "Vanilla JS"],
  },
  {
    slug: "mathmotion",
    name: "MathMotion Studio",
    category: "Web & EdTech",
    ink: "green",
    role: "Creator · code & curriculum",
    where: "Written for my own students",
    summary:
      "An interactive maths teaching app with animated 2D lessons and Three.js 3D solids, mapped to Nepal's Grade 5–10 curriculum. It exists because I couldn't find a single resource that showed a cylinder the way my students needed to see it.",
    tags: ["Three.js", "Animated 2D", "Grade 5–10", "Nepal curriculum"],
  },
  {
    slug: "hardware",
    name: "ESP32, Arduino & Robotics Builds",
    category: "Hardware & 3D",
    ink: "amber",
    role: "Self-taught · solder, code & classroom kits",
    where: "Workbench & classroom",
    summary:
      "Physical computing I build to teach with: an ESP32 Bluetooth smart-irrigation car with capacitive soil-moisture sensing and an L298N driver, Arduino UNO R3 boards with MPU-6050 and YL-83 rain sensors, and interactive Three.js simulations so students can run the circuit before they burn the component. A project-based robotics textbook for Classes 6–10 is in progress.",
    tags: ["ESP32", "Arduino UNO R3", "MPU-6050", "L298N", "Three.js sims"],
  },
  {
    slug: "aidpro",
    name: "AidPro",
    category: "Web & EdTech",
    ink: "red",
    role: "Concept · UX & architecture",
    where: "Concept",
    note: "Concept",
    summary:
      "An on-demand service app connecting customers with verified local plumbers, electricians, cleaners, nurses and paramedics — sketched for the towns near me, where the tradesperson you need is known by name and there is no app for that yet.",
    tags: ["Mobile", "On-demand services", "Local first"],
  },
];

export const ABOUT = {
  eyebrow: "03 / About",
  title: "I write the software, and I still teach in the room it's for.",
  body: [
    "I'm Bikram Adhikari — a software developer and robotics educator from Shivasatakshi, Jhapa. I taught full-time for more than twelve years, then left the salaried classroom in 2025 to build. I still teach Robotics, AI, HTML and programming to Grade 6–10 students part-time, because the room keeps me honest about what actually works.",
    "Almost everything here is for Nepali students: a free study library, an offline Nepali voice model, maths animations that run on a school laptop, hardware kits that survive a classroom. I'm self-taught, so I build for the constraints I grew up with — one phone, patchy internet, no lab, no licence fee.",
  ],
  status: "Open to teaching, collaborations & select builds",
  chips: ["React & TypeScript", "PyTorch & fine-tuning", "ESP32 & Arduino", "Three.js", "Kotlin / Android", "Curriculum design"],
  stats: [
    { value: "12+", label: "years teaching" },
    { value: String(PROJECTS.length), label: "things built & shipped" },
    { value: "6–10", label: "grades I still teach" },
    { value: "2025", label: "year I started building" },
  ],
};

export const SKILLS: { title: string; ink: Ink; items: string[] }[] = [
  { title: "Languages", ink: "blue", items: ["TypeScript", "Python", "Kotlin · native Android", "JavaScript", "HTML5 / CSS3"] },
  { title: "Frameworks & 3D", ink: "pink", items: ["React", "Next.js", "Node.js", "Framer Motion", "Three.js", "Flutter"] },
  { title: "AI & Local ML", ink: "amber", items: ["PyTorch", "Unsloth fine-tuning", "Offline TTS", "Prompt Engineering"] },
  { title: "Hardware & IoT", ink: "green", items: ["Arduino UNO R3", "ESP32", "MPU-6050", "Capacitive soil sensors", "L298N", "Breadboard prototyping"] },
  { title: "Design & Tooling", ink: "red", items: ["Material 3 Expressive", "ElevenLabs · SSML", "VS Code", "cPanel DNS & servers"] },
];

export const JOURNEY = {
  eyebrow: "05 / Timeline",
  title: "How I got here",
  statement: "Twelve years of classrooms, then the workbench.",
  note: "The classroom and the workshop feed each other — practical, project-based learning beats rote memorisation every time.",
  events: [
    {
      span: "2025 — Present",
      title: "Co-founder & CEO, Consica Labs",
      place: "Shivasatakshi, Jhapa",
      body: "Co-founded with Nikit Hamal (CTO) and Utshav Kafle (COO). School packages, study platforms, offline voice AI and hardware kits — and I still write a lot of the code myself.",
      ink: "red" as Ink,
    },
    {
      span: "2026",
      title: "The year I shipped",
      place: "Schools across Jhapa",
      body: "Hosted the Robotic Expo at Angelica Academy, taught hands-on HTML classes at Oasis Academy, launched NEBians, and released सखिया — Sakhiya, the offline Nepali voice model.",
      ink: "amber" as Ink,
    },
    {
      span: "Before 2025",
      title: "12+ years as a full-time educator",
      place: "Jhapa, Nepal",
      body: "A decade and more of teaching before the switch to building full-time. Continued part-time as Robotics, AI, HTML and programming instruction for Grades 6–10.",
      ink: "blue" as Ink,
    },
  ],
};

export const CLOSING = {
  eyebrow: "06 / Say hello",
  title: "Let's build something Nepal can use.",
  hook: "You made it down to the water — which usually means something here is worth a conversation.",
  sub: `Shivasatakshi, Jhapa, Nepal — teaching, building, and open to good problems.`,
  primary: { label: "Email me", href: `mailto:${CONTACT.email}` },
  secondary: { label: "See my code on GitHub", href: CONTACT.github, external: true },
};

/* ------------------------------------------------------------------ *
 * Notebook
 *
 * One note per project I actually built. Concept-stage work is excluded:
 * a note is something that happened, not something imagined.
 *
 * `dek` and `body` are NOT written here. They are cut out of each project's
 * own `summary` above by the two helpers below, so a note can only ever say
 * what the card already says, and editing a card updates its note. `ask` is
 * the only authored sentence per note, and it is a question - the answer is
 * the text underneath it.
 *
 * >>> `write` is your slot. Paste real paragraphs there and the note shows
 * >>> them instead of the card text. Nothing is invented until you do.
 * <<<
 * ------------------------------------------------------------------ */

/* A sentence ends at . ! or ? only when whitespace follows, which is what keeps
   "Three.js", "HTML5", "Class 8–Bachelor's" and "J.A.R.V.I.S." in one piece: a
   split on every period would cut all three of those in half mid-word. */
const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).map((t) => t.trim()).filter(Boolean);

/** First sentence, whole. */
const lead = (text: string) => sentences(text)[0] ?? text;

/** Everything after the first sentence, in two blocks. The lead is already the
   note's dek, so the body that opens underneath it must not say it a second time. */
const rest = (text: string) => {
  const at = sentences(text).slice(1);
  const half = Math.ceil(at.length / 2);
  return [at.slice(0, half).join(" "), at.slice(half).join(" ")].filter((t) => t.length > 0);
};

/** The question each note answers. Nothing here asserts - the card below it does. */
const ASK: Record<string, string> = {
  nebians: "What does a student with one phone actually need?",
  consica: "What does a studio started in a classroom end up shipping?",
  sakhiya: "Why build a voice that never goes online?",
  orion: "Why write an assistant with no framework at all?",
  mathmotion: "How do you show a cylinder to a class that has never seen one?",
  hardware: "What has to survive a classroom without a lab?",
};

export interface Note {
  slug: string;
  project: string;
  category: Category;
  ink: Ink;
  url?: string;
  tags: string[];
  ask: string;
  dek: string;
  body: string[];
  write: string[];
}

export const NOTES: Note[] = PROJECTS
  .filter((p) => p.note !== "Concept")
  .map((p) => ({
    slug: p.slug,
    project: p.name,
    category: p.category,
    ink: p.ink,
    url: p.url,
    tags: p.tags.slice(0, 3),
    ask: ASK[p.slug] ?? p.name,
    dek: lead(p.summary),
    body: rest(p.summary),
    write: [],
  }));

export const NOTEBOOK = {
  eyebrow: "02 / Notebook",
  title: "Notes from building them",
  aside: `${NOTES.length} notes · cut from the work above`,
};

/** Snapshot, not live: this page builds to one static file.
 *  Counted from the public GitHub graph for calendar year 2026, read from the
 *  API on 1 Jan 2027. Bump it when the site is next rebuilt, or it lies politely. */
export const GITHUB = {
  handle: "bAdhikarii",
  year: "2026",
  contributions: 1607,
  commits: 208,
  pullRequests: 33,
  asOf: "1 Jan 2027",
};

export const NAV = [
  { label: "Work", href: "#work" },
  { label: "Notebook", href: "#notebook" },
  { label: "About", href: "#about" },
  { label: "Stack", href: "#stack" },
  { label: "Contact", href: "#contact" },
];

export const SEARCH = [
  ...PROJECTS.map((p) => ({ label: p.name, kind: `${p.category} · ${p.role.split("·")[0].trim()}`, href: `#${p.slug}` })),
  { label: "About me", kind: "Section", href: "#about" },
  { label: "Notebook", kind: "Section", href: "#notebook" },
  { label: "Tools & stack", kind: "Section", href: "#stack" },
  { label: "Teaching timeline", kind: "Section", href: "#journey" },
  { label: "Get in touch", kind: "Section", href: "#contact" },
];
