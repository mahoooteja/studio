import { CITIES } from "@/lib/cities";

type Props = Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "children"> & {
  /** Dotychczasowe miasto spoza listy — zostaje jako opcja, żeby nie zniknęło. */
  current?: string;
  placeholder?: string;
};

/** Lista wyboru miasta zamiast pola tekstowego. */
export default function CitySelect({ current, placeholder = "Wybierz miasto", className = "select", ...rest }: Props) {
  const extra = current && !CITIES.includes(current) ? current : null;
  return (
    <select className={className} {...rest}>
      <option value="">{placeholder}</option>
      {extra && <option value={extra}>{extra}</option>}
      {CITIES.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </select>
  );
}
