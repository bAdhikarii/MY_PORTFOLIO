/**
 * Journey map content for the "From classroom to Consica Labs" timeline.
 *
 * Each station has:
 *   label   – the word printed on the map
 *   title   – heading used in the hover popup and the expanded section
 *   period  – optional year(s)
 *   summary – one short sentence, shown in the hover popup
 *   body    – paragraphs shown when the station is clicked
 *   points  – optional bullet list for the expanded section
 *   links   – optional buttons for the expanded section
 *
 * Station status:
 *   done    – a finished milestone (ring)
 *   active  – being built right now (icon tile)
 *   pending – what comes next (faded)
 *
 * Station positions live in the LAYOUT table in `components/JourneyMap.tsx`.
 */

export type LaneId = "educator" | "cofounder" | "maker" | "developer";
export type StopStatus = "done" | "active" | "pending";

export type StopId =
  // Developer lane
  | "html"
  | "javascript"
  | "webDev"
  | "appDev"
  | "consicaAi"
  | "studyOs"
  | "scienceEngine"
  // Educator lane
  | "classroom"
  | "years"
  | "cofounded"
  | "angelica"
  | "oasis"
  | "sakhiya"
  | "mathStudio"
  // Co-Founder lane
  | "expo"
  | "nebians"
  // Maker lane
  | "esp32"
  | "arduino"
  | "robotics"
  // What comes next
  | "launch"
  | "live";

export interface StopInfo {
  lane: LaneId;
  status: StopStatus;
  label: string;
  title: string;
  period?: string;
  summary: string;
  body: string[];
  points?: string[];
  links?: { label: string; href: string }[];
}

const CONSICA = { label: "Consica Labs", href: "https://www.consicalabs.com" };

