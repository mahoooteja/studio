/**
 * Wynik dopasowania (best fit) z opisem słownym i wyjaśnieniem, skąd się bierze.
 * Wyjaśnienie pokazuje się po najechaniu lub po fokusie (klawiatura, dotknięcie).
 */
export function fitLevel(score: number) {
  if (score >= 80) return { label: "świetne", tone: "hi" };
  if (score >= 60) return { label: "dobre", tone: "mid" };
  return { label: "słabe", tone: "lo" };
}

export const FIT_EXPLAIN =
  "Dopasowanie pokazuje, jak dobrze drukarz pasuje do tego zlecenia: materiał, kolory, pole robocze, termin, dostępność, liczba maszyn przy serii i oceny. 100% = spełnia wszystko.";

export default function FitScore({
  score,
  reasons = [],
  warnings = [],
  who = "drukarz",
  focusable = true,
}: {
  score: number;
  reasons?: string[];
  warnings?: string[];
  who?: "drukarz" | "ty";
  /** false wewnątrz linku — sam link przyjmuje fokus */
  focusable?: boolean;
}) {
  const lvl = fitLevel(score);
  return (
    <span className={`fitbox ${lvl.tone}`} tabIndex={focusable ? 0 : undefined} aria-label={`Dopasowanie ${score}%, ${lvl.label}. ${FIT_EXPLAIN}`}>
      <b>{score}%</b>
      <small>
        dopasowanie
        <br />
        {lvl.label} <span className="fit-q" aria-hidden>?</span>
      </small>
      <span className="fit-tip" role="tooltip">
        <strong>{who === "ty" ? "Jak bardzo pasujesz do tego zlecenia" : "Jak bardzo ten drukarz pasuje do zlecenia"}</strong>
        <span>{FIT_EXPLAIN}</span>
        {(reasons.length > 0 || warnings.length > 0) && (
          <ul>
            {reasons.map((r) => (
              <li key={r} className="ok">{r}</li>
            ))}
            {warnings.map((w) => (
              <li key={w} className="no">{w}</li>
            ))}
          </ul>
        )}
      </span>
    </span>
  );
}
