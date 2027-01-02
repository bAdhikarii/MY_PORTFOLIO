import { ME } from "@/lib/site";

export type Note = {
  slug: string;
  project: string;
  tags: string;
  shortTag: string;
  title: string;
  summary: string;
  sections: { heading: string; paragraphs: string[] }[];
  repo?: string;
};

export const NOTES: Note[] = [
  {
    slug: "orion-assistant-hud",
    project: "ORION",
    tags: "AI / HUD / Canvas",
    shortTag: "AI",
    title: "An assistant HUD that runs on any school laptop",
    summary:
      "ORION started as a weekend build after J.A.R.V.I.S. I kept it to plain HTML, CSS and JavaScript so it runs anywhere.",
    sections: [
      {
        heading: "No framework on purpose",
        paragraphs: [
          "ORION is a constellation-themed assistant interface. It has Canvas waveform visuals and WebSockets that reconnect on their own when the network drops.",
          "I built it with vanilla JavaScript so there is no build step. It runs on the same old laptops my students use.",
        ],
      },
      {
        heading: "What comes next",
        paragraphs: [
          "The main work now is keeping the interface light and testing it on low-end machines. A heavy 3D shell would not fit the hardware.",
          "The next step is to connect it to more tools while it stays a single page that opens offline.",
        ],
      },
      {
        heading: "What I learned",
        paragraphs: [
          "A plain page with a careful reconnect loop feels faster than a heavy app on a slow network. The user sees the state change at once.",
          "Simple code that students can read is easier to keep alive. They can open the file and change it themselves.",
        ],
      },
    ],
  },
  {
    slug: "math-studio-lessons",
    project: "Math Studio",
    tags: "Three.js / Curriculum / Teaching",
    shortTag: "Maths",
    title: "Showing a cylinder the way students need to see it",
    summary:
      "I could not find a resource that showed a 3D solid the way my Grade 5–10 students needed to see it. So I built one.",
    sections: [
      {
        heading: "2D and 3D in one place",
        paragraphs: [
          "Math Studio has animated 2D lessons and Three.js 3D solids. Every lesson follows Nepal's Grade 5–10 maths curriculum.",
          "A student can rotate a cylinder or a cone, then go back to the 2D diagram and see how they match.",
        ],
      },
      {
        heading: "Built for a school laptop",
        paragraphs: [
          "The app has to run on the hardware a school already has. That means light scenes, no heavy downloads and a simple interface.",
          "I test each lesson in the classroom. If a student cannot use it without my help, the lesson needs more work.",
        ],
      },
      {
        heading: "What I learned",
        paragraphs: [
          "Students learn faster when they can move the shape and watch it change. The 3D view answers questions that a drawing cannot.",
          "The curriculum is the map. I start from the Grade 5–10 book and then build the animation around it, not the other way round.",
        ],
      },
    ],
    repo: "https://github.com/bAdhikarii/MATH_Engine",
  },
  {
    slug: "science-engine-lessons",
    project: "Science Engine",
    tags: "Three.js / Curriculum / Teaching",
    shortTag: "Science",
    title: "A science lab that fits on a school laptop",
    summary:
      "Many schools have no lab space and no equipment for experiments. Science Engine shows the same ideas with animated lessons and 3D models.",
    sections: [
      {
        heading: "2D and 3D models in one place",
        paragraphs: [
          "Science Engine uses the same lesson style as Math Studio. It has animated 2D lessons and Three.js 3D models mapped to Nepal's Grade 5–10 science curriculum.",
          "A student can rotate a model, then compare it with the 2D diagram and see how they connect.",
        ],
      },
      {
        heading: "Built for the hardware schools have",
        paragraphs: [
          "Each lesson uses light scenes and small files so it loads on a school laptop with a weak connection.",
          "I check each lesson with students. A lesson that needs extra equipment to explain is not ready yet.",
        ],
      },
      {
        heading: "What I learned",
        paragraphs: [
          "A shared lesson engine helps. Math Studio and Science Engine use the same layout, so I fix a problem once and both lessons get it.",
          "A model must explain, not just look good. If a student cannot say what the model shows, I make it simpler.",
        ],
      },
    ],
  },
  {
    slug: "robotics-builds",
    project: "Robotics Builds",
    tags: "ESP32 / Arduino / Three.js",
    shortTag: "Robotics",
    title: "Circuits students can test before they burn a part",
    summary:
      "Robotics is easier to learn when students can build a circuit and see it work. I build kits and simulations that survive a classroom.",
    sections: [
      {
        heading: "Hardware for the classroom",
        paragraphs: [
          "The builds include an ESP32 Bluetooth smart-irrigation car with a soil-moisture sensor and an L298N driver.",
          "On the bench there are also Arduino UNO R3 boards with MPU-6050 and YL-83 rain sensors, used for Grades 6–10 lessons.",
        ],
      },
      {
        heading: "Simulate first, then build",
        paragraphs: [
          "Three.js simulations let a student run the circuit on screen before they touch a real component. That saves parts and class time.",
          "A project-based robotics textbook for Classes 6–10 is in progress. Each chapter is tested in class before it is added.",
        ],
      },
      {
        heading: "What I learned",
        paragraphs: [
          "Parts break in a classroom. A simulation lets students make mistakes for free before they touch real hardware.",
          "A kit must fit the class time. If one build needs two full periods, I split it into smaller steps.",
        ],
      },
    ],
    repo: ME.github,
  },
  {
    slug: "aidpro-local-services",
    project: "AidPro",
    tags: "Mobile / UI/UX / Local",
    shortTag: "Mobile",
    title: "A local services app that knows the town by name",
    summary:
      "In small towns, the plumber you need is known by name. But there is no easy way to find and book one. AidPro is my answer to that.",
    sections: [
      {
        heading: "What the app does",
        paragraphs: [
          "AidPro connects customers with verified local plumbers, electricians, cleaners, nurses and paramedics.",
          "It is made for towns near me, where most workers are found by asking a neighbour. The app keeps that trust and adds a simple way to book.",
        ],
      },
      {
        heading: "Still a concept",
        paragraphs: [
          "AidPro is at the design stage. The main question is how to verify each worker in a small town without a heavy process.",
          "The first version will focus on a short list of trades and one area before it grows.",
        ],
      },
      {
        heading: "What I learned",
        paragraphs: [
          "Trust is the main feature. People already know local workers, so the app must show who is verified and who can vouch for them.",
          "I keep the scope small on purpose. A simple booking flow for a few trades is better than a big app nobody uses yet.",
        ],
      },
    ],
    repo: ME.github,
  },
  {
    slug: "block-code",
    project: "BLOCK Code",
    tags: "Block coding / React / Education",
    shortTag: "Coding",
    title: "Coding with blocks before typing syntax",
    summary:
      "Beginners lose time on syntax errors. BLOCK Code lets them drag blocks to build a program first and see what it does.",
    sections: [
      {
        heading: "Blocks in, programs out",
        paragraphs: [
          "BLOCK Code is a visual coding tool. A student drags blocks to build logic, then the tool turns them into a real program.",
          "The aim is simple: learn the order of instructions before learning the punctuation.",
        ],
      },
      {
        heading: "Built for the classroom",
        paragraphs: [
          "It runs in the browser, so it works on a school laptop without an install. That matters in rooms where every minute of computer time counts.",
          "The tool is still in progress. The next step is to test a set of starter projects with my own students.",
        ],
      },
      {
        heading: "What I learned",
        paragraphs: [
          "Beginners think about the order of steps, not about commas and brackets. Blocks let them focus on that order first.",
          "A common set of blocks is enough. A small toolbox that always works beats a big one that confuses students.",
        ],
      },
    ],
  },
];

export const FEATURED_NOTES = NOTES.slice(0, 2);

/** Rough reading time in minutes, based on the note text. */
export function readingMinutes(note: Note): number {
  const text = [note.summary, ...note.sections.flatMap((s) => [s.heading, ...s.paragraphs])].join(" ");
  const words = text.trim().split(/\s+/).length;
  return Math.max(1, Math.round(words / 180));
}
