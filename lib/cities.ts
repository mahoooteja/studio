/** Miasta do wyboru w formularzach (miasta wojewódzkie i największe miasta Polski), alfabetycznie. */
export const CITIES = [
  "Białystok", "Bielsko-Biała", "Bydgoszcz", "Bytom", "Chełm", "Chorzów", "Częstochowa", "Dąbrowa Górnicza",
  "Elbląg", "Gdańsk", "Gdynia", "Gliwice", "Głogów", "Gniezno", "Gorzów Wielkopolski", "Grudziądz", "Jastrzębie-Zdrój",
  "Jaworzno", "Jelenia Góra", "Kalisz", "Katowice", "Kielce", "Konin", "Koszalin", "Kraków", "Krosno", "Legnica",
  "Leszno", "Lubin", "Lublin", "Łódź", "Mielec", "Mysłowice", "Nowy Sącz", "Olsztyn", "Opole", "Ostrołęka",
  "Ostrowiec Świętokrzyski", "Ostrów Wielkopolski", "Piekary Śląskie", "Piła", "Piotrków Trybunalski", "Płock",
  "Poznań", "Pruszków", "Przemyśl", "Radom", "Ruda Śląska", "Rybnik", "Rzeszów", "Siedlce", "Siemianowice Śląskie",
  "Słupsk", "Sopot", "Sosnowiec", "Stalowa Wola", "Stargard", "Suwałki", "Szczecin", "Świdnica", "Tarnobrzeg",
  "Tarnowskie Góry", "Tarnów", "Tczew", "Tomaszów Mazowiecki", "Toruń", "Tychy", "Wałbrzych", "Warszawa",
  "Włocławek", "Wrocław", "Zabrze", "Zamość", "Zielona Góra", "Żory",
].sort((a, b) => a.localeCompare(b, "pl"));

const SET = new Set(CITIES);

/** Miasto z formularza: tylko z listy (albo dotychczasowa wartość, żeby zapis profilu jej nie kasował). */
export function cleanCity(value: string, keep?: string) {
  const v = value.trim();
  if (SET.has(v)) return v;
  if (keep && v === keep) return keep;
  return "";
}
