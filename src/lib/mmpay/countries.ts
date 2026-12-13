/**
 * Países do mundo com o indicativo telefónico (gerado a partir do libphonenumber-js;
 * nomes em português de Portugal). Usado no seletor de país do checkout MMpay.
 */
export type Country = { code: string; name: string; dial: string };

export const COUNTRIES: Country[] = [
  { code: "AF", name: "Afeganistão", dial: "93" },
  { code: "ZA", name: "África do Sul", dial: "27" },
  { code: "AX", name: "Alanda", dial: "358" },
  { code: "AL", name: "Albânia", dial: "355" },
  { code: "DE", name: "Alemanha", dial: "49" },
  { code: "AD", name: "Andorra", dial: "376" },
  { code: "AO", name: "Angola", dial: "244" },
  { code: "AI", name: "Anguila", dial: "1" },
  { code: "AG", name: "Antígua e Barbuda", dial: "1" },
  { code: "SA", name: "Arábia Saudita", dial: "966" },
  { code: "DZ", name: "Argélia", dial: "213" },
  { code: "AR", name: "Argentina", dial: "54" },
  { code: "AM", name: "Arménia", dial: "374" },
  { code: "AW", name: "Aruba", dial: "297" },
  { code: "AU", name: "Austrália", dial: "61" },
  { code: "AT", name: "Áustria", dial: "43" },
  { code: "AZ", name: "Azerbaijão", dial: "994" },
  { code: "BS", name: "Baamas", dial: "1" },
  { code: "BD", name: "Bangladeche", dial: "880" },
  { code: "BB", name: "Barbados", dial: "1" },
  { code: "BH", name: "Barém", dial: "973" },
  { code: "BE", name: "Bélgica", dial: "32" },
  { code: "BZ", name: "Belize", dial: "501" },
  { code: "BJ", name: "Benim", dial: "229" },
  { code: "BM", name: "Bermudas", dial: "1" },
  { code: "BY", name: "Bielorrússia", dial: "375" },
  { code: "BO", name: "Bolívia", dial: "591" },
  { code: "BA", name: "Bósnia e Herzegovina", dial: "387" },
  { code: "BW", name: "Botsuana", dial: "267" },
  { code: "BR", name: "Brasil", dial: "55" },
  { code: "BN", name: "Brunei", dial: "673" },
  { code: "BG", name: "Bulgária", dial: "359" },
  { code: "BF", name: "Burquina Faso", dial: "226" },
  { code: "BI", name: "Burundi", dial: "257" },
  { code: "BT", name: "Butão", dial: "975" },
  { code: "CV", name: "Cabo Verde", dial: "238" },
  { code: "CM", name: "Camarões", dial: "237" },
  { code: "KH", name: "Camboja", dial: "855" },
  { code: "CA", name: "Canadá", dial: "1" },
  { code: "QA", name: "Catar", dial: "974" },
  { code: "KZ", name: "Cazaquistão", dial: "7" },
  { code: "TD", name: "Chade", dial: "235" },
  { code: "CZ", name: "Chéquia", dial: "420" },
  { code: "CL", name: "Chile", dial: "56" },
  { code: "CN", name: "China", dial: "86" },
  { code: "CY", name: "Chipre", dial: "357" },
  { code: "VA", name: "Cidade do Vaticano", dial: "39" },
  { code: "CO", name: "Colômbia", dial: "57" },
  { code: "KM", name: "Comores", dial: "269" },
  { code: "CG", name: "Congo-Brazzaville", dial: "242" },
  { code: "CD", name: "Congo-Kinshasa", dial: "243" },
  { code: "KP", name: "Coreia do Norte", dial: "850" },
  { code: "KR", name: "Coreia do Sul", dial: "82" },
  { code: "CR", name: "Costa Rica", dial: "506" },
  { code: "CI", name: "Côte d’Ivoire (Costa do Marfim)", dial: "225" },
  { code: "HR", name: "Croácia", dial: "385" },
  { code: "CU", name: "Cuba", dial: "53" },
  { code: "CW", name: "Curaçau", dial: "599" },
  { code: "DK", name: "Dinamarca", dial: "45" },
  { code: "DM", name: "Domínica", dial: "1" },
  { code: "EG", name: "Egito", dial: "20" },
  { code: "AE", name: "Emirados Árabes Unidos", dial: "971" },
  { code: "EC", name: "Equador", dial: "593" },
  { code: "ER", name: "Eritreia", dial: "291" },
  { code: "SK", name: "Eslováquia", dial: "421" },
  { code: "SI", name: "Eslovénia", dial: "386" },
  { code: "ES", name: "Espanha", dial: "34" },
  { code: "SZ", name: "Essuatíni", dial: "268" },
  { code: "US", name: "Estados Unidos", dial: "1" },
  { code: "EE", name: "Estónia", dial: "372" },
  { code: "ET", name: "Etiópia", dial: "251" },
  { code: "FJ", name: "Fiji", dial: "679" },
  { code: "PH", name: "Filipinas", dial: "63" },
  { code: "FI", name: "Finlândia", dial: "358" },
  { code: "FR", name: "França", dial: "33" },
  { code: "GA", name: "Gabão", dial: "241" },
  { code: "GM", name: "Gâmbia", dial: "220" },
  { code: "GH", name: "Gana", dial: "233" },
  { code: "GE", name: "Geórgia", dial: "995" },
  { code: "GI", name: "Gibraltar", dial: "350" },
  { code: "GD", name: "Granada", dial: "1" },
  { code: "GR", name: "Grécia", dial: "30" },
  { code: "GL", name: "Gronelândia", dial: "299" },
  { code: "GP", name: "Guadalupe", dial: "590" },
  { code: "GU", name: "Guame", dial: "1" },
  { code: "GT", name: "Guatemala", dial: "502" },
  { code: "GG", name: "Guernesey", dial: "44" },
  { code: "GY", name: "Guiana", dial: "592" },
  { code: "GF", name: "Guiana Francesa", dial: "594" },
  { code: "GN", name: "Guiné", dial: "224" },
  { code: "GQ", name: "Guiné Equatorial", dial: "240" },
  { code: "GW", name: "Guiné-Bissau", dial: "245" },
  { code: "HT", name: "Haiti", dial: "509" },
  { code: "HN", name: "Honduras", dial: "504" },
  { code: "HK", name: "Hong Kong, RAE da China", dial: "852" },
  { code: "HU", name: "Hungria", dial: "36" },
  { code: "YE", name: "Iémen", dial: "967" },
  { code: "AC", name: "Ilha de Ascensão", dial: "247" },
  { code: "IM", name: "Ilha de Man", dial: "44" },
  { code: "CX", name: "Ilha do Natal", dial: "61" },
  { code: "NF", name: "Ilha Norfolk", dial: "672" },
  { code: "KY", name: "Ilhas Caimão", dial: "1" },
  { code: "CK", name: "Ilhas Cook", dial: "682" },
  { code: "CC", name: "Ilhas dos Cocos (Keeling)", dial: "61" },
  { code: "FK", name: "Ilhas Falkland", dial: "500" },
  { code: "FO", name: "Ilhas Faroé", dial: "298" },
  { code: "MP", name: "Ilhas Marianas do Norte", dial: "1" },
  { code: "MH", name: "Ilhas Marshall", dial: "692" },
  { code: "SB", name: "Ilhas Salomão", dial: "677" },
  { code: "TC", name: "Ilhas Turcas e Caicos", dial: "1" },
  { code: "VG", name: "Ilhas Virgens Britânicas", dial: "1" },
  { code: "VI", name: "Ilhas Virgens dos EUA", dial: "1" },
  { code: "IN", name: "Índia", dial: "91" },
  { code: "ID", name: "Indonésia", dial: "62" },
  { code: "IR", name: "Irão", dial: "98" },
  { code: "IQ", name: "Iraque", dial: "964" },
  { code: "IE", name: "Irlanda", dial: "353" },
  { code: "IS", name: "Islândia", dial: "354" },
  { code: "IL", name: "Israel", dial: "972" },
  { code: "IT", name: "Itália", dial: "39" },
  { code: "JM", name: "Jamaica", dial: "1" },
  { code: "JP", name: "Japão", dial: "81" },
  { code: "JE", name: "Jersey", dial: "44" },
  { code: "DJ", name: "Jibuti", dial: "253" },
  { code: "JO", name: "Jordânia", dial: "962" },
  { code: "XK", name: "Kosovo", dial: "383" },
  { code: "KW", name: "Koweit", dial: "965" },
  { code: "LA", name: "Laos", dial: "856" },
  { code: "LS", name: "Lesoto", dial: "266" },
  { code: "LV", name: "Letónia", dial: "371" },
  { code: "LB", name: "Líbano", dial: "961" },
  { code: "LR", name: "Libéria", dial: "231" },
  { code: "LY", name: "Líbia", dial: "218" },
  { code: "LI", name: "Listenstaine", dial: "423" },
  { code: "LT", name: "Lituânia", dial: "370" },
  { code: "LU", name: "Luxemburgo", dial: "352" },
  { code: "MO", name: "Macau, RAE da China", dial: "853" },
  { code: "MK", name: "Macedónia do Norte", dial: "389" },
  { code: "MG", name: "Madagáscar", dial: "261" },
  { code: "YT", name: "Maiote", dial: "262" },
  { code: "MY", name: "Malásia", dial: "60" },
  { code: "MW", name: "Maláui", dial: "265" },
  { code: "MV", name: "Maldivas", dial: "960" },
  { code: "ML", name: "Mali", dial: "223" },
  { code: "MT", name: "Malta", dial: "356" },
  { code: "MA", name: "Marrocos", dial: "212" },
  { code: "MQ", name: "Martinica", dial: "596" },
  { code: "MU", name: "Maurícia", dial: "230" },
  { code: "MR", name: "Mauritânia", dial: "222" },
  { code: "MX", name: "México", dial: "52" },
  { code: "MM", name: "Mianmar (Birmânia)", dial: "95" },
  { code: "FM", name: "Micronésia", dial: "691" },
  { code: "MZ", name: "Moçambique", dial: "258" },
  { code: "MD", name: "Moldávia", dial: "373" },
  { code: "MC", name: "Mónaco", dial: "377" },
  { code: "MN", name: "Mongólia", dial: "976" },
  { code: "MS", name: "Monserrate", dial: "1" },
  { code: "ME", name: "Montenegro", dial: "382" },
  { code: "NA", name: "Namíbia", dial: "264" },
  { code: "NR", name: "Nauru", dial: "674" },
  { code: "NP", name: "Nepal", dial: "977" },
  { code: "NI", name: "Nicarágua", dial: "505" },
  { code: "NE", name: "Níger", dial: "227" },
  { code: "NG", name: "Nigéria", dial: "234" },
  { code: "NU", name: "Niuê", dial: "683" },
  { code: "NO", name: "Noruega", dial: "47" },
  { code: "NC", name: "Nova Caledónia", dial: "687" },
  { code: "NZ", name: "Nova Zelândia", dial: "64" },
  { code: "OM", name: "Omã", dial: "968" },
  { code: "NL", name: "Países Baixos", dial: "31" },
  { code: "BQ", name: "Países Baixos Caribenhos", dial: "599" },
  { code: "PW", name: "Palau", dial: "680" },
  { code: "PA", name: "Panamá", dial: "507" },
  { code: "PG", name: "Papua-Nova Guiné", dial: "675" },
  { code: "PK", name: "Paquistão", dial: "92" },
  { code: "PY", name: "Paraguai", dial: "595" },
  { code: "PE", name: "Peru", dial: "51" },
  { code: "PF", name: "Polinésia Francesa", dial: "689" },
  { code: "PL", name: "Polónia", dial: "48" },
  { code: "PR", name: "Porto Rico", dial: "1" },
  { code: "PT", name: "Portugal", dial: "351" },
  { code: "KE", name: "Quénia", dial: "254" },
  { code: "KG", name: "Quirguistão", dial: "996" },
  { code: "KI", name: "Quiribáti", dial: "686" },
  { code: "GB", name: "Reino Unido", dial: "44" },
  { code: "CF", name: "República Centro-Africana", dial: "236" },
  { code: "DO", name: "República Dominicana", dial: "1" },
  { code: "RE", name: "Reunião", dial: "262" },
  { code: "RO", name: "Roménia", dial: "40" },
  { code: "RW", name: "Ruanda", dial: "250" },
  { code: "RU", name: "Rússia", dial: "7" },
  { code: "SV", name: "Salvador", dial: "503" },
  { code: "WS", name: "Samoa", dial: "685" },
  { code: "AS", name: "Samoa Americana", dial: "1" },
  { code: "SH", name: "Santa Helena", dial: "290" },
  { code: "LC", name: "Santa Lúcia", dial: "1" },
  { code: "BL", name: "São Bartolomeu", dial: "590" },
  { code: "KN", name: "São Cristóvão e Neves", dial: "1" },
  { code: "SM", name: "São Marinho", dial: "378" },
  { code: "MF", name: "São Martinho (Saint-Martin)", dial: "590" },
  { code: "SX", name: "São Martinho (Sint Maarten)", dial: "1" },
  { code: "PM", name: "São Pedro e Miquelão", dial: "508" },
  { code: "ST", name: "São Tomé e Príncipe", dial: "239" },
  { code: "VC", name: "São Vicente e Granadinas", dial: "1" },
  { code: "EH", name: "Sara Ocidental", dial: "212" },
  { code: "SC", name: "Seicheles", dial: "248" },
  { code: "SN", name: "Senegal", dial: "221" },
  { code: "SL", name: "Serra Leoa", dial: "232" },
  { code: "RS", name: "Sérvia", dial: "381" },
  { code: "SG", name: "Singapura", dial: "65" },
  { code: "SY", name: "Síria", dial: "963" },
  { code: "SO", name: "Somália", dial: "252" },
  { code: "LK", name: "Sri Lanca", dial: "94" },
  { code: "SD", name: "Sudão", dial: "249" },
  { code: "SS", name: "Sudão do Sul", dial: "211" },
  { code: "SE", name: "Suécia", dial: "46" },
  { code: "CH", name: "Suíça", dial: "41" },
  { code: "SR", name: "Suriname", dial: "597" },
  { code: "SJ", name: "Svalbard e Jan Mayen", dial: "47" },
  { code: "TH", name: "Tailândia", dial: "66" },
  { code: "TW", name: "Taiwan", dial: "886" },
  { code: "TJ", name: "Tajiquistão", dial: "992" },
  { code: "TZ", name: "Tanzânia", dial: "255" },
  { code: "IO", name: "Território Britânico do Oceano Índico", dial: "246" },
  { code: "PS", name: "Territórios palestinianos", dial: "970" },
  { code: "TL", name: "Timor-Leste", dial: "670" },
  { code: "TG", name: "Togo", dial: "228" },
  { code: "TO", name: "Tonga", dial: "676" },
  { code: "TK", name: "Toquelau", dial: "690" },
  { code: "TT", name: "Trindade e Tobago", dial: "1" },
  { code: "TA", name: "Tristão da Cunha", dial: "290" },
  { code: "TN", name: "Tunísia", dial: "216" },
  { code: "TM", name: "Turquemenistão", dial: "993" },
  { code: "TR", name: "Turquia", dial: "90" },
  { code: "TV", name: "Tuvalu", dial: "688" },
  { code: "UA", name: "Ucrânia", dial: "380" },
  { code: "UG", name: "Uganda", dial: "256" },
  { code: "UY", name: "Uruguai", dial: "598" },
  { code: "UZ", name: "Usbequistão", dial: "998" },
  { code: "VU", name: "Vanuatu", dial: "678" },
  { code: "VE", name: "Venezuela", dial: "58" },
  { code: "VN", name: "Vietname", dial: "84" },
  { code: "WF", name: "Wallis e Futuna", dial: "681" },
  { code: "ZM", name: "Zâmbia", dial: "260" },
  { code: "ZW", name: "Zimbabué", dial: "263" },
];

