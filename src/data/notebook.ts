/**
 * NOTEBOOK — project notes shown under the bookshelf.
 *
 * ⚠ MOCK DATA: the short facts marked "from the site" below are real
 * (title, tagline, stack, link and cover styling). Everything in
 * `about`, `features`, `usage` and `idea` is PLACEHOLDER text written to
 * show the layout. Replace it with the real project details.
 */

export interface NotebookEntry {
  slug: string;
  /** Title printed on the book cover */
  title: string;
  /** Shorter text for the spine (defaults to the title) */
  spine?: string;
  /** One-line subtitle (from the site) */
  tagline: string;
  author: string;
  /** Live project or source link, when public (from the site) */
  href?: string;
  status: "live" | "building";
  /** Technologies (from the site) */
  stack: string[];

  /** Cover styling (from the site) */
  color: string;
  ink: string;
  height: number;
  width: number;

  /* ---- Mock content: replace with real details ---- */
  /** About the project: 1–2 short paragraphs */
  about: string;
  /** Key features, one line each */
  features: string[];
  /** Usage: ordered steps */
  usage: string[];
  /** The idea behind developing it */
  idea: string;
}

export const DEVELOPER = {
  name: "Bikram Adhikari",
  role: "Software Developer & AI Educator · Co-Founder & CEO at Consica Labs",
  location: "Shivasatakshi, Jhapa, Nepal",
  bio: "I'm Bikram, a software developer and AI & robotics educator from Shivasatakshi, Jhapa, Nepal. I build tools for students who have one phone and patchy internet. Before 2025 I taught full-time in the classroom for more than twelve years, and I still teach Robotics, AI, HTML and programming to students in Grades 6–10.",
  links: [
    { label: "GitHub", href: "https://github.com/bAdhikarii", kind: "github" as const },
    { label: "hello@consicalabs.com", href: "mailto:hello@consicalabs.com", kind: "email" as const },
    { label: "Consica Labs", href: "https://www.consicalabs.com", kind: "consica" as const },
  ],
};

