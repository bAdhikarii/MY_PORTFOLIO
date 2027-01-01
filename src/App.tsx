import { Header } from "./components/Header";
import { Hero } from "./components/Hero";
import { Work } from "./components/Work";
import { About, Closing, Footer, Journey, Notebook, Stack } from "./components/Sections";
import { ThemeProvider } from "./theme";

export default function App() {
  return (
    <ThemeProvider>
      <a className="skip" href="#work">Skip to content</a>
      <Header />
      <main>
        <Hero />
        <Work />
        <Notebook />
        <About />
        <Stack />
        <Journey />
        <Closing />
      </main>
      <Footer />
    </ThemeProvider>
  );
}
