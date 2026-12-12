/** Google devuelve los países en ISO 3166-1 alfa-3 en minúsculas; `Intl.DisplayNames` pide alfa-2. Se cubren los habituales; el resto muestra su código. */
const ALFA3_A_ALFA2: Record<string, string> = {
  esp: "ES", prt: "PT", fra: "FR", ita: "IT", deu: "DE", gbr: "GB", irl: "IE", nld: "NL", bel: "BE", che: "CH", aut: "AT",
  usa: "US", can: "CA", mex: "MX", arg: "AR", chl: "CL", col: "CO", per: "PE", ven: "VE", ury: "UY", pry: "PY", bol: "BO",
  ecu: "EC", cri: "CR", pan: "PA", gtm: "GT", hnd: "HN", slv: "SV", nic: "NI", dom: "DO", cub: "CU", pri: "PR", bra: "BR",
  swe: "SE", nor: "NO", dnk: "DK", fin: "FI", pol: "PL", cze: "CZ", rou: "RO", hun: "HU", grc: "GR", bgr: "BG", hrv: "HR",
  rus: "RU", ukr: "UA", tur: "TR", isr: "IL", are: "AE", sau: "SA", egy: "EG", mar: "MA", dza: "DZ", tun: "TN", zaf: "ZA",
  nga: "NG", ind: "IN", pak: "PK", bgd: "BD", chn: "CN", jpn: "JP", kor: "KR", idn: "ID", phl: "PH", vnm: "VN", tha: "TH",
  mys: "MY", sgp: "SG", aus: "AU", nzl: "NZ", and: "AD", lux: "LU", isl: "IS", ltu: "LT", lva: "LV", est: "EE", svk: "SK", svn: "SI",
};

const nombres = new Intl.DisplayNames(["es"], { type: "region" });

/** Nombre del país en español a partir del código de Google; sin correspondencia, el código en mayúsculas. */
export function nombrePais(codigo: string): string {
  const alfa2 = ALFA3_A_ALFA2[codigo.toLowerCase()];
  if (!alfa2) return codigo.toUpperCase();
  try {
    return nombres.of(alfa2) ?? codigo.toUpperCase();
  } catch {
    return codigo.toUpperCase();
  }
}
