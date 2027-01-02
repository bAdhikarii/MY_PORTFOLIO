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

export const BOOKS: Book[] = [
  {
    title: "Eloquent JavaScript",
    author: "Marijn Haverbeke",
    href: "https://eloquentjavascript.net/",
    color: "#f8c747",
    ink: "#292014",
    height: 207,
    width: 46,
  },
  {
    title: "Crafting Interpreters",
    author: "Robert Nystrom",
    href: "https://craftinginterpreters.com/",
    color: "#174941",
    ink: "#ebf2d1",
    height: 228,
    width: 56,
  },
  {
    title: "Deep Learning",
    author: "Ian Goodfellow, Yoshua Bengio & Aaron Courville",
    href: "https://www.deeplearningbook.org/",
    color: "#e3dbcd",
    ink: "#362f2d",
    height: 213,
    width: 52,
  },
  {
    title: "Designing Data-Intensive Applications",
    spine: "Data-Intensive Applications",
    author: "Martin Kleppmann",
    href: "https://dataintensive.net/",
    color: "#af3525",
    ink: "#fff1d7",
    height: 237,
    width: 55,
  },
  {
    title: "The Rust Programming Language",
    spine: "The Rust Language",
    author: "Steve Klabnik, Carol Nichols & Chris Krycho",
    href: "https://doc.rust-lang.org/book/",
    color: "#342f47",
    ink: "#f1d4f1",
    height: 216,
    width: 44,
  },
  {
    title: "Neural Networks from Scratch",
    spine: "Neural Networks",
    author: "Harrison Kinsley & Daniel Kukieła",
    href: "https://nnfs.io/",
    color: "#bfcfef",
    ink: "#213d6c",
    height: 222,
    width: 50,
  },
  {
    title: "The Elements of Computing Systems",
    spine: "Computing Systems",
    author: "Noam Nisan & Shimon Schocken",
    href: "https://www.nand2tetris.org/book",
    color: "#ec784f",
    ink: "#321807",
    height: 205,
    width: 44,
  },
  {
    title: "Operating Systems",
    author: "Remzi H. Arpaci-Dusseau & Andrea C. Arpaci-Dusseau",
    href: "https://pages.cs.wisc.edu/~remzi/OSTEP/",
    color: "#154f95",
    ink: "#e4f1ff",
    height: 233,
    width: 53,
  },
  {
    title: "Dive into Deep Learning",
    author: "Aston Zhang, Zachary C. Lipton, Mu Li & Alexander J. Smola",
    href: "https://d2l.ai/",
    color: "#ced5a0",
    ink: "#1e3029",
    height: 222,
    width: 48,
  },
];
