import { Header } from "./components/Header";
import { Hero } from "./components/Hero";
import { Models } from "./components/Models";
import { Playground } from "./components/Playground";
import { Closing, Footer, Philosophy, Research } from "./components/Sections";
import { ThemeProvider } from "./theme";

export default function App() {
  return (
    <ThemeProvider>
      <a className="skip" href="#models">
        Skip to content
      </a>
      <Header />
      <main>
        <Hero />
        <Models />
        <Playground />
        <Research />
        <Philosophy />
        <Closing />
      </main>
      <Footer />
    </ThemeProvider>
  );
}
