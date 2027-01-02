import avatar from "@/assets/avatar.webp";

const handle = "bAdhikarii";

export const ME = {
  name: "Bikram Adhikari",
  handle,
  wordmark: "BIKRAM",
  title: "Software Developer & AI Educator",
  roles: ["Software Developer", "AI & Robotics Educator", "Co-Founder & CEO at Consica Labs"],
  timezone: "Asia/Kathmandu",
  location: "Shivasatakshi, Jhapa, Nepal",
  avatar,
  avatarPhoto: avatar,
  email: "hello@consicalabs.com",
  website: "https://www.consicalabs.com",
  github: `https://github.com/${handle}`,
  linkedin: "https://www.linkedin.com/in/badhikari-consica/",
  facebook: "https://www.facebook.com/badhikari.consica",
  x: "https://x.com/bikram_consica",
};

export const SITE_TITLE = `${ME.name} | ${ME.title}`;

export const NOW = "Now: building Science Engine and teaching robotics in Jhapa.";

export const NAV_LINKS = [
  { name: "Projects", href: "/projects" },
  { name: "Notebook", href: "/notebook" },
  { name: "Contact", href: "/contact" },
] as const;

export const SECTION_IDS = {
  about: "about",
  connect: "connect",
  experience: "experience",
  projects: "projects",
  notebook: "notebook",
  stack: "stack",
  achievements: "achievements",
  contact: "contact",
} as const;

export const RAIL_SECTIONS: Array<[string, string]> = [
  ["top", "Home"],
  [SECTION_IDS.about, "About"],
  [SECTION_IDS.connect, "Connect"],
  [SECTION_IDS.experience, "Experience"],
  [SECTION_IDS.projects, "Projects"],
  [SECTION_IDS.notebook, "Notebook"],
  [SECTION_IDS.stack, "Skills"],
  [SECTION_IDS.achievements, "Achievements"],
  [SECTION_IDS.contact, "Contact"],
];

export const EXPERIENCE = [
  {
    company: "Consica Labs",
    url: ME.website,
    role: "Co-Founder & CEO",
    location: "Shivasatakshi, Jhapa, Nepal",
    start: "2025",
    end: "Present",
    details: "Building NEBians, Sakhiya and classroom tools for schools across Nepal.",
  },
  {
    company: "Classroom Educator",
    url: "",
    role: "Robotics, AI, HTML & Programming · Grades 6–10",
    location: "Jhapa, Nepal",
    start: "2012",
    end: "Present",
    details: "Hosted the Robotic Expo at Angelica Academy. Taught HTML at Oasis Academy.",
  },
];

export const ACHIEVEMENTS = [
  {
    title: "Co-founded Consica Labs",
    period: "2025",
    description:
      "Started Consica Labs with Nikit Hamal and Utshav Kafle to bring coding, AI and robotics to schools across Nepal.",
  },
  {
    title: "Robotic Expo, NEBians and Sakhiya",
    period: "2026",
    description:
      "Hosted the Robotic Expo at Angelica Academy, taught HTML at Oasis Academy, and released NEBians and Sakhiya.",
  },
];

export const FOCUS_AREAS = ["EdTech", "Offline Voice AI", "Robotics & Hardware", "Classroom\nSoftware"];

export const FOOTER_QUOTE = {
  quote: "The soul becomes dyed with the color of its thoughts.",
  attribution: "Marcus Aurelius",
};
