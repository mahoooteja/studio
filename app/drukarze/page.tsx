import type { Metadata } from "next";
import { listMakers, toPublic } from "@/lib/data";
import Link from "next/link";
import { Arrow } from "@/components/ui";
import MakersBrowser from "./MakersBrowser";

export const metadata: Metadata = { title: "Drukarze" };
export const dynamic = "force-dynamic";

export default async function MakersPage() {
  const makers = (await listMakers()).map(toPublic);
  const available = makers.filter((u) => u.maker?.available).length;
  return (
    <div className="page has-paper">
      <section className="paper-head">
        <div className="wrap paper-head-in">
          <div>
            <div className="crumbs mono"><span className="sq" />Sieć / Drukarze</div>
            <h1>Drukarze w sieci</h1>
            <p>Wybierz drukarza dopasowanego do materiału i terminu. Zapytanie jest bezpłatne i niezobowiązujące.</p>
          </div>
          <div className="paper-side">
            <span className="paper-count">
              <b>{makers.length}</b> {makers.length === 1 ? "drukarz" : "drukarzy"} · <b>{available}</b> {available === 1 ? "dostępny" : "dostępnych"}
            </span>
            <div className="row">
              <Link href="/zamow" className="btn btn-ink">Złóż zamówienie <Arrow /></Link>
            </div>
          </div>
        </div>
      </section>
      <div className="wrap">
        <MakersBrowser makers={makers} />
      </div>
    </div>
  );
}