export const DEFAULT_COUNTRY = "PT";

export function findCountry(code: string | null | undefined): Country | undefined {
  if (!code) return undefined;
  const up = code.toUpperCase();
  return COUNTRIES.find((c) => c.code === up);
}

/** Bandeira em emoji a partir do código ISO (ex.: "PT" → 🇵🇹). */
export function countryFlag(code: string): string {
  return code
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .replace(/./g, (ch) => String.fromCodePoint(127397 + ch.charCodeAt(0)));
}

/** Países onde o 0 inicial faz parte do número internacional (não se tira). */
const KEEP_LEADING_ZERO = new Set(["IT", "SM", "VA", "CI"]);

/**
 * Junta o indicativo do país ao número escrito pela pessoa: "+351 912345678".
 * Se a pessoa já escreveu o número com "+" ou "00", respeita-o.
 */
export function buildInternationalPhone(countryCode: string, local: string): string {
  const raw = local.trim();
  if (!raw) return "";
  if (/^(\+|00)/.test(raw)) {
    const digits = raw.replace(/^00/, "").replace(/\D/g, "");
    return `+${digits}`;
  }
  const country = findCountry(countryCode) ?? findCountry(DEFAULT_COUNTRY)!;
  let digits = raw.replace(/\D/g, "");
  // Quem cola o número já com o indicativo (ex.: 351912345678) não fica com ele em duplicado.
  if (
    digits.startsWith(country.dial) &&
    digits.length - country.dial.length >= 8 &&
    country.dial.length >= 3
  ) {
    digits = digits.slice(country.dial.length);
  }
  if (!KEEP_LEADING_ZERO.has(country.code)) digits = digits.replace(/^0+/, "");
  return `+${country.dial} ${digits}`;
}