const stops: Record<StopId, StopInfo> = {
  // ---- Developer ----
  html: {
    lane: "developer",
    status: "done",
    label: "HTML",
    title: "HTML and CSS",
    summary: "The base of everything I build for the web, and a subject I teach.",
    body: [
      "HTML5 and CSS3 sit under every web project I make. ORION, my assistant interface, is plain HTML, CSS and JavaScript with no framework, so it runs on old laptops without a build step.",
      "I also teach HTML to students in Grades 6–10.",
    ],
  },
  javascript: {
    lane: "developer",
    status: "done",
    label: "JavaScript",
    title: "JavaScript and TypeScript",
    summary: "React, Next.js, Node.js and Three.js for apps, tools and 3D lessons.",
    body: [
      "JavaScript and TypeScript are my main languages for web work, from small single-page tools to full applications.",
    ],
    points: [
      "React and Next.js for interfaces",
      "Node.js on the server",
      "Three.js for 3D solids, science models and circuit simulations",
    ],
    links: [{ label: "GitHub", href: "https://github.com/bAdhikarii" }],
  },
  webDev: {
    lane: "developer",
    status: "done",
    label: "Web Dev",
    title: "Web Development",
    summary: "Sites, dashboards and platforms that work on every screen.",
    body: ["I build web applications with React, Next.js and Node.js, from single-page tools to full platforms."],
    points: ["Interfaces in React and Next.js", "Servers and APIs in Node.js", "Learning platforms and school systems"],
    links: [{ label: "GitHub", href: "https://github.com/bAdhikarii" }],
  },
  appDev: {
    lane: "developer",
    status: "done",
    label: "App Dev",
    title: "App Development",
    summary: "Android and cross-platform apps.",
    body: ["I build mobile apps as well as web apps, designed for small screens and patchy internet."],
    points: ["Kotlin for Android", "Flutter for cross-platform apps", "Material 3 design"],
  },
  consicaAi: {
    lane: "developer",
    status: "done",
    label: "Consica AI",
    title: "Consica Labs AI",
    summary: "Small models that speak, hear, read and write Nepali on your own device.",
    body: [
      "Consica Labs AI is our team's model lab. It focuses on small, fast models that run anywhere, beginning with Nepali.",
    ],
    points: [
      "Sakhiya TTS turns Nepali and English text into speech",
      "Shrota ASR turns spoken Nepali into captions",
      "Glyph OCR reads Nepali and English from notebooks, scans and tables",
      "Transliteration LM turns Romanized Nepali into Devanagari",
    ],
    links: [{ label: "Open Consica Labs AI", href: "https://ai.consicalabs.com/" }],
  },
  studyOs: {
    lane: "developer",
    status: "done",
    label: "Consica OS",
    title: "Consica OS",
    summary: "The Consica Labs study app.",
    body: [
      "Consica OS is the study app in the Consica Labs line-up, next to Consica AI and our school coding, AI and robotics packages.",
    ],
    links: [CONSICA],
  },
  scienceEngine: {
    lane: "developer",
    status: "active",
    label: "Science Engine",
    title: "Science Engine",
    summary: "Animated science lessons and 3D models for Grades 5–10.",
    body: [
      "Many schools have no lab space and no equipment for experiments. Science Engine shows the same ideas with animated 2D lessons and Three.js 3D models, mapped to Nepal's Grade 5–10 science curriculum.",
      "It shares its lesson engine with Math Engine, so a problem fixed once is fixed in both.",
    ],
    points: [
      "Light scenes and small files that load on a school laptop with a weak connection",
      "Every lesson is checked with students before it counts as ready",
    ],
  },

  // ---- Educator ----
  classroom: {
    lane: "educator",
    status: "done",
    label: "Classroom",
    title: "Started teaching",
    period: "2012",
    summary: "My first year as a classroom educator in Jhapa, Nepal.",
    body: [
      "I began teaching in Jhapa in 2012. The classroom is where I learned what students need from a tool, and it still shapes how I build software.",
    ],
  },
  years: {
    lane: "educator",
    status: "done",
    label: "12+ years",
    title: "Twelve years of full-time teaching",
    period: "2012 – 2025",
    summary: "More than twelve years in the classroom before Consica Labs.",
    body: [
      "Before 2025, I taught full-time in the classroom for more than twelve years.",
      "Many of my students have one phone and patchy internet. That is the constraint I design for.",
    ],
  },
  cofounded: {
    lane: "cofounder",
    status: "done",
    label: "Co-founded",
    title: "Co-founded Consica Labs",
    period: "2025",
    summary: "Started a software, education technology and AI company in Nepal.",
    body: [
      "I co-founded Consica Labs with Nikit Hamal and Utshav Kafle to bring coding, AI and robotics to schools across Nepal.",
      "As CEO, I lead company strategy, partnerships and overall direction.",
    ],
    points: [
      "Products for students, including NEBians and Consica Academy",
      "Nepali AI models from our own lab",
      "Web, mobile and AI work for schools and businesses",
    ],
    links: [CONSICA, { label: "Nikit Hamal", href: "https://nikit.is-a.dev/" }],
  },
  angelica: {
    lane: "educator",
    status: "done",
    label: "Angelica",
    title: "Angelica Academy",
    period: "2026",
    summary: "Robotic classes started here first — we taught Coding, AI and Robotics (Grades 6–10).",
    body: [
      "We hosted the Robotic Expo at Angelica Academy in 2026, and our robotic classes started at Angelica before moving on to Oasis.",
      "At Angelica Academy we taught Coding, AI and Robotics to students in Grades 6–10 — the same subjects we also taught at Oasis Academy.",
    ],
    points: ["Robotic classes and the Robotic Expo, 2026", "Coding, AI and Robotics for Grades 6–10"],
  },
  oasis: {
    lane: "educator",
    status: "done",
    label: "Oasis",
    title: "Oasis Academy",
    period: "2026",
    summary: "Taught HTML at Oasis Academy — Coding, AI and Robotics taught at both schools.",
    body: [
      "I taught HTML at Oasis Academy in 2026, the same year as the Robotic Expo and the NEBians and Sakhiya releases.",
      "We taught Coding, AI and Robotics at both Angelica Academy and Oasis Academy, for Grades 6–10.",
    ],
    points: ["HTML class, 2026", "Coding, AI and Robotics for Grades 6–10, as at Angelica"],
  },
  sakhiya: {
    lane: "cofounder",
    status: "done",
    label: "Sakhiya",
    title: "Released Sakhiya",
    period: "2026",
    summary: "An offline Nepali voice model. The smallest version is a 55 KB file.",
    body: [
      "Sakhiya is a text-to-speech model from Consica Labs that speaks Nepali and English. It runs on the device, so it works without a connection and the text stays private.",
    ],
    points: [
      "Nine voices across Nepali, English and bilingual versions",
      "Runs on web, mobile, desktop and self-hosted servers",
      "Controls for speed, pauses, expression and loudness",
    ],
    links: [{ label: "Try Sakhiya", href: "https://ai.consicalabs.com/models/sakhiya" }],
  },
  mathStudio: {
    lane: "educator",
    status: "active",
    label: "Math Engine",
    title: "Math Engine",
    summary: "2D lessons and 3D solids for Nepal's Grade 5–10 maths curriculum.",
    body: [
      "I could not find a resource that showed a 3D solid the way my Grade 5–10 students needed to see it, so I built one.",
      "A student can rotate a cylinder or a cone, then go back to the 2D diagram and see how they match.",
    ],
    points: [
      "Every lesson follows Nepal's Grade 5–10 maths curriculum",
      "Light enough for the laptops a school already has",
      "Each lesson is tested in the classroom",
    ],
    links: [{ label: "View source", href: "https://github.com/bAdhikarii/MATH_Engine" }],
  },

  // ---- Co-Founder ----
  expo: {
    lane: "cofounder",
    status: "done",
    label: "Expo",
    title: "Robotic Expo at Angelica Academy",
    period: "2026",
    summary: "We hosted a Robotic Expo at Angelica Academy.",
    body: ["We hosted the Robotic Expo at Angelica Academy in 2026, as part of our work to bring coding, AI and robotics to schools."],
  },
  nebians: {
    lane: "cofounder",
    status: "done",
    label: "NEBians",
    title: "Released NEBians",
    period: "2026",
    summary: "A free study library for Nepali students, on the web and Android.",
    body: [
      "NEBians gives students in Nepal free notes, past papers and answers, with a forum to ask in. It covers school through Master's level.",
    ],
    points: [
      "Study books written by our team against the CDC syllabus",
      "Uploads from students and teachers, checked by moderators",
      "No account needed to read",
    ],
    links: [
      { label: "Open NEBians", href: "https://nebians.consica.com.np/" },
      { label: "Google Play", href: "https://play.google.com/store/apps/details?id=com.neb.ians" },
    ],
  },

  // ---- Maker ----
  esp32: {
    lane: "maker",
    status: "done",
    label: "ESP32",
    title: "ESP32 smart-irrigation car",
    summary: "A Bluetooth car that reads soil moisture, built for teaching.",
    body: [
      "An ESP32 Bluetooth smart-irrigation car with a soil-moisture sensor and an L298N motor driver. It puts sensors, motors and wireless control into one build that students can follow.",
    ],
  },
  arduino: {
    lane: "maker",
    status: "done",
    label: "Arduino",
    title: "Arduino sensor boards",
    summary: "Arduino UNO boards with motion and rain sensors for lessons.",
    body: ["Arduino UNO R3 boards with MPU-6050 motion sensors and YL-83 rain sensors, used in my Grades 6–10 lessons."],
  },
  robotics: {
    lane: "maker",
    status: "active",
    label: "Robotics",
    title: "Robotics Builds",
    summary: "Classroom kits, circuit simulations and a robotics textbook.",
    body: [
      "Robotics is easier to learn when students can build a circuit and see it work. I build kits and simulations that survive a classroom.",
    ],
    points: [
      "Three.js simulations let students run a circuit before touching real parts",
      "A project-based robotics textbook for Classes 6–10 is in progress",
      "Each chapter is tested in class before it is added",
    ],
    links: [{ label: "GitHub", href: "https://github.com/bAdhikarii" }],
  },

  // ---- Next ----
  launch: {
    lane: "educator",
    status: "pending",
    label: "Launch",
    title: "Getting the current builds ready",
    period: "Next",
    summary: "Math Engine, Science Engine and Robotics Builds, heading for release.",
    body: ["Math Engine, Science Engine and Robotics Builds are still being built and tested. This is the step where they get ready for release."],
  },
  live: {
    lane: "educator",
    status: "pending",
    label: "Live",
    title: "Live for everyone",
    period: "Later",
    summary: "The finished projects, open for students and schools to use.",
    body: ["The goal for the current builds: finished, public and light enough to use on one phone with patchy internet."],
  },
};

export const JOURNEY = {
  title: "From classroom to Consica Labs",
  lanes: [
    { id: "educator", name: "Educator" },
    { id: "cofounder", name: "Co-Founder" },
    { id: "maker", name: "Maker" },
    { id: "developer", name: "Developer" },
  ] as { id: LaneId; name: string }[],
  stops,
};

const all = Object.values(stops);
export const JOURNEY_DONE = all.filter((s) => s.status === "done").length;
export const JOURNEY_TOTAL = all.length;