export const NOTEBOOK_BOOKS: NotebookEntry[] = [
  {
    slug: "orion",
    title: "ORION",
    tagline: "Personal AI assistant HUD",
    author: DEVELOPER.name,
    status: "building",
    stack: ["JavaScript", "HTML5", "CSS3"],
    color: "#f8c747",
    ink: "#292014",
    height: 207,
    width: 46,

    // ---- mock ----
    about:
      "ORION is a personal AI assistant that lives in a small heads-up display. It is built around a constellation theme, so status, responses and controls sit together like stars in a night sky. A Canvas layer draws live waveforms while the assistant listens and replies, and the WebSocket connection reconnects by itself whenever the network drops.",
    features: [
      "Constellation-themed dashboard with live status lights",
      "Canvas waveforms that respond to voice and playback",
      "Auto-reconnecting WebSockets for patchy connections",
      "Runs in the browser with nothing to install",
      "Built with plain HTML, CSS and JavaScript",
    ],
    usage: [
      "Open ORION in a modern browser.",
      "Allow microphone access when the browser asks for it.",
      "Speak or type a request and watch the waveform respond.",
      "If the connection drops, ORION reconnects on its own — no reload needed.",
    ],
    idea:
      "A classroom demo should still feel like magic when the internet does not cooperate. ORION started as a way to show students how voice, visuals and real-time data work together on a modest connection.",
  },
  {
    slug: "math-studio",
    title: "Math Studio",
    spine: "Math Studio",
    tagline: "Interactive maths lessons",
    author: DEVELOPER.name,
    href: "https://github.com/bAdhikarii/MATH_Engine",
    status: "building",
    stack: ["Three.js", "React", "JavaScript"],
    color: "#174941",
    ink: "#ebf2d1",
    height: 228,
    width: 56,

    // ---- mock ----
    about:
      "Math Studio turns the maths curriculum into animated lessons. Each topic is first explained with a step-by-step 2D animation, and the same idea can then be explored as a 3D solid that students rotate and inspect from every side. Lessons are mapped to Nepal's Grade 5–10 curriculum.",
    features: [
      "Animated 2D explanations for each curriculum topic",
      "Three.js 3D solids students can rotate and zoom",
      "Lessons mapped to Nepal's Grade 5–10 maths curriculum",
      "Light pages that load on low-end phones",
      "Step-by-step playback with pause and replay",
    ],
    usage: [
      "Choose a grade and a chapter on the home screen.",
      "Play the animated explanation, or step through it slowly.",
      "Switch to the 3D view to turn the solid and study it from every side.",
      "Replay the lesson as many times as needed — no account required.",
    ],
    idea:
      "Many students meet solids and geometry only as flat drawings in a textbook. Math Studio began with one classroom question: what if every student could hold the shape and turn it around, even on a single shared phone?",
  },
  {
    slug: "science-engine",
    title: "Science Engine",
    tagline: "Interactive science lessons",
    author: DEVELOPER.name,
    status: "building",
    stack: ["Three.js", "React", "JavaScript"],
    color: "#e3dbcd",
    ink: "#362f2d",
    height: 213,
    width: 52,

    // ---- mock ----
    about:
      "Science Engine is the companion to Math Studio, built for science. Lessons combine animated 2D diagrams with 3D models, so processes such as the water cycle or the solar system can be played, paused and examined from any angle. Topics follow Nepal's Grade 5–10 science curriculum.",
    features: [
      "Animated 2D diagrams for processes and cycles",
      "3D models of planets, molecules and simple machines",
      "Topics sequenced for Grade 5–10 science",
      "Offline-friendly pages for schools with patchy internet",
      "Short lesson cards that fit a single class period",
    ],
    usage: [
      "Open a unit, for example “Our Solar System”.",
      "Play the animation and pause at key moments to discuss.",
      "Drag to rotate the 3D model and zoom in on the details.",
      "Finish with the quick recap card to check understanding.",
    ],
    idea:
      "Science is easiest to remember when you can watch it happen. Science Engine was started so that a school without a lab kit could still show the solar system turning on a screen the whole class can see.",
  },
  {
    slug: "robotics-builds",
    title: "Robotics Builds",
    spine: "Robotics",
    tagline: "ESP32, Arduino and classroom kits",
    author: DEVELOPER.name,
    href: "https://github.com/bAdhikarii",
    status: "building",
    stack: ["ESP32", "Arduino", "Three.js", "Python"],
    color: "#af3525",
    ink: "#fff1d7",
    height: 237,
    width: 55,

    // ---- mock ----
    about:
      "Robotics Builds is a collection of hardware projects made for teaching: a smart-irrigation car that waters plants by itself, reusable sensor boards for classroom experiments, and Three.js circuit simulations that let students test a circuit before they build it with real parts.",
    features: [
      "Smart-irrigation car with soil-moisture sensing",
      "Reusable sensor boards built on ESP32 and Arduino",
      "Three.js circuit simulations for practice without hardware",
      "Python tools for logging and reading sensor data",
      "Wiring guides written for Grades 6–10",
    ],
    usage: [
      "Start with the browser simulation to learn the wiring.",
      "Assemble the kit using the wiring guide.",
      "Upload the example program to the ESP32 or Arduino.",
      "Watch the sensor readings and adjust the thresholds.",
    ],
    idea:
      "Robotics lessons stall when parts are scarce or fragile. The idea was a small set of durable, reusable kits — plus a simulation for every circuit — so a whole class can learn even when there is only one kit to share.",
  },
  {
    slug: "aidpro",
    title: "AidPro",
    tagline: "Local on-demand services",
    author: DEVELOPER.name,
    href: "https://github.com/bAdhikarii",
    status: "building",
    stack: ["React", "Mobile", "UI/UX"],
    color: "#342f47",
    ink: "#f1d4f1",
    height: 216,
    width: 44,

    // ---- mock ----
    about:
      "AidPro is a concept app that connects people with verified local plumbers, electricians and nurses. It explores how a simple, trustworthy directory could work in towns where these services are usually found through word of mouth.",
    features: [
      "Verified profiles for plumbers, electricians and nurses",
      "Clear service categories",
      "A request flow designed for small screens and slow networks",
      "Ratings and reviews from people nearby",
      "Mobile-first prototype UI built in React",
    ],
    usage: [
      "Choose the kind of help you need.",
      "Browse verified helpers nearby and compare ratings.",
      "Send a request with a short description of the problem.",
      "Confirm the visit once the helper accepts.",
    ],
    idea:
      "In Jhapa, finding a reliable plumber or nurse often means asking around. AidPro began as a classroom UX exercise: could students design an app that makes local help as easy to find as asking a neighbour?",
  },
  {
    slug: "block-code",
    title: "BLOCK Code",
    tagline: "Block-based coding",
    author: DEVELOPER.name,
    status: "building",
    stack: ["React", "JavaScript", "HTML5"],
    color: "#bfcfef",
    ink: "#213d6c",
    height: 222,
    width: 50,

    // ---- mock ----
    about:
      "BLOCK Code is a visual programming tool. Students snap drag-and-drop blocks together to build logic, and the tool turns those blocks into real programs that run in the browser. When they are ready, they can look at the same logic written as JavaScript.",
    features: [
      "Drag-and-drop blocks for loops, conditions and events",
      "Live preview as blocks are added",
      "Readable JavaScript generated from the blocks",
      "Starter projects and guided challenges",
      "Runs entirely in the browser",
    ],
    usage: [
      "Pick a starter project or start with an empty canvas.",
      "Drag blocks from the palette and snap them together.",
      "Press Run to see the program execute.",
      "Open the code view to see the same logic as JavaScript.",
    ],
    idea:
      "Typing is the first wall for many beginners. BLOCK Code removes that wall so students can think about logic first, then meet the same logic as written code when they are ready.",
  },
];