/** Para indicativos partilhados por vários países, o mais provável. */
const SHARED_DIAL: Record<string, string> = { "1": "US", "7": "RU", "39": "IT", "44": "GB", "47": "NO", "61": "AU", "212": "MA", "262": "RE", "290": "SH", "358": "FI", "590": "GP", "599": "CW" };

/** País a partir de um número com indicativo ("+351 912345678" → Portugal). Sem "+" não se sabe. */
export function countryFromPhone(phone: string | null | undefined): Country | undefined {
  const raw = (phone ?? "").trim();
  if (!/^(\+|00)/.test(raw)) return undefined;
  const digits = raw.replace(/^00/, "").replace(/\D/g, "");
  // Com espaço depois do indicativo (como o checkout grava), usa-se esse bloco; senão o prefixo mais longo.
  const spaced = raw.match(/^\+?(\d{1,4})\s/)?.[1];
  for (let len = 4; len >= 1; len--) {
    const dial = spaced ?? digits.slice(0, len);
    if (spaced && len !== dial.length) continue;
    const pref = SHARED_DIAL[dial];
    const found = (pref && findCountry(pref)) || COUNTRIES.find((c) => c.dial === dial);
    if (found) return found;
  }
  return undefined;
}

/** Algarismos do número nacional (sem indicativo) para os países mais comuns. */
const NATIONAL_LENGTH: Record<string, { min: number; max: number; start?: RegExp }> = {
  PT: { min: 9, max: 9, start: /^[29]/ },
  BR: { min: 10, max: 11, start: /^[1-9]{2}/ },
  AO: { min: 9, max: 9, start: /^9/ },
  MZ: { min: 9, max: 9, start: /^8/ },
  CV: { min: 7, max: 7 },
  ES: { min: 9, max: 9, start: /^[6-9]/ },
  FR: { min: 9, max: 9, start: /^[1-9]/ },
  GB: { min: 10, max: 10, start: /^[1-9]/ },
  CH: { min: 9, max: 9 },
  LU: { min: 8, max: 11 },
  BE: { min: 8, max: 9 },
  NL: { min: 9, max: 9 },
  DE: { min: 7, max: 12 },
  IE: { min: 7, max: 9 },
  US: { min: 10, max: 10, start: /^[2-9]/ },
};

