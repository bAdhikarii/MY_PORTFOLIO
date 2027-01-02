import { ME } from "@/lib/site";

export type Book = {
  title: string;
  spine?: string;
  author: string;
  href: string;
  color: string;
  ink: string;
  height: number;
  width: number;
};

const AUTHOR = ME.name;

export const BOOKS: Book[] = [
  {
    title: "ORION",
    author: AUTHOR,
    href: "https://github.com/bAdhikarii/ORION",
    color: "#f8c747",
    ink: "#292014",
    height: 207,
    width: 46,
  },
  {
    title: "MathMotion Studio",
    spine: "MathMotion",
    author: AUTHOR,
    href: "https://github.com/bAdhikarii/MATH_Engine",
    color: "#174941",
    ink: "#ebf2d1",
    height: 228,
    width: 56,
  },
  {
    title: "Science Studio",
    author: AUTHOR,
    href: "https://github.com/bAdhikarii/SCIENCE_Engine",
    color: "#e3dbcd",
    ink: "#362f2d",
    height: 213,
    width: 52,
  },
  {
    title: "Robotics Builds",
    spine: "Robotics",
    author: AUTHOR,
    href: ME.github,
    color: "#af3525",
    ink: "#fff1d7",
    height: 237,
    width: 55,
  },
  {
    title: "AidPro",
    author: AUTHOR,
    href: ME.github,
    color: "#342f47",
    ink: "#f1d4f1",
    height: 216,
    width: 44,
  },
  {
    title: "BLOCK Code",
    author: AUTHOR,
    href: "https://github.com/bAdhikarii/BLOCK_CODE",
    color: "#bfcfef",
    ink: "#213d6c",
    height: 222,
    width: 50,
  },
];
