import { DEFAULT_LOOK, type Look } from "@/lib/commercial/office/look";
import { type Seat, SEATS, seatsIn } from "@/lib/commercial/office/map";
import { goalView, type Status } from "@/lib/commercial/office/rules";
import type { Person } from "./engine";
import type { ChatMessage } from "./panels";

/** Pessoas e números inventados, só para experimentar o ecrã. Nenhum nome é da equipa. */
type Seed = [
  id: string,
  name: string,
  title: string,
  zone: string,
  seat: number,
  status: Status,
  message: string,
  talks: boolean,
  cam: boolean,
  look: Look,
  today: [string, number][],
];
const L = (
  skin: string,
  hair: Look["hair"],
  hairColor: string,
  outfit: Look["outfit"],
  shirt: string,
  extra: Look["extra"] = "nenhum",
): Look => ({ skin, hair, hairColor, outfit, shirt, extra });
const SEEDS: Seed[] = [
  [
    "marta",
    "Marta Reis",
    "SDR",
    "sdr",
    0,
    "disponivel",
    "",
    true,
    true,
    L("#f6d3b8", "comprido", "#7d4a26", "hoodie", "#b8433f"),
    [
      ["Contactos", 24],
      ["Calls marcadas", 4],
    ],
  ],
  [
    "tiago",
    "Tiago Lopes",
    "SDR",
    "sdr",
    1,
    "disponivel",
    "A ligar aos leads de ontem",
    true,
    false,
    L("#cf9468", "risco", "#1f1a1c", "tshirt", "#4a6fa5", "auscultadores"),
    [
      ["Contactos", 31],
      ["Calls marcadas", 3],
    ],
  ],
  [
    "ines",
    "Inês Prata",
    "SDR",
    "sdr",
    3,
    "ocupado",
    "A preparar a lista de amanhã",
    false,
    false,
    L("#7d4e31", "trancas", "#1f1a1c", "camisa", "#d9a23c"),
    [
      ["Contactos", 18],
      ["Calls marcadas", 2],
    ],
  ],
  [
    "rafael",
    "Rafael Moura",
    "Closer",
    "cabine1",
    0,
    "call",
    "Call com lead",
    true,
    true,
    L("#e8b48f", "curto", "#4a2e20", "fato", "#2b2b30", "barba"),
    [
      ["Calls feitas", 3],
      ["Fechos", 1],
    ],
  ],
  [
    "sofia",
    "Sofia Neves",
    "Closer",
    "closers",
    1,
    "disponivel",
    "",
    true,
    true,
    L("#f6d3b8", "coque", "#a8482e", "fato", "#6b4f8f"),
    [
      ["Calls feitas", 4],
      ["Fechos", 2],
    ],
  ],
  [
    "bruno",
    "Bruno Faria",
    "Closer",
    "closers",
    4,
    "disponivel",
    "Próxima call às 16:00",
    true,
    false,
    L("#583622", "afro", "#1f1a1c", "camisa", "#f4f1ea", "oculos"),
    [
      ["Calls feitas", 2],
      ["Fechos", 1],
    ],
  ],
  [
    "lara",
    "Lara Pinto",
    "Atendente",
    "atendimento",
    1,
    "disponivel",
    "",
    false,
    false,
    L("#cf9468", "lenco", "#1f1a1c", "hoodie", "#2f7f6d"),
    [
      ["Conversas", 17],
      ["Resolvidas", 14],
    ],
  ],
  [
    "duarte",
    "Duarte Sá",
    "Atendente",
    "cafe",
    0,
    "almoco",
    "Volto às 14:30",
    false,
    false,
    L("#e8b48f", "caracois", "#b9762f", "hoodie", "#d9a23c", "oculos"),
    [
      ["Conversas", 12],
      ["Resolvidas", 11],
    ],
  ],
  [
    "carla",
    "Carla Brito",
    "Gestor comercial",
    "gestor",
    0,
    "disponivel",
    "",
    true,
    true,
    L("#a86f47", "caracois", "#1f1a1c", "fato", "#b8433f"),
    [
      ["Calls da equipa", 9],
      ["Fechos da equipa", 4],
    ],
  ],
];
export const DEMO_ME = "victor";
export const OFFLINE = [
  {
    id: "nuno",
    name: "Nuno Vaz",
    title: "Closer",
    seen: "visto há 2 h",
    look: L("#cf9468", "careca", "#1f1a1c", "camisa", "#4a6fa5", "barba"),
  },
  {
    id: "paula",
    name: "Paula Dias",
    title: "SDR",
    seen: "visto ontem",
    look: L("#f6d3b8", "risco", "#e0b45c", "tshirt", "#d98aa0"),
  },
];

