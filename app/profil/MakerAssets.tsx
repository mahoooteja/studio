"use client";
import { useActionState, useEffect, useState, useTransition } from "react";
import {
  deleteMachineAction,
  deleteMaterialAction,
  saveMachineAction,
  saveMaterialAction,
  toggleMaterialAction,
} from "@/app/actions";
import Submit from "@/components/Submit";
import { DIAMETERS, PRINTER_PRESETS, fmtBuild } from "@/lib/maker";
import { MATERIALS, TECHS, type Machine, type PrintTech, type StockMaterial } from "@/lib/types";

/* ───────────── Drukarki ───────────── */

export function MachinesPanel({ machines }: { machines: Machine[] }) {
  const [editing, setEditing] = useState<string | null>(null); // id albo "new"
  const [pending, start] = useTransition();
  const total = machines.reduce((a, m) => a + m.count, 0);

  return (
    <div className="panel">
      <div className="panel-head">
        <span className="mono">Drukarki</span>
        <span className="mono dim">{total ? `${total} szt.` : "brak"}</span>
      </div>
      <div className="panel-body asset-body">
        {machines.length === 0 && editing !== "new" && <p className="muted">Dodaj drukarki, na których drukujesz — zamawiający zobaczą je w Twoim profilu.</p>}
        <ul className="asset-list">
          {machines.map((m) =>
            editing === m.id ? (
              <li key={m.id} className="asset-edit">
                <MachineForm machine={m} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <li key={m.id} className="asset-card">
                <div className="asset-main">
                  <b>{m.name}{m.count > 1 && <span className="asset-count"> × {m.count}</span>}</b>
                  <span className="asset-tags">
                    <span className="tag">{m.tech}</span>
                    <span>{fmtBuild(m.build)}</span>
                    {m.nozzle && <span>dysza {m.nozzle} mm</span>}
                    {m.maxTemp && <span>do {m.maxTemp}°C</span>}
                    {m.enclosed && <span>komora</span>}
                    {(m.colors ?? 1) > 1 && <span>{m.colors} kolory</span>}
                    {m.resolution && <span>{m.resolution} µm</span>}
                  </span>
                </div>
                <div className="asset-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(m.id)}>Edytuj</button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={pending}
                    onClick={() => confirm(`Usunąć ${m.name}?`) && start(async () => { await deleteMachineAction(m.id); })}>Usuń</button>
                </div>
              </li>
            ),
          )}
          {editing === "new" && (
            <li className="asset-edit">
              <MachineForm onDone={() => setEditing(null)} />
            </li>
          )}
        </ul>
        {editing === null && (
          <button type="button" className="btn btn-sm" onClick={() => setEditing("new")}>+ Dodaj drukarkę</button>
        )}
      </div>
    </div>
  );
}

