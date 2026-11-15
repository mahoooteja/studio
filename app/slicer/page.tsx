import type { Metadata } from "next";
import SlicerTool from "./SlicerTool";

export const metadata: Metadata = {
  title: "Slicer — kalkulator druku",
  description: "Wgraj plik STL, 3MF lub STEP i sprawdź czas druku, zużycie filamentu i podpory.",
};

export default function SlicerPage() {
  return (
    <div className="page sl-page">
      <div className="wrap wide">
        <div className="sl-head">
          <h1>Slicer</h1>
          <p>Wgraj model — od razu zobaczysz czas druku i ilość filamentu.</p>
        </div>
        <SlicerTool />
      </div>
    </div>
  );
}
