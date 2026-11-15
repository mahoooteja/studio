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
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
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
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <div className="hs" ref={ref}>
      {children}
    </div>
  );
}