function MachineForm({ machine, onDone }: { machine?: Machine; onDone: () => void }) {
  const [state, action] = useActionState(saveMachineAction, undefined);
  const [f, setF] = useState(() => ({
    name: machine?.name ?? "",
    tech: machine?.tech ?? ("FDM" as PrintTech),
    bx: machine?.build[0] ?? 256,
    by: machine?.build[1] ?? 256,
    bz: machine?.build[2] ?? 256,
    count: machine?.count ?? 1,
    nozzle: machine?.nozzle ?? 0.4,
    maxTemp: machine?.maxTemp ?? 300,
    enclosed: machine?.enclosed ?? false,
    colors: machine?.colors ?? 1,
    resolution: machine?.resolution ?? 50,
  }));
  const set = (patch: Partial<typeof f>) => setF((v) => ({ ...v, ...patch }));

  useEffect(() => {
    if (state?.ok) onDone();
  }, [state, onDone]);

  // wybór z listy popularnych drukarek wypełnia parametry
  const onName = (name: string) => {
    const p = PRINTER_PRESETS.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
    if (!p) return set({ name });
    set({
      name: p.name,
      tech: p.tech,
      bx: p.build[0],
      by: p.build[1],
      bz: p.build[2],
      nozzle: p.nozzle ?? f.nozzle,
      maxTemp: p.maxTemp ?? f.maxTemp,
      enclosed: p.enclosed ?? false,
      colors: p.colors ?? 1,
      resolution: p.resolution ?? f.resolution,
    });
  };
  const fdm = f.tech === "FDM";
  const resin = f.tech === "MSLA" || f.tech === "SLA";

  return (
    <form action={action} className="form asset-form">
      <input type="hidden" name="id" value={machine?.id ?? ""} />
      <div className="form-grid">
        <div className="field">
          <label htmlFor="m-name">Nazwa</label>
          <input className="input" id="m-name" name="name" list="printer-presets" value={f.name} onChange={(e) => onName(e.target.value)}
            placeholder="np. Bambu Lab P1S" required autoFocus autoComplete="off" />
          <datalist id="printer-presets">
            {PRINTER_PRESETS.map((p) => <option key={p.name} value={p.name} />)}
          </datalist>
        </div>
        <div className="field">
          <label htmlFor="m-tech">Technologia</label>
          <select className="select" id="m-tech" name="tech" value={f.tech} onChange={(e) => set({ tech: e.target.value as PrintTech })}>
            {Object.entries(TECHS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      </div>

      <div className="field">
        <span className="label">Pole robocze (mm)</span>
        <div className="xyz">
          {(["bx", "by", "bz"] as const).map((k, i) => (
            <label key={k}>
              <span>{"XYZ"[i]}</span>
              <input className="input" name={k} type="number" min={10} max={2000} value={f[k]} onChange={(e) => set({ [k]: +e.target.value })} required />
            </label>
          ))}
        </div>
      </div>

      <div className="form-grid three">
        <div className="field">
          <label htmlFor="m-count">Ile sztuk</label>
          <input className="input" id="m-count" name="count" type="number" min={1} max={200} value={f.count} onChange={(e) => set({ count: +e.target.value })} />
        </div>
        {fdm && (
          <>
            <div className="field">
              <label htmlFor="m-nozzle">Dysza (mm)</label>
              <select className="select" id="m-nozzle" name="nozzle" value={f.nozzle} onChange={(e) => set({ nozzle: +e.target.value })}>
                {[0.2, 0.4, 0.6, 0.8, 1].map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="m-temp">Max temp. (°C)</label>
              <input className="input" id="m-temp" name="maxTemp" type="number" min={150} max={500} step={5} value={f.maxTemp} onChange={(e) => set({ maxTemp: +e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="m-colors">Kolory naraz</label>
              <select className="select" id="m-colors" name="colors" value={f.colors} onChange={(e) => set({ colors: +e.target.value })}>
                <option value={1}>1 (bez AMS)</option>
                {[2, 4, 5, 8, 16].map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
          </>
        )}
        {resin && (
          <div className="field">
            <label htmlFor="m-res">Rozdzielczość XY (µm)</label>
            <input className="input" id="m-res" name="resolution" type="number" min={5} max={500} value={f.resolution} onChange={(e) => set({ resolution: +e.target.value })} />
          </div>
        )}
      </div>

      {fdm && (
        <label className="check">
          <input type="checkbox" name="enclosed" checked={f.enclosed} onChange={(e) => set({ enclosed: e.target.checked })} />
          Zamknięta komora (ABS, ASA, PC)
        </label>
      )}

      {state?.error && <div className="alert" role="alert">{state.error}</div>}
      <div className="asset-form-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>Anuluj</button>
        <Submit className="btn btn-primary btn-sm" pendingText="Zapisywanie…">{machine ? "Zapisz" : "Dodaj drukarkę"}</Submit>
      </div>
    </form>
  );
}

/* ───────────── Materiały ───────────── */

export function StockPanel({ stock }: { stock: StockMaterial[] }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const types = new Set(stock.filter((s) => s.inStock).map((s) => s.type)).size;

  return (
    <div className="panel">
      <div className="panel-head">
        <span className="mono">Moje materiały</span>
        <span className="mono dim">{stock.length ? `${stock.length} poz. · ${types} rodz.` : "brak"}</span>
      </div>
      <div className="panel-body asset-body">
        {stock.length === 0 && editing !== "new" && <p className="muted">Dodaj filamenty i żywice, które masz — zlecenia będą dopasowane do Twoich materiałów.</p>}
        {stock.length > 0 && (
          <ul className="stock-list">
            <li className="stock-head mono dim"><span /><span>Materiał</span><span>Kolor</span><span>Cena</span><span>Dostępny</span><span /></li>
            {stock.map((s) =>
              editing === s.id ? (
                <li key={s.id} className="asset-edit">
                  <MaterialForm item={s} onDone={() => setEditing(null)} />
                </li>
              ) : (
                <li key={s.id} className={s.inStock ? "" : "off"}>
                  <i className="dot" style={{ background: s.color }} />
                  <span className="ellipsis">
                    <b>{s.type}</b> {s.brand && <span className="muted">· {s.brand}</span>}
                    {s.diameter && s.diameter !== 1.75 && <span className="muted"> · {s.diameter} mm</span>}
                  </span>
                  <span className="ellipsis">{s.colorName || <span className="dim">—</span>}</span>
                  <span className="mono dim">{s.pricePerKg ? `${s.pricePerKg} zł/kg` : "—"}</span>
                  <label className="switch" title={s.inStock ? "Dostępny" : "Brak"}>
                    <input type="checkbox" checked={s.inStock} disabled={pending} onChange={(e) => start(async () => { await toggleMaterialAction(s.id, e.target.checked); })} />
                    <span />
                  </label>
                  <span className="asset-actions">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(s.id)}>Edytuj</button>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={pending}
                      onClick={() => confirm(`Usunąć ${s.type}${s.colorName ? ` ${s.colorName}` : ""}?`) && start(async () => { await deleteMaterialAction(s.id); })}>Usuń</button>
                  </span>
                </li>
              ),
            )}
          </ul>
        )}
        {editing === "new" && <div className="asset-edit"><MaterialForm onDone={() => setEditing(null)} /></div>}
        {editing === null && <button type="button" className="btn btn-sm" onClick={() => setEditing("new")}>+ Dodaj materiał</button>}
        {stock.some((s) => s.pricePerKg) && <span className="hint">Ceny widzisz tylko Ty.</span>}
      </div>
    </div>
  );
}

function MaterialForm({ item, onDone }: { item?: StockMaterial; onDone: () => void }) {
  const [state, action] = useActionState(saveMaterialAction, undefined);
  const [type, setType] = useState(item?.type ?? "PLA");
  const [color, setColor] = useState(item?.color ?? "#1f1f1f");
  useEffect(() => {
    if (state?.ok) onDone();
  }, [state, onDone]);
  const resin = type.startsWith("Żywica");

  return (
    <form action={action} className="form asset-form">
      <input type="hidden" name="id" value={item?.id ?? ""} />
      <div className="form-grid">
        <div className="field">
          <label htmlFor="s-type">Rodzaj</label>
          <select className="select" id="s-type" name="type" value={type} onChange={(e) => setType(e.target.value)}>
            {MATERIALS.map((m) => <option key={m}>{m}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="s-brand">Producent</label>
          <input className="input" id="s-brand" name="brand" defaultValue={item?.brand} placeholder="np. Bambu Lab, Prusament" />
        </div>
      </div>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="s-colorName">Kolor</label>
          <div className="color-field">
            <input type="color" className="color-input" name="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Kolor" />
            <input className="input" id="s-colorName" name="colorName" defaultValue={item?.colorName} placeholder="np. Czarny mat" />
          </div>
        </div>
        <div className="field">
          <label htmlFor="s-price">Cena (zł/kg)</label>
          <input className="input" id="s-price" name="pricePerKg" type="number" min={1} step={1} defaultValue={item?.pricePerKg} placeholder="opcjonalnie" />
        </div>
      </div>
      <div className="asset-row">
        {!resin && (
          <label className="asset-inline">
            Średnica
            <select className="select select-sm" name="diameter" defaultValue={item?.diameter ?? 1.75}>
              {DIAMETERS.map((d) => <option key={d} value={d}>{d} mm</option>)}
            </select>
          </label>
        )}
        <label className="check">
          <input type="checkbox" name="inStock" defaultChecked={item?.inStock ?? true} />
          Mam na stanie
        </label>
      </div>
      {state?.error && <div className="alert" role="alert">{state.error}</div>}
      <div className="asset-form-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>Anuluj</button>
        <Submit className="btn btn-primary btn-sm" pendingText="Zapisywanie…">{item ? "Zapisz" : "Dodaj materiał"}</Submit>
      </div>
    </form>
  );
}
