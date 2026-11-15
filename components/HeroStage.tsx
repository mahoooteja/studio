"use client";
import { useEffect, useRef } from "react";

/**
 * Pierwszy ekran przyklejony do góry: przy przewijaniu lekko się oddala,
 * a jego rogi zaokrąglają się, gdy wjeżdża na niego kolejny, jasny ekran.
 * Postęp (0–1) trafia do zmiennej CSS --p.
 */
export default function HeroStage({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // pierwszy ekran = dokładnie okno minus pasek nawigacji (bez „wystającej” jasnej karty).
    // Na telefonie pomijamy drobne zmiany wysokości (chowający się pasek przeglądarki).
    let lastW = 0;
    let lastH = 0;
    const fit = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w === lastW && Math.abs(h - lastH) < 120) return;
      lastW = w;
      lastH = h;
      const nav = document.querySelector(".nav") as HTMLElement | null;
      el.style.setProperty("--hero-h", `${h - (nav?.offsetHeight ?? 64)}px`);
    };
    fit();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      window.addEventListener("resize", fit);
      return () => window.removeEventListener("resize", fit);
    }
    let raf = 0;
    const update = () => {
      raf = 0;
      const h = el.offsetHeight || window.innerHeight;
      const t = Math.min(1, Math.max(0, window.scrollY / (h * 0.9)));
      // łagodny start i koniec: rogi zaczynają się zaokrąglać dopiero w ruchu
      const p = t * t * (3 - 2 * t);
      el.style.setProperty("--p", p.toFixed(4));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    const onResize = () => {
      fit();
      onScroll();
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <div className="hs" ref={ref}>
      {children}
    </div>
  );
}