export function demoPeople(): Person[] {
  const me: Person = {
    id: DEMO_ME,
    name: "Victor",
    title: "Sócio fundador",
    look: DEFAULT_LOOK,
    status: "disponivel",
    message: "",
    mic: false,
    cam: false,
    screen: false,
    hand: false,
    x: 32,
    y: 33.4,
    dir: "up",
    seat: null,
    today: [["Fechos da equipa", 4] as const, ["Calls da equipa", 9] as const].map(
      ([label, value]) => ({ label, value }),
    ),
  };
  return [
    me,
    ...SEEDS.map(
      ([id, name, title, zone, seat, status, message, mic, cam, look, today]): Person => {
        const s: Seat = seatsIn(zone)[seat] ?? SEATS[0];
        return {
          id,
          name,
          title,
          look,
          status,
          message,
          mic,
          cam,
          screen: false,
          hand: false,
          x: s.x,
          y: s.y,
          dir: s.dir,
          seat: s,
          today: today.map(([label, value]) => ({ label, value })),
        };
      },
    ),
  ];
}

export type DemoGoal = {
  revenueCents: number;
  baseGoalCents: number;
  sales: number;
  daysLeft: number;
};
export const DEMO_GOAL: DemoGoal = {
  revenueCents: 21_480_00,
  baseGoalCents: 20_000_00,
  sales: 31,
  daysLeft: 3,
};
export const demoGoalView = (g: DemoGoal, full: boolean) => goalView({ ...g, full });

export const DEMO_CHAT: ChatMessage[] = [
  {
    id: "1",
    channel: "geral",
    from: "carla",
    text: "Bom dia! Reunião rápida no palco às 9:30.",
    at: "09:12",
  },
  {
    id: "2",
    channel: "geral",
    from: "marta",
    text: "Já há 2 calls marcadas para a tarde.",
    at: "10:41",
  },
  {
    id: "3",
    channel: "geral",
    from: "sofia",
    text: "Fechei mais uma. Toquem o sino!",
    at: "11:58",
  },
  {
    id: "4",
    channel: "closers",
    from: "bruno",
    text: "Alguém tem o guião das objeções de preço?",
    at: "11:20",
  },
  {
    id: "5",
    channel: "closers",
    from: "sofia",
    text: "Está nos Materiais, na pasta Closers.",
    at: "11:22",
  },
  {
    id: "6",
    channel: "sdr",
    from: "tiago",
    text: "Fico com os leads da campanha nova.",
    at: "10:05",
  },
];
export const DEMO_REPLIES = [
  "Boa, vou já ver.",
  "Combinado!",
  "Passa aqui na minha mesa.",
  "Obrigada pelo aviso.",
  "Já trato disso.",
];
export const DEMO_LINES = [
  "Bom trabalho!",
  "Tenho uma call agora.",
  "Quem fica com este lead?",
  "Já respondeu!",
  "Vou buscar café.",
];
/** Quem vai conversando, para dar vida ao mapa. */
export const DEMO_TALKERS = SEEDS.filter((s) => s[7]).map((s) => s[0]);
const scoreOf = (label: string) =>
  demoPeople()
    .flatMap((p) =>
      p.today
        .filter((t) => t.label === label)
        .map((t) => ({ id: p.id, name: p.name, value: t.value })),
    )
    .sort((a, b) => b.value - a.value);
export const DEMO_SCORES = { calls: scoreOf("Calls marcadas"), closes: scoreOf("Fechos") };
export const DEMO_CALLS = [
  { id: "1", name: "Contacto de exemplo", at: "Hoje, 17:30", soon: false },
  { id: "2", name: "Outro contacto", at: "Amanhã, 10:00", soon: false },
];
