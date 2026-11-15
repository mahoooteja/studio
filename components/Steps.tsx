"use client";
import { useEffect, useRef, useState } from "react";

const STEPS: [string, string, string][] = [
  ["01", "Zamówienia", "Plik, pomysł albo projekt prosto z kalkulatora."],
  ["02", "Drukarze", "Ludzie z maszynami w Twojej okolicy przysyłają oferty."],
  ["03", "Wspólny druk", "Duża seria? Kilku drukarzy drukuje równolegle."],
  ["04", "Kalkulator", "Czas, warstwy i materiał, zanim zapytasz."],
];
const STEP_MS = 3400;

/* ── ilustracje kroków: czysta kreska, zieleń tylko w tym, co się dzieje ── */
function ArtUpload() {
  return (
    <svg viewBox="0 0 240 160" aria-hidden>
      {/* dokument z zagiętym rogiem */}
      <g className="st-doc">
        <path d="M78 22h58l20 20v86H78z" className="st-l" />
        <path d="M136 22v20h20" className="st-l" />
        <text x="117" y="118" className="st-t c">uchwyt.3mf</text>
        {/* sześcian w dokumencie */}
        <g className="st-cube">
          <path d="M117 58l18 10v20l-18 10-18-10V68z" className="st-l" />
          <path d="M99 68l18 10 18-10M117 78v20" className="st-l" />
        </g>
      </g>
      {/* strzałka wysyłki i pasek postępu */}
      <path d="M190 112V62m-12 12l12-12 12 12" className="st-a st-arrow" />
      <rect x="40" y="140" width="160" height="4" rx="2" className="st-track" />
      <rect x="40" y="140" width="160" height="4" rx="2" className="st-fill" />
    </svg>
  );
}

function ArtOffers() {
  return (
    <svg viewBox="0 0 240 160" aria-hidden>
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${28 + i * 66} 70)`}>
          <rect width="52" height="58" rx="5" className="st-l" />
          <rect x="9" y="12" width="34" height="30" rx="2" className="st-l" />
          <path d="M14 36h24" className={i === 1 ? "st-a st-layer" : "st-l"} />
        </g>
      ))}
      {/* dymki z ofertami */}
      <g className="st-offer o1">
        <rect x="26" y="26" width="58" height="26" rx="13" className="st-tag" />
        <text x="55" y="43" className="st-t c">68 zł</text>
      </g>
      <g className="st-offer o2">
        <rect x="92" y="18" width="58" height="26" rx="13" className="st-tag acc" />
        <text x="121" y="35" className="st-t c w">3 dni</text>
      </g>
      <g className="st-offer o3">
        <rect x="158" y="26" width="58" height="26" rx="13" className="st-tag" />
        <text x="187" y="43" className="st-t c">74 zł</text>
      </g>
    </svg>
  );
}

function ArtSplit() {
  const ys = [34, 80, 126];
  return (
    <svg viewBox="0 0 240 160" aria-hidden>
      <rect x="20" y="58" width="44" height="44" rx="6" className="st-l" />
      <text x="42" y="84" className="st-t c">120</text>
      {ys.map((y, i) => (
        <g key={i}>
          <path d={`M64 80 C96 80 100 ${y} 132 ${y}`} className="st-path" />
          <circle r="4" className="st-dot" style={{ animationDelay: `${i * 0.35}s`, offsetPath: `path("M64 80 C96 80 100 ${y} 132 ${y}")` }} />
          <rect x="136" y={y - 15} width="40" height="30" rx="5" className="st-l" />
          <text x="184" y={y + 4} className="st-t">{["60", "40", "20"][i]} szt.</text>
        </g>
      ))}
    </svg>
  );
}

function ArtLayers() {
  return (
    <svg viewBox="0 0 240 160" aria-hidden>
      <path d="M40 128h120" className="st-l" />
      {Array.from({ length: 9 }, (_, i) => {
        const w = 70 - Math.abs(i - 4) * 5;
        return (
          <rect key={i} x={100 - w / 2} y={118 - i * 10} width={w} height="7" rx="2" className="st-lay" style={{ animationDelay: `${i * 0.22}s` }} />
        );
      })}
      {/* dysza nad modelem */}
      <g className="st-nozzle">
        <path d="M92 18h16v10l-8 8-8-8z" className="st-l" />
      </g>
      <g className="st-read">
        <text x="168" y="64" className="st-t">2 h 14 min</text>
        <text x="168" y="84" className="st-t">38 g PETG</text>
        <text x="168" y="104" className="st-t">84 warstwy</text>
      </g>
    </svg>
  );
}

const ARTS = [ArtUpload, ArtOffers, ArtSplit, ArtLayers];

export default function Steps() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [still, setStill] = useState(false);
  const visible = useRef(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setStill(true);
    const io = new IntersectionObserver(([e]) => (visible.current = e.isIntersecting), { threshold: 0.3 });
    if (box.current) io.observe(box.current);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (still || paused) return;
    const t = setInterval(() => {
      if (visible.current) setActive((a) => (a + 1) % STEPS.length);
    }, STEP_MS);
    return () => clearInterval(t);
  }, [still, paused]);

  return (
    <div
      ref={box}
      className={`contrast-cols${still ? " still" : ""}${paused ? " paused" : ""}`}
      onMouseLeave={() => setPaused(false)}
    >
      {STEPS.map(([n, t, d], i) => {
        const Art = ARTS[i];
        const on = still || i === active;
        return (
          <div key={n} className={`contrast-col${on ? " on" : ""}`} onMouseEnter={() => { setActive(i); setPaused(true); }}>
            <a href={`#s${n}`} onFocus={() => { setActive(i); setPaused(true); }}>
              <span className="step-bar" aria-hidden>
                <i key={on ? `on-${active}` : "off"} />
              </span>
              <span className="step-art">
                <Art />
              </span>
              <span className="contrast-n">{n}</span>
              <b>{t}</b>
              <p>{d}</p>
              <span className="contrast-go mono">
                Więcej <span aria-hidden>↓</span>
              </span>
            </a>
          </div>
        );
      })}
    </div>
  );
}
