"use client";
import { useEffect, useRef, useState } from "react";

const STEPS: [string, string, string, string][] = [
  ["01", "Wgraj i policz", "Plik, pomysł albo model z kalkulatora. Od razu widzisz czas druku i ilość materiału.", "s01"],
  ["02", "Wybierz ofertę", "Dopasowani drukarze przysyłają cenę i termin. Porównujesz i wybierasz najlepszą.", "s02"],
  ["03", "Odbierz paczkę", "Duża seria? Kilku drukarzy drukuje naraz. Każdy etap akceptujesz Ty, potem oceniasz wydruk.", "s03"],
];
const STEP_MS = 4200;

/* ── podglądy ekranów Warstwy: ciemna karta, zielony akcent, prawdziwe dane z procesu ── */
function ArtCalc() {
  return (
    <div className="ui">
      <div className="ui-bar">
        <span className="ui-file">uchwyt.3mf</span>
        <span className="ui-dim">2.4 MB</span>
      </div>
      <div className="ui-calc">
        <svg viewBox="0 0 80 80" className="ui-model" aria-hidden>
          {Array.from({ length: 10 }, (_, i) => (
            <rect key={i} x={18 + Math.abs(i - 5) * 1.6} y={64 - i * 5} width={44 - Math.abs(i - 5) * 3.2} height="3.4" rx="1.2" style={{ animationDelay: `${0.15 + i * 0.12}s` }} />
          ))}
          <path d="M34 8h12v6l-6 6-6-6z" className="ui-nozzle" />
        </svg>
        <dl>
          <div style={{ animationDelay: "1.2s" }}><dt>Czas</dt><dd>2 h 14 min</dd></div>
          <div style={{ animationDelay: "1.5s" }}><dt>Filament</dt><dd>38 g PETG</dd></div>
          <div style={{ animationDelay: "1.8s" }}><dt>Warstwy</dt><dd>84</dd></div>
        </dl>
      </div>
      <span className="ui-btn">Dodaj do zamówienia</span>
    </div>
  );
}

function ArtOffers() {
  const rows: [string, string, string, string, boolean][] = [
    ["KW", "Kuba · Kraków", "68 zł", "94%", true],
    ["MK", "Marta · Wrocław", "74 zł", "88%", false],
    ["TL", "Tomasz · Gdańsk", "81 zł", "71%", false],
  ];
  return (
    <div className="ui">
      <div className="ui-bar">
        <span className="ui-file">Oferty · 3</span>
        <span className="ui-dim">uchwyt × 12</span>
      </div>
      <div className="ui-offers">
        {rows.map(([ini, who, price, fit, best], i) => (
          <div key={ini} className={`ui-offer${best ? " best" : ""}`} style={{ animationDelay: `${0.2 + i * 0.45}s` }}>
            <span className="ui-av">{ini}</span>
            <span className="ui-who">{who}</span>
            <span className="ui-fit">{fit}</span>
            <b>{price}</b>
          </div>
        ))}
      </div>
      <span className="ui-btn">Przyjmij ofertę</span>
    </div>
  );
}

function ArtDelivery() {
  return (
    <div className="ui">
      <div className="ui-bar">
        <span className="ui-file">WR-0042 · 120 szt.</span>
        <span className="ui-dim">3 drukarzy</span>
      </div>
      <div className="ui-split" aria-hidden>
        <i style={{ flex: 60 }} />
        <i style={{ flex: 40 }} />
        <i style={{ flex: 20 }} />
      </div>
      <div className="ui-split-l">
        <span>60</span>
        <span>40</span>
        <span>20</span>
      </div>
      <ol className="ui-steps">
        {["Przyjęte", "W druku", "Wysłane", "Odebrane ★ 5"].map((t, i) => (
          <li key={t} style={{ animationDelay: `${0.6 + i * 0.5}s` }}>
            <span className="ui-ck" />
            {t}
          </li>
        ))}
      </ol>
    </div>
  );
}

const ARTS = [ArtCalc, ArtOffers, ArtDelivery];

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
    <div ref={box} className={`contrast-cols three${still ? " still" : ""}${paused ? " paused" : ""}`} onMouseLeave={() => setPaused(false)}>
      {STEPS.map(([n, t, d, href], i) => {
        const Art = ARTS[i];
        const on = still || i === active;
        return (
          <div
            key={n}
            className={`contrast-col${on ? " on" : ""}`}
            onMouseEnter={() => {
              setActive(i);
              setPaused(true);
            }}
          >
            <a
              href={`#${href}`}
              onFocus={() => {
                setActive(i);
                setPaused(true);
              }}
            >
              <span className="step-bar" aria-hidden>
                <i key={on ? `on-${active}` : "off"} />
              </span>
              {/* key: przy każdej aktywacji animacja rusza od początku */}
              <span className="step-art" key={on ? `a-${active}` : "idle"}>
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
