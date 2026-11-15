// Park maszynowy i baza materiałów drukarza.
// Strukturalne listy (machines, stock) są źródłem prawdy; stare pola (printers, materials, buildVolume)
// wyliczamy z nich, żeby dopasowanie zleceń, filtry i karty działały bez zmian.
import type { MakerProfile, Machine, PrintTech, StockMaterial } from "./types";

type Preset = Omit<Machine, "id" | "count">;

/** Popularne drukarki – wybór z listy wypełnia pole robocze i parametry (można je zmienić). */
export const PRINTER_PRESETS: Preset[] = [
  { name: "Bambu Lab X1 Carbon", tech: "FDM", build: [256, 256, 256], nozzle: 0.4, maxTemp: 300, enclosed: true, colors: 1 },
  { name: "Bambu Lab P1S", tech: "FDM", build: [256, 256, 256], nozzle: 0.4, maxTemp: 300, enclosed: true, colors: 1 },
  { name: "Bambu Lab P1P", tech: "FDM", build: [256, 256, 256], nozzle: 0.4, maxTemp: 300, enclosed: false, colors: 1 },
  { name: "Bambu Lab A1", tech: "FDM", build: [256, 256, 256], nozzle: 0.4, maxTemp: 300, enclosed: false, colors: 1 },
  { name: "Bambu Lab A1 mini", tech: "FDM", build: [180, 180, 180], nozzle: 0.4, maxTemp: 300, enclosed: false, colors: 1 },
  { name: "Bambu Lab H2D", tech: "FDM", build: [350, 320, 325], nozzle: 0.4, maxTemp: 350, enclosed: true, colors: 2 },
  { name: "Prusa MK4S", tech: "FDM", build: [250, 210, 220], nozzle: 0.4, maxTemp: 290, enclosed: false, colors: 1 },
  { name: "Prusa Core One", tech: "FDM", build: [250, 220, 270], nozzle: 0.4, maxTemp: 290, enclosed: true, colors: 1 },
  { name: "Prusa XL", tech: "FDM", build: [360, 360, 360], nozzle: 0.4, maxTemp: 290, enclosed: false, colors: 1 },
  { name: "Creality K1 Max", tech: "FDM", build: [300, 300, 300], nozzle: 0.4, maxTemp: 300, enclosed: true, colors: 1 },
  { name: "Creality Ender-3 V3", tech: "FDM", build: [220, 220, 250], nozzle: 0.4, maxTemp: 300, enclosed: false, colors: 1 },
  { name: "Voron 2.4 350", tech: "FDM", build: [350, 350, 340], nozzle: 0.4, maxTemp: 300, enclosed: true, colors: 1 },
  { name: "Elegoo Saturn 4 Ultra", tech: "MSLA", build: [218, 123, 220], resolution: 19 },
  { name: "Anycubic Photon Mono M7 Pro", tech: "MSLA", build: [223, 126, 230], resolution: 20 },
  { name: "Formlabs Form 4", tech: "SLA", build: [200, 125, 210], resolution: 50 },
  { name: "Formlabs Fuse 1+", tech: "SLS", build: [165, 165, 300] },
];

export const DIAMETERS = [1.75, 2.85];

const RESIN_RE = /saturn|mars|photon|form\s?\d|sonic|halot|resin|żywic/i;
const SLS_RE = /fuse|sls/i;

export function newId() {
  return Math.random().toString(36).slice(2, 10);
}

export function nums(s: string | undefined): number[] {
  return (s?.match(/\d+(?:[.,]\d+)?/g) ?? []).map((v) => Number(v.replace(",", "."))).slice(0, 3);
}

/** Drukarki do edycji: zapisane albo przepisane ze starego profilu (lista nazw + jedno pole robocze). */
export function machinesOf(m: MakerProfile): Machine[] {
  if (m.machines) return m.machines;
  const vol = nums(m.buildVolume);
  return m.printers.map((p, i) => {
    const count = Number(p.match(/[×x]\s*(\d+)\s*$/)?.[1]) || 1;
    const name = p.replace(/\s*[×x]\s*\d+\s*$/, "").trim();
    const preset = PRINTER_PRESETS.find((x) => x.name.toLowerCase() === name.toLowerCase());
    const tech: PrintTech = preset?.tech ?? (SLS_RE.test(name) ? "SLS" : RESIN_RE.test(name) ? "MSLA" : "FDM");
    const build = (preset?.build ?? (vol.length === 3 ? vol : [220, 220, 250])) as [number, number, number];
    return { ...preset, id: `p${i}`, name, tech, build, count, colors: /AMS|MMU|\dT\b|wielokolor/i.test(name) ? 4 : preset?.colors };
  });
}

/** Materiały do edycji: zapisane albo przepisane ze starej listy typów. */
export function stockOf(m: MakerProfile): StockMaterial[] {
  if (m.stock) return m.stock;
  return m.materials.map((type, i) => ({ id: `m${i}`, type, brand: "", colorName: "", color: "#9a9890", inStock: true }));
}

export const fmtBuild = (b: [number, number, number]) => `${b[0]} × ${b[1]} × ${b[2]} mm`;

/** Uzupełnia stare pola profilu na podstawie list maszyn i materiałów. */
export function withDerived(m: MakerProfile): MakerProfile {
  const out = { ...m };
  if (m.machines) {
    out.printers = m.machines.map((x) => `${x.name}${(x.colors ?? 1) > 1 ? " · wielokolor" : ""}${x.count > 1 ? ` × ${x.count}` : ""}`);
    const biggest = [...m.machines].sort((a, b) => b.build[0] * b.build[1] * b.build[2] - a.build[0] * a.build[1] * a.build[2])[0];
    out.buildVolume = biggest ? fmtBuild(biggest.build) : "";
  }
  if (m.stock) out.materials = Array.from(new Set(m.stock.filter((s) => s.inStock).map((s) => s.type)));
  return out;
}
