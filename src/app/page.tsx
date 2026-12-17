import Hero from "@/components/Hero";
import About from "@/components/About";
import Projects from "@/components/Projects";
import Experience from "@/components/Experience";
import Contact from "@/components/Contact";
import Footer from "@/components/Footer";
import SignalRail from "@/components/SignalRail";
import SceneCanvas from "@/components/SceneCanvas";
import { SceneFallback } from "@/components/SceneSlot";

export default function Home() {
  return (
    <>
      <SceneCanvas />
      <SceneFallback>
        <SignalRail />
      </SceneFallback>
      <main id="main">
        <Hero />
        <About />
        <Projects />
        <Experience />
        <Contact />
      </main>
      <Footer />
    </>
  );
}