/**
 * Valida um telefone com indicativo ("+351 912345678"). Exige um indicativo que existe
 * e o número certo de algarismos para esse país (para os outros, 6 a 13 algarismos).
 * Devolve uma mensagem em português ou null se estiver bem.
 */
export function phoneProblem(phone: string | null | undefined): string | null {
  const raw = (phone ?? "").trim();
  if (!raw) return "Indica o teu telemóvel para continuar.";
  if (!/^(\+|00)[0-9\s().-]+$/.test(raw)) return "Indica um telemóvel válido, com o indicativo do país.";
  const country = countryFromPhone(raw);
  if (!country) return "O indicativo do país não é válido.";
  const digits = raw.replace(/^00/, "").replace(/\D/g, "");
  if (digits.length > 15) return "O número de telemóvel é demasiado longo.";
  const spaced = raw.match(/^\+?(\d{1,4})\s/)?.[1];
  const national = digits.slice((spaced ?? country.dial).length);
  const rule = NATIONAL_LENGTH[country.code];
  const min = rule?.min ?? 6;
  const max = rule?.max ?? 13;
  if (national.length < min) return `O número está incompleto para ${country.name} (+${country.dial}).`;
  if (national.length > max) return `O número tem algarismos a mais para ${country.name} (+${country.dial}).`;
  if (rule?.start && !rule.start.test(national)) return `Confirma o número: não parece de ${country.name} (+${country.dial}).`;
  return null;
}

export function isValidInternationalPhone(phone: string | null | undefined): boolean {
  return phoneProblem(phone) === null;
}
