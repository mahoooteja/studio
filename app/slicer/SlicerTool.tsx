"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { slicerOrderAction } from "@/app/actions";
import { uploadFiles } from "@/lib/upload-client";
import { stashOrder, takeStash } from "@/lib/order-stash";
import type { SlicerSummary } from "@/lib/types";
import {
  DEFAULT_SETTINGS,
  MATERIALS,
  MULTI_MODES,
  PROFILES,
  formatDuration,
  rotate90,
  type MaterialId,
  type MultiMode,
  type PrintSettings,
  type SpeedProfile,
  type SupportType,
} from "@/lib/slicer/estimate";
import { ACCEPT, PALETTE, loadModel, mergeModels, type Model } from "@/lib/slicer/load";
import { BEDS, itemTriangles } from "@/lib/slicer/arrange";
import { canSplitByColor, checkFileLayout, evaluate, layout, type Filament, type Plan, type PlanInput, type PlacementMode, type PlateMode } from "@/lib/slicer/plan";
import type { BedRect } from "./Viewer";

const Viewer = dynamic(() => import("./Viewer"), { ssr: false, loading: () => <div className="viewer" /> });

const UNITS = { mm: 1, cm: 10, m: 1000, in: 25.4 } as const;
type Unit = keyof typeof UNITS;
type Turn = "x+" | "x-" | "y+" | "y-";
const PLATE_GAP = 40; // odstęp między stołami w podglądzie (mm)

const fmt = (v: number, d = 0) => v.toLocaleString("pl-PL", { minimumFractionDigits: d, maximumFractionDigits: d });
const grams = (v: number) => `${fmt(v, v < 10 ? 1 : 0)} g`;
/** Polska odmiana: 1 stół, 2–4 stoły, 5+ stołów. */
const plural = (n: number, one: string, few: string, many: string) =>
  n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;
const plates = (n: number) => `${n} ${plural(n, "stół", "stoły", "stołów")}`;

/** Kolor sRGB (#rrggbb) → liniowy RGB dla WebGL. */
function linear(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
}

type Results = { plan: Plan; other: Plan | null };

/** Materiał z kalkulatora → nazwa w zamówieniach. */
const ORDER_MATERIAL: Record<string, string> = { PLA: "PLA", PETG: "PETG", ABS: "ABS", ASA: "ASA", TPU: "TPU 95A", PA: "PA", PC: "PC" };

type Account = { id: string } | null;

