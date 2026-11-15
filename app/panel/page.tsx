import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { listMakerOffers, listOpenOrders, listRequests, offerCounts, storageIsPersistent, userMap } from "@/lib/data";
import { STATUS, ago, zl } from "@/lib/format";
import { scoreMaker } from "@/lib/match";
import { machinesOf, stockOf } from "@/lib/maker";
import type { PrintRequest, PublicUser, User } from "@/lib/types";
import { Arrow, Avatar } from "@/components/ui";
import { logoutAction } from "@/app/actions";

export const metadata: Metadata = { title: "Panel" };
export const dynamic = "force-dynamic";

const FINAL = ["completed", "rejected", "cancelled"];

/** Polska odmiana: 1 zapytanie, 2–4 zapytania, 5+ zapytań. */
const pl = (n: number, one: string, few: string, many: string) =>
  `${n} ${n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many}`;

function tabsFor(me: User, all: PrintRequest[], offered: Set<string>) {
  const mine = all.filter((r) => !r.parentId && r.clientId === me.id);
  const tabs: { id: string; label: string; items: PrintRequest[] }[] = [];
  if (me.maker) {
    tabs.push(
      { id: "do-decyzji", label: "Do decyzji", items: all.filter((r) => r.makerId === me.id && r.status === "pending" && !r.approval) },
      {
        id: "realizacja",
        label: "W realizacji",
        items: all.filter((r) => r.makerId === me.id && (["accepted", "printing", "help_requested", "ready"].includes(r.status) || (r.status === "pending" && !!r.approval))),
      },
      { id: "oferty", label: "Moje oferty", items: all.filter((r) => offered.has(r.id) && r.status === "open") },
      { id: "pomoc", label: "Prośby o pomoc", items: all.filter((r) => r.requestedById === me.id) },
    );
  }
  // każdy krok akceptuje zamawiający — także części od pomocników i z podziału
  const toApprove = all.filter((r) => r.clientId === me.id && (r.approval || r.status === "ready"));
  if (toApprove.length) tabs.unshift({ id: "akceptacja", label: "Do akceptacji", items: toApprove });
  tabs.push({ id: "zamowienia", label: "Moje zamówienia", items: mine });
  if (me.maker)
    tabs.push({ id: "archiwum", label: "Archiwum", items: all.filter((r) => r.makerId === me.id && FINAL.includes(r.status)) });
  return tabs;
}

