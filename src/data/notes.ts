import { ME } from "@/lib/site";

export type Note = {
  slug: string;
  project: string;
  tags: string;
  shortTag: string;
  title: string;
  summary: string;
  sections: { heading: string; paragraphs: string[] }[];
  repo: string;
};

export const NOTES: Note[] = [
  {
    slug: "nebians-study-library",
    project: "NEBians",
    tags: "EdTech / Android / AI",
    shortTag: "EdTech",
    title: "A study library that works on one phone",
    summary:
      "Most coaching centres charge for notes and practice papers. NEBians puts the same material in a free app.",
    sections: [
      {
        heading: "Start with the syllabus",
        paragraphs: [
          "NEBians covers Class 8 through Bachelor's, CEE and IOE. Each subject has its own library of notes and questions. The goal is simple: a student with one phone should have what a coaching centre charges for.",
          "The platform runs on the web and on Android. The same content works on a school laptop and on a cheap phone at home.",
        ],
      },
      {
        heading: "Add help, not just content",
        paragraphs: [
          "Neby AI and Ask PDF let a student ask a question and get an answer from the material. That matters when there is no teacher nearby and the internet is slow.",
          "The next step is to keep the content offline-first, so a weak connection does not stop a study session.",
        ],
      },
    ],
    repo: "https://nebians.consica.com.np/",
  },
  {
    slug: "sakhiya-offline-tts",
    project: "Sakhiya",
    tags: "PyTorch / TTS / On-device",
    shortTag: "Voice",
    title: "A Nepali voice that works without internet",
    summary:
      "Half the classrooms I teach in have no internet and no budget for an API. So the voice model runs on the device.",
    sections: [
      {
        heading: "Why offline",
        paragraphs: [
          "A voice that speaks Nepali is the fastest way to reach a student who cannot read well yet. But a cloud text-to-speech service needs internet and a monthly bill.",
          "Sakhiya is a lightweight Nepali text-to-speech model that runs on a phone or laptop. No internet, no API cost.",
        ],
      },
      {
        heading: "How it was built",
        paragraphs: [
          "I fine-tuned the model with Unsloth and PyTorch, then packaged it to run on the device. The model is free to try on the Consica community page.",
          "The work is not finished. The main tests are clear pronunciation, small file size and fast output on low-end hardware.",
        ],
      },
    ],
    repo: "https://ai.consicalabs.com/community/?model=sakhiya",
  },
  {
    slug: "mathmotion-lessons",
    project: "MathMotion Studio",
    tags: "Three.js / Curriculum / Teaching",
    shortTag: "Maths",
    title: "Showing a cylinder the way students need to see it",
    summary:
      "I could not find a resource that showed a 3D solid the way my Grade 5–10 students needed to see it. So I built one.",
    sections: [
      {
        heading: "2D and 3D in one place",
        paragraphs: [
          "MathMotion Studio has animated 2D lessons and Three.js 3D solids. Every lesson follows Nepal's Grade 5–10 maths curriculum.",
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
    ],
    repo: ME.github,
  },
  {
    slug: "consica-classroom-kits",
    project: "Consica Labs",
    tags: "Robotics / Hardware / Curriculum",
    shortTag: "Robotics",
    title: "Building an AI and robotics ecosystem from Jhapa",
    summary:
      "Consica Labs started in 2025 with a classroom in Jhapa, a few kits and a simple idea: students learn best by building.",
    sections: [
      {
        heading: "Packs for every grade",
        paragraphs: [
          "Consica Labs ships the Explorer Pack for Classes 5–7 and the Builder Pack for Classes 8–10. Both combine code, AI and hardware.",
          "On the workbench we use ESP32, Arduino UNO R3, MPU-6050 and soil-moisture sensors. Students build a smart-irrigation car and see the circuit respond.",
        ],
      },
      {
        heading: "Software and curriculum together",
        paragraphs: [
          "The company also builds Consica AI, Zeus and the Study OS app. I write most of the software and the curriculum it ships with.",
          "A project-based robotics textbook for Classes 6–10 is in progress. Every lesson is tested in a real classroom before it goes into the pack.",
        ],
      },
    ],
    repo: ME.website,
  },
];

export const FEATURED_NOTES = NOTES.slice(0, 2);