export default function SlicerTool({
  account = null,
  blob = false,
  resume = false,
  remote,
}: {
  account?: Account;
  blob?: boolean;
  resume?: boolean;
  remote?: { url: string; name: string };
}) {
  const router = useRouter();
  const sourceFiles = useRef<File[]>([]);
  const [ordering, setOrdering] = useState<string | null>(null);
  const [model, setModel] = useState<Model | null>(null);
  const [filaments, setFilaments] = useState<Filament[]>([]);
  const [groupFilament, setGroupFilament] = useState<number[]>([]);
  const [itemOverride, setItemOverride] = useState<(number | null)[]>([]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [unit, setUnit] = useState<Unit>("mm");
  const [settings, setSettings] = useState<PrintSettings>(DEFAULT_SETTINGS);
  const [mode, setMode] = useState<MultiMode>("ams");
  const [waste, setWaste] = useState<number>(MULTI_MODES.ams.waste);
  const [bedId, setBedId] = useState(BEDS[0].id);
  const [placement, setPlacement] = useState<PlacementMode>("file");
  const [plateMode, setPlateMode] = useState<PlateMode>("single");
  const [gap, setGap] = useState(6);
  const [results, setResults] = useState<Results | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [showOverhangs, setShowOverhangs] = useState(true);
  const [tab, setTab] = useState<"print" | "filament" | "bed">("print");
  const input = useRef<HTMLInputElement>(null);
  const appendNext = useRef(false);

  const bed = BEDS.find((b) => b.id === bedId) ?? BEDS[0];
  const set = <K extends keyof PrintSettings>(k: K, v: PrintSettings[K]) => setSettings((s) => ({ ...s, [k]: v }));

  // Skala jednostek + obroty użytkownika.
  const positions = useMemo(() => {
    if (!model) return null;
    let p = model.positions;
    const k = UNITS[unit];
    if (k !== 1) p = p.map((v) => v * k);
    for (const t of turns) p = rotate90(p, t[0] as "x" | "y", t[1] === "+" ? 1 : -1);
    return p;
  }, [model, unit, turns]);

  const itemTris = useMemo(() => (model ? itemTriangles(model.item, model.items.length) : []), [model]);

  // Grupy kolorów z pliku obecne w każdej części.
  const itemGroups = useMemo(() => {
    if (!model) return [];
    const sets = model.items.map(() => new Set<number>());
    for (let t = 0; t < model.item.length; t++) sets[model.item[t]].add(model.group[t]);
    return sets.map((s) => Array.from(s));
  }, [model]);

  const planInput = useMemo<PlanInput | null>(() => {
    if (!model || !positions || !filaments.length) return null;
    const fil = (g: number) => Math.min(filaments.length - 1, groupFilament[g] ?? 0);
    const triFilament = new Uint8Array(model.group.length);
    for (let t = 0; t < triFilament.length; t++) triFilament[t] = itemOverride[model.item[t]] ?? fil(model.group[t]);
    const objItem = new Array<number>(model.objectBase.length).fill(-1);
    for (let t = 0; t < model.object.length; t++) if (objItem[model.object[t]] < 0) objItem[model.object[t]] = model.item[t];
    const objectFilament = model.objectBase.map((g, o) => itemOverride[objItem[o]] ?? fil(g));
    const itemFilament = model.items.map((_, i) => {
      if (itemOverride[i] != null) return itemOverride[i];
      const fs = new Set(itemGroups[i].map(fil));
      return fs.size === 1 ? [...fs][0] : null;
    });
    return { positions, itemTris, itemNames: model.items.map((i) => i.name), object: model.object, triFilament, objectFilament, itemFilament, filaments };
  }, [model, positions, filaments, groupFilament, itemOverride, itemTris, itemGroups]);

  const splittable = planInput ? canSplitByColor(planInput) : false;
  const effPlateMode: PlateMode = splittable ? plateMode : "single";
  const effPlacement: PlacementMode = effPlateMode === "perColor" ? "auto" : placement;

  // Układ zależy tylko od geometrii, stołu i przypisań części – nie od ustawień druku.
  const lay = useMemo(() => (planInput ? layout(planInput, bed, effPlacement, effPlateMode, gap) : null), [planInput, bed, effPlacement, effPlateMode, gap]);
  const otherLay = useMemo(() => {
    if (!planInput || !splittable) return null;
    return effPlateMode === "perColor" ? layout(planInput, bed, placement, "single", gap) : layout(planInput, bed, "auto", "perColor", gap);
  }, [planInput, splittable, effPlateMode, bed, placement, gap]);
  const fileCheck = useMemo(() => (planInput && effPlacement === "file" ? checkFileLayout(planInput, bed) : null), [planInput, effPlacement, bed]);

  useEffect(() => {
    if (!planInput || !lay) return setResults(null);
    setBusy(true);
    const id = setTimeout(() => {
      try {
        const s = { ...settings, material: filaments[0]?.material ?? settings.material };
        const plan = evaluate(planInput, lay.plates, lay.oversize, bed, s, mode, waste);
        const other = otherLay ? evaluate(planInput, otherLay.plates, otherLay.oversize, bed, s, mode, waste) : null;
        setResults({ plan, other });
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Nie udało się przeanalizować modelu.");
      } finally {
        setBusy(false);
      }
    }, 60);
    return () => clearTimeout(id);
  }, [planInput, lay, otherLay, settings, mode, waste, bed, filaments]);

  // Dane do podglądu: stoły obok siebie.
  const view = useMemo(() => {
    const plan = results?.plan;
    if (!plan || !plan.plates.length) return null;
    const n = plan.plates.reduce((a, p) => a + p.positions.length, 0);
    const pos = new Float32Array(n);
    const col = new Float32Array(n / 3);
    const ov = new Uint8Array(n / 9);
    const lin = filaments.map((f) => linear(f.color));
    const beds: BedRect[] = [];
    let o = 0, t = 0;
    plan.plates.forEach((p, i) => {
      const ox = i * (bed.w + PLATE_GAP);
      beds.push({ x: ox, y: 0, w: bed.w, d: bed.d, label: p.label });
      for (let k = 0; k < p.positions.length; k += 3) {
        pos[o + k] = p.positions[k] + ox;
        pos[o + k + 1] = p.positions[k + 1];
        pos[o + k + 2] = p.positions[k + 2];
      }
      o += p.positions.length;
      for (let q = 0; q < p.triFilament.length; q++, t++) {
        const c = lin[p.triFilament[q]] ?? lin[0];
        col[t * 3] = c[0];
        col[t * 3 + 1] = c[1];
        col[t * 3 + 2] = c[2];
        ov[t] = p.est.overhang[q];
      }
    });
    return { pos, col, ov, beds };
  }, [results, filaments, bed]);

  const open = useCallback(async (list: FileList | File[] | undefined | null, append: boolean) => {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    setError(null);
    setLoading(files.some((f) => /\.(step|stp)$/i.test(f.name)) ? "Wczytywanie STEP (pierwszy raz pobiera moduł CAD)…" : "Wczytywanie modelu…");
    try {
      sourceFiles.current = append ? [...sourceFiles.current, ...files] : files;
      let m: Model | null = null;
      for (const f of files) {
        const part = await loadModel(f);
        m = m ? mergeModels(m, part) : part;
      }
      const fromGroups = (gs: Model["groups"], offset: number) =>
        gs.map((g, i) => ({ label: g.label, color: g.color || PALETTE[(offset + i) % PALETTE.length], material: "PLA" as MaterialId }));
      setModel((prev) => {
        const keep = append && prev;
        const next = keep ? mergeModels(prev, m!) : m!;
        const pg = keep ? prev.groups.length : 0;
        const pi = keep ? prev.items.length : 0;
        setFilaments((old) => {
          const base = keep ? old : [];
          // nowe grupy dostają nowe filamenty
          const added = fromGroups(next.groups.slice(pg), base.length);
          setGroupFilament((gf) => [...(keep ? gf.slice(0, pg) : []), ...added.map((_, i) => base.length + i)]);
          return [...base, ...added];
        });
        setItemOverride((ov) => [...(keep ? ov.slice(0, pi) : []), ...next.items.slice(pi).map(() => null)]);
        return next;
      });
      if (!append) {
        setTurns([]);
        setUnit("mm");
        setPlacement("file");
        setPlateMode("single");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nie udało się wczytać pliku.");
    } finally {
      setLoading(null);
    }
  }, []);

  const pick = (append: boolean) => {
    appendNext.current = append;
    input.current?.click();
  };
  const setFilament = (i: number, patch: Partial<Filament>) => setFilaments((fs) => fs.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const addFilament = () =>
    setFilaments((fs) => [...fs, { label: `Filament ${fs.length + 1}`, color: PALETTE[fs.length % PALETTE.length], material: fs[fs.length - 1]?.material ?? "PLA" }]);

  const plan = results?.plan;
  const other = results?.other;
  const q = settings.quantity;
  const usedFilaments = plan ? plan.grams.map((g, i) => (g > 0.0001 ? i : -1)).filter((i) => i >= 0) : [];
  const multi = usedFilaments.length > 1;
  const one = plan && plan.plates.length === 1 ? plan.plates[0] : null;
  const supportGrams = plan ? plan.plates.reduce((a, p) => a + (p.est.support / 1000) * MATERIALS[filaments[p.cs.main]?.material ?? "PLA"].density, 0) : 0;
  const totalGrams = plan ? plan.grams.reduce((a, g) => a + g, 0) + plan.wasteGrams : 0;
  const extraSeconds = plan ? plan.plates.reduce((a, p) => a + p.cs.extraSeconds, 0) : 0;
  const names = model?.items.map((i) => i.name) ?? [];
  const singleTotal = other && effPlateMode === "perColor" ? other : plan;
  const perColorTotal = other && effPlateMode === "perColor" ? plan : other;

  // ── „Dodaj do zamówienia” ──
  const summary = (): SlicerSummary | null => {
    if (!plan || !model) return null;
    return {
      modelName: model.name,
      seconds: plan.seconds * q,
      grams: totalGrams * q,
      meters: plan.meters * q,
      plates: plan.plates.length,
      changes: plan.changes * q,
      quantity: q,
      layerHeight: settings.layerHeight,
      infill: settings.infill,
      walls: settings.walls,
      supports: settings.supports,
      profile: settings.profile,
      size: one ? (one.est.size.map((v) => Math.round(v * 10) / 10) as [number, number, number]) : undefined,
      filaments: (usedFilaments.length ? usedFilaments : [0]).map((i) => ({
        label: filaments[i]?.label ?? `Filament ${i + 1}`,
        color: filaments[i]?.color ?? "#888888",
        material: ORDER_MATERIAL[filaments[i]?.material ?? "PLA"] ?? "PLA",
        grams: (plan.grams[i] ?? 0) * q,
      })),
    };
  };

  async function submitOrder(s: SlicerSummary, files: File[]) {
    if (!account) return;
    try {
      setOrdering(files.length ? "Wysyłanie plików modelu…" : "Tworzenie zamówienia…");
      const attached = files.length ? await uploadFiles(files, { blob, userId: account.id, onProgress: (_, p) => setOrdering(`Wysyłanie plików modelu… ${p}%`) }) : [];
      setOrdering("Tworzenie zamówienia…");
      const res = await slicerOrderAction({ slicer: s, files: attached });
      if (res.error || !res.id) throw new Error(res.error || "Nie udało się utworzyć zamówienia.");
      router.push(`/zamow/${res.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nie udało się utworzyć zamówienia.");
      setOrdering(null);
    }
  }

  async function addToOrder() {
    const s = summary();
    if (!s) return;
    if (!account) {
      // zapamiętaj pracę i wróć tu po zalogowaniu
      try {
        await stashOrder(s, sourceFiles.current);
      } catch {}
      router.push(`/logowanie?next=${encodeURIComponent("/slicer?wznow=1")}`);
      return;
    }
    await submitOrder(s, sourceFiles.current);
  }

  // powrót po logowaniu: dokończ „Dodaj do zamówienia”
  const resumed = useRef(false);
  useEffect(() => {
    if (!resume || !account || resumed.current) return;
    resumed.current = true;
    takeStash().then((st) => {
      if (st) submitOrder(st.slicer, st.files);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resume, account]);

  // model ze zlecenia: /slicer?plik=…
  const loadedRemote = useRef(false);
  useEffect(() => {
    if (!remote || loadedRemote.current) return;
    loadedRemote.current = true;
    setLoading("Pobieranie modelu ze zlecenia…");
    fetch(remote.url)
      .then((r) => {
        if (!r.ok) throw new Error("Nie udało się pobrać modelu.");
        return r.blob();
      })
      .then((b) => open([new File([b], remote.name)], false))
      .catch((e) => {
        setError(e instanceof Error ? e.message : "Nie udało się pobrać modelu.");
        setLoading(null);
      });
  }, [remote, open]);


  const warnings: { text: string; fix?: boolean }[] = [];
  if (fileCheck?.overlaps.length)
    warnings.push({ text: `Części nachodzą na siebie: ${fileCheck.overlaps.slice(0, 3).map(([a, b]) => `${names[a]} ↔ ${names[b]}`).join(", ")}${fileCheck.overlaps.length > 3 ? "…" : ""}`, fix: true });
  if (fileCheck && !fileCheck.fits) warnings.push({ text: `Nie mieści się na stole ${bed.w} × ${bed.d} mm`, fix: true });
  if (fileCheck?.tooTall.length) warnings.push({ text: `Za wysokie (max ${bed.h} mm): ${fileCheck.tooTall.map((i) => names[i]).join(", ")}` });
  if (plan?.oversize.length) warnings.push({ text: `Za duże na ten stół: ${plan.oversize.map((i) => names[i]).join(", ")}` });
  if (plan && mode === "manual" && multi && plan.plates.some((p) => p.cs.mixedLayers > 0))
    warnings.push({ text: "Kilka kolorów w jednej warstwie — ręczna zmiana nie wystarczy" });
  for (const w of new Set(plan?.plates.flatMap((p) => p.est.warnings) ?? [])) warnings.push({ text: w });

  const TABS = [
    ["print", "Druk"],
    ["filament", "Filamenty"],
    ["bed", "Stół"],
  ] as const;

  return (
    <div className="sl">
      {ordering && (
        <div className="order-overlay" role="status">
          <span className="spinner" /> {ordering}
        </div>
      )}
      <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { open(e.target.files, appendNext.current); e.target.value = ""; }} />

      {/* ---------- Menu po lewej ---------- */}
      <aside className="sl-side panel">
        <div className="sl-tabs" role="tablist">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>
              {label}
              {id === "filament" && multi && <span className="sl-badge">{usedFilaments.length}</span>}
              {id === "bed" && plan && plan.plates.length > 1 && <span className="sl-badge">{plan.plates.length}</span>}
            </button>
          ))}
        </div>

        <div className="sl-side-body">
          {tab === "print" && (
            <>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="quantity">Ilość</label>
                  <input className="input" id="quantity" type="number" min={1} max={1000} value={q}
                    onChange={(e) => set("quantity", Math.max(1, Math.min(1000, Math.round(+e.target.value) || 1)))} />
                </div>
                <div className="field">
                  <label htmlFor="layerHeight">Warstwa</label>
                  <select className="select" id="layerHeight" value={settings.layerHeight} onChange={(e) => set("layerHeight", +e.target.value)}>
                    {[0.08, 0.12, 0.16, 0.2, 0.24, 0.28].map((v) => <option key={v} value={v}>{v} mm</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="walls">Ścianki</label>
                  <select className="select" id="walls" value={settings.walls} onChange={(e) => set("walls", +e.target.value)}>
                    {[1, 2, 3, 4, 5, 6].map((v) => <option key={v}>{v}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="unit">Jednostki pliku</label>
                  <select className="select" id="unit" value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
                    <option value="mm">mm</option>
                    <option value="cm">cm</option>
                    <option value="m">m</option>
                    <option value="in">cale</option>
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="infill">Wypełnienie <b className="sl-val">{settings.infill}%</b></label>
                <input id="infill" className="range" type="range" min={0} max={100} step={5} value={settings.infill} onChange={(e) => set("infill", +e.target.value)} />
              </div>

              <div className="field">
                <span className="label">Prędkość</span>
                <div className="sl-pills">
                  {(Object.keys(PROFILES) as SpeedProfile[]).map((p) => (
                    <button key={p} type="button" className={settings.profile === p ? "on" : ""} title={PROFILES[p].hint} onClick={() => set("profile", p)}>
                      {p === "fast" ? "Szybka" : "Zwykła"}
                    </button>
                  ))}
                </div>
                <span className="hint">{PROFILES[settings.profile].hint}</span>
              </div>

              <div className="field">
                <span className="label">Podpory</span>
                <div className="sl-pills">
                  {([["none", "Brak"], ["normal", "Zwykłe"], ["tree", "Drzewka"]] as [SupportType, string][]).map(([v, l]) => (
                    <button key={v} type="button" className={settings.supports === v ? "on" : ""} onClick={() => set("supports", v)}>{l}</button>
                  ))}
                </div>
              </div>

              {settings.supports !== "none" && (
                <div className="field">
                  <label htmlFor="supportAngle">Podpory poniżej <b className="sl-val">{settings.supportAngle}°</b></label>
                  <input id="supportAngle" className="range" type="range" min={20} max={70} step={5} value={settings.supportAngle} onChange={(e) => set("supportAngle", +e.target.value)} />
                </div>
              )}
            </>
          )}

          {tab === "filament" && (
            <>
              {!model && <p className="hint">Najpierw wgraj model.</p>}
              {model && (
                <>
                  <div className="field">
                    <span className="label">Filamenty</span>
                    <ul className="sl-list">
                      {filaments.map((f, i) => (
                        <li key={i} className="sl-fil">
                          <input type="color" className="color-input" value={f.color} aria-label={`Kolor: ${f.label}`} onChange={(e) => setFilament(i, { color: e.target.value })} />
                          <input className="input input-sm" value={f.label} aria-label="Nazwa" onChange={(e) => setFilament(i, { label: e.target.value })} />
                          <select className="select select-sm" value={f.material} aria-label="Materiał" onChange={(e) => setFilament(i, { material: e.target.value as MaterialId })}>
                            {Object.entries(MATERIALS).map(([id, m]) => <option key={id} value={id}>{m.name}</option>)}
                          </select>
                        </li>
                      ))}
                    </ul>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={addFilament}>+ Filament</button>
                  </div>

                  <div className="field">
                    <span className="label">Części</span>
                    <ul className="sl-list">
                      {model.items.map((it, i) => {
                        const fromFile = itemGroups[i] ?? [];
                        const fileFils = new Set(fromFile.map((g) => groupFilament[g]));
                        const current = itemOverride[i];
                        const shown = current ?? (fileFils.size > 1 ? null : groupFilament[fromFile[0]] ?? 0);
                        return (
                          <li key={i} className="sl-part">
                            <i className={`dot${shown === null ? " multi" : ""}`} style={shown !== null ? { background: filaments[shown]?.color } : undefined} />
                            <span className="ellipsis" title={it.name}>{it.name}</span>
                            <select className="select select-sm" value={current === null ? "file" : String(current)} aria-label={`Filament: ${it.name}`}
                              onChange={(e) => setItemOverride((ov) => ov.map((v, j) => (j === i ? (e.target.value === "file" ? null : +e.target.value) : v)))}>
                              <option value="file">{fileFils.size > 1 ? `Z pliku (${fileFils.size} kolory)` : "Z pliku"}</option>
                              {filaments.map((f, j) => <option key={j} value={j}>{f.label}</option>)}
                            </select>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  {multi && (
                    <div className="field">
                      <span className="label">Zmiana koloru</span>
                      <div className="sl-pills">
                        {(Object.keys(MULTI_MODES) as MultiMode[]).map((m) => (
                          <button key={m} type="button" className={mode === m ? "on" : ""} title={MULTI_MODES[m].hint} onClick={() => { setMode(m); setWaste(MULTI_MODES[m].waste); }}>
                            {m === "ams" ? "AMS / MMU" : m === "toolchanger" ? "Wiele głowic" : "Ręcznie"}
                          </button>
                        ))}
                      </div>
                      {mode !== "manual" && (
                        <div className="sl-inline">
                          <label htmlFor="waste">Odpad na zmianę</label>
                          <input id="waste" className="input input-sm" type="number" min={0} max={5} step={0.05} value={waste}
                            onChange={(e) => setWaste(Math.max(0, Math.min(5, +e.target.value || 0)))} />
                          <span className="dim">g</span>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {tab === "bed" && (
            <>
              <div className="field">
                <label htmlFor="bed">Drukarka</label>
                <select className="select" id="bed" value={bedId} onChange={(e) => setBedId(e.target.value)}>
                  {BEDS.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <div className="field">
                <span className="label">Kolory</span>
                <div className="sl-pills">
                  <button type="button" className={effPlateMode === "single" ? "on" : ""} onClick={() => setPlateMode("single")}>Razem</button>
                  <button type="button" className={effPlateMode === "perColor" ? "on" : ""} disabled={!splittable} onClick={() => setPlateMode("perColor")}>Osobne stoły</button>
                </div>
                <span className="hint">{splittable ? "Osobne stoły: każdy kolor drukuje się osobno, bez zmian koloru." : "Osobne stoły wymagają części w różnych kolorach."}</span>
              </div>
              {effPlacement === "auto" && (
                <div className="sl-inline">
                  <label htmlFor="gap">Odstęp między częściami</label>
                  <input id="gap" className="input input-sm" type="number" min={1} max={30} step={1} value={gap} onChange={(e) => setGap(Math.max(1, Math.min(30, Math.round(+e.target.value) || 1)))} />
                  <span className="dim">mm</span>
                </div>
              )}

              {singleTotal && perColorTotal && (
                <div className="sl-compare">
                  <button type="button" className={effPlateMode === "single" ? "on" : ""} onClick={() => setPlateMode("single")}>
                    <span>Razem</span>
                    <b>{formatDuration(singleTotal.seconds * q)}</b>
                    <small>odpad {grams(singleTotal.wasteGrams * q)}</small>
                  </button>
                  <button type="button" className={effPlateMode === "perColor" ? "on" : ""} onClick={() => setPlateMode("perColor")}>
                    <span>Osobne stoły</span>
                    <b>{formatDuration(perColorTotal.seconds * q)}</b>
                    <small>{plates(perColorTotal.plates.length)}</small>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </aside>

      {/* ---------- Środek: model ---------- */}
      <div className="sl-main">
        <div
          className={`panel sl-stage${drag ? " drag" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            open(e.dataTransfer.files, false);
          }}
        >
          {view ? (
            <div className="viewer-wrap">
              <Viewer positions={view.pos} overhang={view.ov} showOverhangs={showOverhangs} colors={view.col} beds={view.beds} />
              <div className="sl-overlay mono">
                <span className="ellipsis">{model?.name}</span>
                {plan && plan.plates.length > 1 && plan.plates.map((p, i) => <span key={p.label}>Stół {i + 1}</span>)}
              </div>
            </div>
          ) : model ? (
            <div className="viewer" />
          ) : (
            <button type="button" className="drop-cta sl-drop" onClick={() => pick(false)} disabled={!!loading}>
              <svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden>
                <path d="M20 26V8M13 15l7-7 7 7" />
                <path d="M6 26v6h28v-6" />
              </svg>
              <b>Upuść plik albo kliknij</b>
              <span className="mono dim">STL · 3MF · STEP · możesz wybrać kilka plików</span>
            </button>
          )}
          {(loading || busy) && (
            <div className="viewer-status mono">
              <span className="spinner" /> {loading ?? "Liczę…"}
            </div>
          )}

          {model && (
            <div className="sl-toolbar">
              <div className="tool-group" role="group" aria-label="Obrót">
                <span className="mono dim">Obróć</span>
                {(["x+", "x-", "y+", "y-"] as Turn[]).map((t) => (
                  <button key={t} type="button" className="btn btn-sm" onClick={() => setTurns((v) => [...v, t])} title={`90° wokół osi ${t[0].toUpperCase()}`}>
                    {t[0].toUpperCase()} {t[1] === "+" ? "↻" : "↺"}
                  </button>
                ))}
                {turns.length > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTurns([])}>Reset</button>}
              </div>
              <div className="tool-group" role="group" aria-label="Ułożenie">
                <span className="mono dim">Na stole</span>
                <div className="sl-pills sm">
                  <button type="button" className={effPlacement === "file" ? "on" : ""} disabled={effPlateMode === "perColor"} onClick={() => setPlacement("file")}>Jak w pliku</button>
                  <button type="button" className={effPlacement === "auto" ? "on" : ""} onClick={() => setPlacement("auto")}>Rozmieść</button>
                </div>
              </div>
              <div className="tool-group">
                <label className="check">
                  <input type="checkbox" checked={showOverhangs} onChange={(e) => setShowOverhangs(e.target.checked)} />
                  <span>Nawisy <i className="swatch" /></span>
                </label>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => pick(true)}>+ Część</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => pick(false)}>Nowy plik</button>
              </div>
            </div>
          )}
        </div>

        {error && <div className="alert" role="alert">{error}</div>}

        {warnings.map((w) => (
          <div key={w.text} className="alert warn sl-warn">
            <span>{w.text}</span>
            {w.fix && <button type="button" className="btn btn-sm" onClick={() => setPlacement("auto")}>Rozmieść</button>}
          </div>
        ))}

        {plan && (
          <div className="sl-summary">
            <div className="sl-kpi">
              <span>Czas</span>
              <b>{formatDuration(plan.seconds * q)}</b>
              <small>
                {plan.plates.length > 1 ? plates(plan.plates.length) : extraSeconds > 0 ? `zmiany koloru ${formatDuration(extraSeconds * q)}` : q > 1 ? `${q} szt.` : " "}
              </small>
            </div>
            <div className="sl-kpi">
              <span>Filament</span>
              <b>{grams(totalGrams * q)}</b>
              <small>{fmt(plan.meters * q, 1)} m</small>
            </div>
            <div className="sl-kpi">
              <span>Podpory</span>
              <b>{settings.supports === "none" ? "—" : grams(supportGrams * q)}</b>
              <small>{settings.supports === "none" ? "wyłączone" : supportGrams > 0 ? " " : "niepotrzebne"}</small>
            </div>
            {multi && (
              <div className="sl-kpi">
                <span>Odpad</span>
                <b>{grams(plan.wasteGrams * q)}</b>
                <small>{fmt(plan.changes * q)} {plural(plan.changes * q, "zmiana", "zmiany", "zmian")} koloru</small>
              </div>
            )}
          </div>
        )}

        {plan && multi && (
          <div className="sl-colors">
            {usedFilaments.map((i) => (
              <span key={i}>
                <i className="dot" style={{ background: filaments[i].color }} />
                {filaments[i].label} <b>{grams(plan.grams[i] * q)}</b>
              </span>
            ))}
          </div>
        )}

        {plan && plan.plates.length > 1 && (
          <div className="plates-table">
            <div className="mono dim"><span>Stół</span><span>Części</span><span>Czas</span><span>Filament</span><span>Zmiany</span></div>
            {plan.plates.map((p) => (
              <div key={p.label}>
                <span className="ellipsis">{p.label}</span>
                <span>{p.items.length}</span>
                <span>{formatDuration(p.seconds * q)}</span>
                <span>{grams((p.grams.reduce((a, g) => a + g, 0) + p.wasteGrams) * q)}</span>
                <span>{fmt(p.cs.changes * q)}</span>
              </div>
            ))}
          </div>
        )}

        {one && (
          <details className="sl-details">
            <summary className="mono">Szczegóły</summary>
            <div className="specs">
              <div><span className="mono dim">Wymiary</span><div className="v">{one.est.size.map((v) => fmt(v, 1)).join(" × ")} mm</div></div>
              <div><span className="mono dim">Objętość</span><div className="v">{fmt(one.est.volume / 1000, 1)} cm³</div></div>
              <div><span className="mono dim">Warstwy</span><div className="v">{fmt(one.est.layers)}</div></div>
              <div><span className="mono dim">Trójkąty</span><div className="v">{fmt(one.est.triangles)}</div></div>
              <div><span className="mono dim">Ścianki</span><div className="v">{fmt(one.est.shell / 1000, 1)} cm³</div></div>
              <div><span className="mono dim">Wypełnienie</span><div className="v">{fmt(one.est.infill / 1000, 1)} cm³</div></div>
              <div><span className="mono dim">Podpory</span><div className="v">{fmt(one.est.support / 1000, 1)} cm³</div></div>
              <div><span className="mono dim">Nawisy</span><div className="v">{fmt(one.est.overhangArea / 100, 1)} cm²</div></div>
            </div>
          </details>
        )}

        {plan && (
          <div className="sl-foot">
            <span className="mono dim">
              Szacunek ±20–30%. Dokładną cenę poda drukarz.
              {!account && " Zaloguj się przy dodawaniu — model i ustawienia poczekają."}
            </span>
            <button type="button" className="btn btn-primary" onClick={addToOrder} disabled={busy || !!ordering}>
              {ordering ? "Tworzenie zamówienia…" : "Dodaj do zamówienia →"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