export default async function Panel({ searchParams }: { searchParams: Promise<{ widok?: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/logowanie?next=/panel");
  const { widok } = await searchParams;
  const all = await listRequests();
  const myOffers = me.maker ? await listMakerOffers(me.id) : [];
  const offerByReq = Object.fromEntries(myOffers.filter((o) => o.status !== "withdrawn").map((o) => [o.requestId, o]));
  const tabs = tabsFor(me, all, new Set(Object.keys(offerByReq)));
  const tab = tabs.find((t) => t.id === widok) ?? tabs[0];
  const byId = (id: string) => tabs.find((t) => t.id === id)?.items ?? [];

  const mine = all.filter((r) => !r.parentId && r.clientId === me.id);
  const counts = await offerCounts(mine.filter((r) => r.status === "open").map((r) => r.id));
  const newOffers = Object.values(counts).reduce((a, b) => a + b, 0);

  // Najpilniejsza sprawa na górę: akceptacja klienta → decyzja drukarza → zamówienie z ofertami
  const toApprove = byId("akceptacja");
  const toDecide = byId("do-decyzji");
  const withOffers = mine.find((r) => r.status === "open" && counts[r.id]);
  const focus: { r: PrintRequest; label: string; cta: string } | null = toApprove[0]
    ? { r: toApprove[0], label: "Do akceptacji · teraz", cta: "Sprawdź i zaakceptuj" }
    : toDecide[0]
      ? { r: toDecide[0], label: "Do decyzji · teraz", cta: "Otwórz i zdecyduj" }
      : withOffers
        ? { r: withOffers, label: `${pl(counts[withOffers.id], "nowa oferta", "nowe oferty", "nowych ofert")}`, cta: "Porównaj oferty" }
        : null;

  const people = await userMap([...tab.items, ...(focus ? [focus.r] : [])].flatMap((r) => [r.clientId, r.makerId, r.requestedById ?? ""]));

  // Giełda: otwarte zlecenia, które pasują do drukarek i materiałów drukarza
  let market: { count: number; materials: string[] } | null = null;
  if (me.maker) {
    const fitting = (await listOpenOrders()).filter((r) => r.clientId !== me.id && !offerByReq[r.id] && (scoreMaker(r, me)?.score ?? 0) >= 60);
    market = { count: fitting.length, materials: Array.from(new Set(fitting.map((r) => r.material))).slice(0, 4) };
  }

  const inWork = byId("realizacja");
  const nextDeadline = inWork.map((r) => r.deadline).filter(Boolean).sort()[0];
  const date = (d: string) => new Date(d).toLocaleDateString("pl-PL", { day: "numeric", month: "short" });
  const active = mine.filter((r) => !FINAL.includes(r.status));
  const done = mine.filter((r) => r.status === "completed");

  const stats: { label: string; value: string | number; hint: string; hot?: boolean }[] = me.maker
    ? [
        { label: "Do decyzji", value: toDecide.length, hint: toDecide.length ? "czeka na Ciebie" : "nic nie czeka", hot: toDecide.length > 0 },
        { label: "W realizacji", value: inWork.length, hint: nextDeadline ? `najbliższy termin ${date(nextDeadline)}` : "bez terminów" },
        { label: "Oferty w toku", value: byId("oferty").length, hint: "na giełdzie" },
        { label: "Zrealizowane", value: me.maker.jobsDone, hint: me.maker.rating ? `★ ${me.maker.rating.toFixed(2)}` : "brak ocen" },
      ]
    : [
        { label: "Aktywne", value: active.length, hint: active.length ? "w toku" : "brak zamówień", hot: toApprove.length > 0 },
        { label: "Nowe oferty", value: newOffers, hint: newOffers ? "do porównania" : "brak nowych", hot: newOffers > 0 },
        { label: "Zakończone", value: done.length, hint: "odebrane" },
        { label: "Wydano", value: zl(done.reduce((s, r) => s + (r.quote ?? 0), 0)), hint: "łącznie" },
      ];

  const lead = me.maker
    ? toDecide.length || inWork.length
      ? [toDecide.length && `${pl(toDecide.length, "zapytanie czeka", "zapytania czekają", "zapytań czeka")} na Twoją decyzję`, inWork.length && `${pl(inWork.length, "zlecenie jest", "zlecenia są", "zleceń jest")} w realizacji`]
          .filter(Boolean)
          .join(", ") + "."
      : "Nic nie czeka na decyzję. Zajrzyj na giełdę zleceń."
    : toApprove.length
      ? `${pl(toApprove.length, "krok czeka", "kroki czekają", "kroków czeka")} na Twoją akceptację.`
      : active.length
        ? `${pl(active.length, "zamówienie jest", "zamówienia są", "zamówień jest")} w toku.`
        : "Wgraj model albo opisz pomysł — drukarze przyślą oferty.";

  const machines = me.maker ? machinesOf(me.maker) : [];
  const stock = me.maker ? stockOf(me.maker).filter((s) => s.inStock) : [];

  return (
    <div className="pn">
      <div className="wrap">
        <section className="pn-hero">
          <div>
            <div className="pn-chips">
              {me.maker && (
                <Link href="/profil" className={`pn-chip mono${me.maker.available ? "" : " off"}`} title="Zmień w profilu">
                  <i className="pn-dot" />
                  {me.maker.available ? "Przyjmujesz zlecenia" : "Nie przyjmujesz zleceń"}
                </Link>
              )}
              <span className="pn-chip mono muted">{me.maker ? "Panel drukarza" : "Panel zamawiającego"}</span>
            </div>
            <h1>Cześć, {me.name.split(" ")[0]}.</h1>
            <p className="pn-lead">{lead}</p>
          </div>
          <div className="pn-actions">
            {me.maker && <Link href="/zlecenia" className="btn">Giełda zleceń</Link>}
            <Link href="/zamow" className="btn btn-primary">Złóż zamówienie <Arrow /></Link>
            <form action={logoutAction}>
              <button className="btn btn-ghost" type="submit">Wyloguj</button>
            </form>
          </div>
        </section>

        {!storageIsPersistent() && (
          <div className="banner warn" style={{ marginBottom: 24 }}>
            Tryb demonstracyjny: dane są trzymane w pamięci serwera i mogą zniknąć po restarcie.
          </div>
        )}

        {focus && (
          <Link href={`/zapytania/${focus.r.id}`} className="pn-now">
            <span className="pn-badge mono">{focus.label}</span>
            <div className="pn-now-main">
              <h3>{focus.r.title.replace(/^Pomoc: /, "")}</h3>
              <div className="pn-meta">
                <span className="mono accent">{focus.r.code}</span>
                <span>{focus.r.material} · {focus.r.quantity} szt.</span>
                <Person r={focus.r} me={me} people={people} />
                <span>{ago(focus.r.updatedAt)}</span>
              </div>
            </div>
            <span className="btn btn-primary btn-sm">{focus.cta} <Arrow /></span>
          </Link>
        )}

        <section className="pn-stats">
          {stats.map((s) => (
            <div className={`pn-stat${s.hot ? " hot" : ""}`} key={s.label}>
              <span className="mono">{s.label}</span>
              <b>{s.value}</b>
              <small>{s.hint}</small>
            </div>
          ))}
        </section>
      </div>

      <section className="pn-paper">
        <div className="wrap">
          <span className="mono pn-eyebrow"><span className="sq" />Twoje zlecenia</span>
          <div className={`pn-board${me.maker ? "" : " solo"}`}>
            <div>
              <nav className="pn-tabs" aria-label="Widoki panelu">
                {tabs.map((t) => (
                  <Link key={t.id} href={`/panel?widok=${t.id}`} aria-current={t.id === tab.id ? "page" : undefined} scroll={false}>
                    {t.label} <b>{t.items.length}</b>
                  </Link>
                ))}
              </nav>

              {tab.items.length ? (
                <div className="pn-list" key={tab.id}>
                  {tab.items.map((r, i) => (
                    <Row key={r.id} r={r} me={me} people={people} i={i} offers={counts[r.id]} myOffer={offerByReq[r.id]?.price} />
                  ))}
                </div>
              ) : (
                <div className="pn-empty">
                  <h4>
                    {tab.id === "do-decyzji" ? "Skrzynka pusta" : tab.id === "zamowienia" ? "Zacznij pierwsze zamówienie" : "Nic tu jeszcze nie ma"}
                  </h4>
                  <p>
                    {tab.id === "do-decyzji"
                      ? "Nowe zapytania i prośby o pomoc pojawią się tutaj."
                      : tab.id === "zamowienia"
                        ? "Wgraj plik, opisz pomysł albo policz model w slicerze — drukarze przyślą oferty."
                        : "Pojawią się tu zlecenia w tym etapie."}
                  </p>
                  {tab.id === "zamowienia" && <Link href="/zamow" className="btn btn-sm pn-ink">Złóż zamówienie <Arrow /></Link>}
                  {tab.id === "oferty" && <Link href="/zlecenia" className="btn btn-sm pn-ink">Giełda zleceń <Arrow /></Link>}
                </div>
              )}
            </div>

            {me.maker && (
              <aside className="pn-side">
                <div className="pn-dark">
                  <div className="pn-dark-head">
                    <span className="pn-tag mono">Park maszynowy</span>
                    <Link href="/profil#park" className="mono pn-link">Edytuj →</Link>
                  </div>
                  {machines.length ? (
                    machines.slice(0, 5).map((m) => (
                      <div className="pn-kv" key={m.id}>
                        <span>{m.name}{(m.colors ?? 1) > 1 ? ` · ${m.colors} kolory` : ""}</span>
                        <b>× {m.count}</b>
                      </div>
                    ))
                  ) : (
                    <div className="pn-kv"><span>Nie dodano drukarek</span><Link href="/profil#park" className="accent">Dodaj</Link></div>
                  )}
                  {machines.length > 5 && <div className="pn-kv"><span>i {machines.length - 5} więcej</span><span /></div>}
                  <div className="pn-kv">
                    <span>Materiały na stanie</span>
                    <b>{pl(new Set(stock.map((s) => s.type)).size, "rodzaj", "rodzaje", "rodzajów")}</b>
                  </div>
                  {stock.some((s) => s.colorName) && (
                    <div className="pn-kv">
                      <span>Kolory</span>
                      <span className="pn-dots">
                        {stock.filter((s) => s.colorName).slice(0, 8).map((s) => <i key={s.id} style={{ background: s.color }} title={`${s.type} ${s.colorName}`} />)}
                      </span>
                    </div>
                  )}
                </div>

                {market && (
                  <div className="pn-market">
                    <span className="mono pn-eyebrow"><span className="sq" />Giełda zleceń</span>
                    <h4>
                      {market.count
                        ? `${pl(market.count, "zlecenie pasuje", "zlecenia pasują", "zleceń pasuje")} do Twoich drukarek`
                        : "Brak nowych pasujących zleceń"}
                    </h4>
                    <p>{market.count ? market.materials.join(", ") : "Zajrzyj później albo przejrzyj wszystkie zlecenia."}</p>
                    <Link href="/zlecenia" className="btn btn-sm pn-ink">Zobacz giełdę <Arrow /></Link>
                  </div>
                )}
              </aside>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function Person({ r, me, people }: { r: PrintRequest; me: User; people: Record<string, PublicUser> }) {
  // kontrahent: dla drukarza — kto prosi; dla zamawiającego — kto drukuje
  const otherId = r.makerId === me.id ? (r.parentId ? r.requestedById! : r.clientId) : r.makerId;
  const other = people[otherId];
  const role = r.makerId === me.id ? (r.parentId ? "prosi" : "zamawia") : "drukuje";
  if (!other) return null;
  return (
    <span className="pn-who">
      <Avatar name={other.name} size="sm" src={other.avatar} />
      <span><span className="pn-role">{role}</span> <b>{other.name.split(" ")[0]}</b></span>
    </span>
  );
}

function Row({ r, me, people, i, offers, myOffer }: { r: PrintRequest; me: User; people: Record<string, PublicUser>; i: number; offers?: number; myOffer?: number }) {
  const market = r.status === "draft" || r.status === "open";
  const tone = r.approval ? "wait" : STATUS[r.status].tone;
  const label = r.approval ? (r.clientId === me.id ? "Do akceptacji" : "Czeka na klienta") : STATUS[r.status].label;
  return (
    <Link href={r.status === "draft" ? `/zamow/${r.id}` : `/zapytania/${r.id}`} className="pn-row" style={{ ["--i" as string]: i }}>
      <div className="pn-row-main">
        <h4>
          {r.parentId && <span className="pn-help mono">Pomoc</span>}
          {r.title.replace(/^Pomoc: /, "")}
        </h4>
        <div className="pn-sub">
          <span className="pn-code mono">{r.code}</span>
          {r.material}{r.color && r.color !== "Dowolny" ? ` · ${r.color}` : ""} · {r.quantity} szt.{r.dims && r.dims !== "—" ? ` · ${r.dims}` : ""}
          {r.deadline && ` · do ${new Date(r.deadline).toLocaleDateString("pl-PL")}`}
        </div>
      </div>
      <div className="pn-row-who">
        {market ? (
          <span className="pn-role">
            {r.status === "draft"
              ? "szkic — dokończ"
              : myOffer
                ? `Twoja oferta: ${myOffer} zł`
                : offers
                  ? <b className="pn-green">{offers} {offers === 1 ? "oferta" : offers < 5 ? "oferty" : "ofert"}</b>
                  : "czeka na oferty"}
          </span>
        ) : (
          <Person r={r} me={me} people={people} />
        )}
      </div>
      <span className={`pn-st ${tone} mono`}>{label}</span>
      <span className="pn-time mono">{ago(r.updatedAt)}</span>
      <span className="pn-chev" aria-hidden>›</span>
    </Link>
  );
}
