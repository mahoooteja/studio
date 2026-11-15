"use client";
import { useEffect } from "react";
import Lenis from "lenis";

const NAV = 64;

/**
 * Przewijanie z lekkim oporem i sprężynowaniem (Lenis) + kontrolowane przejście
 * z pierwszego ekranu na jasną kartę: gdy przewijanie zatrzyma się „pomiędzy”,
 * strona sama płynnie dojeżdża do karty (w dół) albo z powrotem na górę (w górę).
 * Dotyk zostaje natywny (z tym samym dociąganiem). Wyłączone przy „ogranicz ruch”.
 */
export default function SmoothScroll() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const lenis = new Lenis({
      lerp: 0.085, // im mniej, tym dłuższe „dojeżdżanie”
      wheelMultiplier: 0.82, // opór: trzeba przewinąć odrobinę więcej
      anchors: { offset: -NAV },
    });
    let raf = 0;
    const loop = (t: number) => {
      lenis.raf(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    // ── dociąganie między pierwszym ekranem a jasną kartą ──
    let lastY = window.scrollY;
    let dir = 0;
    let idle: ReturnType<typeof setTimeout> | undefined;
    let snapping = false;
    let touching = false;
    const onTouchStart = () => {
      touching = true;
      clearTimeout(idle);
    };
    const onTouchEnd = () => {
      touching = false;
      clearTimeout(idle);
      idle = setTimeout(snap, 220);
    };
    const ease = (t: number) => 1 - Math.pow(1 - t, 4);
    const snap = () => {
      const card = document.getElementById("jak-to-dziala");
      if (!card || snapping || touching) return;
      const target = card.getBoundingClientRect().top + window.scrollY - NAV;
      const y = window.scrollY;
      if (y <= 2 || y >= target - 2) return; // już na miejscu
      // w dół: wystarczy lekko ruszyć (8%); w górę: wystarczy cofnąć się o 8%
      const goDown = dir > 0 ? y > target * 0.08 : y > target * 0.92;
      snapping = true;
      lenis.scrollTo(goDown ? target : 0, {
        duration: 1.1,
        easing: ease,
        lock: true,
        onComplete: () => {
          snapping = false;
        },
      });
    };
    const onScroll = () => {
      const y = window.scrollY;
      if (y !== lastY) dir = y > lastY ? 1 : -1;
      lastY = y;
      if (snapping) return;
      clearTimeout(idle);
      idle = setTimeout(snap, 140);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(idle);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchend", onTouchEnd);
      lenis.destroy();
    };
  }, []);
  return null;
}
