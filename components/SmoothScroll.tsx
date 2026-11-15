"use client";
import { useEffect } from "react";
import Lenis from "lenis";

/**
 * Przewijanie z lekkim oporem i sprężynowaniem (Lenis).
 * Kółko myszy przesuwa stronę trochę mniej niż zwykle i dojeżdża z wygaszeniem;
 * dotyk zostaje natywny. Wyłączone przy „ogranicz ruch”.
 */
export default function SmoothScroll() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const lenis = new Lenis({
      lerp: 0.085, // im mniej, tym dłuższe „dojeżdżanie”
      wheelMultiplier: 0.82, // opór: trzeba przewinąć odrobinę więcej
      anchors: { offset: -72 },
    });
    let raf = 0;
    const loop = (t: number) => {
      lenis.raf(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      lenis.destroy();
    };
  }, []);
  return null;
}
