// Biblioteca de músicas do "Anúncio que vende": faixas originais criadas para o MM Club com o
// Stable Audio 2.5 (via fal.ai). Pela licença da Stability AI, quem gera é dono da faixa e pode
// distribuí-la e usá-la comercialmente (Community License, empresas com menos de 1 M$/ano).
// Não usar faixas tiradas de anúncios ou de bibliotecas que proíbam redistribuição.

export type AdMusicSpec = { id: string; title: string; mood: string; bpm: number; prompt: string };

export const AD_MUSIC_LICENSE =
  "Faixa original criada por IA para o MM Club (Stable Audio 2.5, Stability AI, via fal.ai). Pertence ao MM Club; uso comercial em anúncios permitido.";

const BASE = "instrumental only, no vocals, no voice, clean mix, punchy, loopable, for a fashion social media ad";

export const AD_MUSIC_SPECS: AdMusicSpec[] = [
  { id: "afro-drill-1", title: "Accra Night", mood: "Afro drill", bpm: 142, prompt: `Ghanaian afro drill beat, sliding 808 bass, sharp hi-hat rolls, log drum accents, dark confident mood, 142 BPM, ${BASE}` },
  { id: "afro-drill-2", title: "Kumasi Run", mood: "Afro drill", bpm: 144, prompt: `West African drill beat, gliding 808, triplet hi-hats, afro percussion shakers, energetic street mood, 144 BPM, ${BASE}` },
  { id: "afro-trap-1", title: "Gold Coast", mood: "Afro trap", bpm: 140, prompt: `afro trap beat, deep 808, crisp claps, talking drum and shekere percussion, bright marimba melody, 140 BPM, ${BASE}` },
  { id: "afrobeats-1", title: "Lagos Walk", mood: "Afrobeats", bpm: 104, prompt: `modern afrobeats groove, bouncy kick and rimshot pattern, shakers, warm guitar riff, smooth synth pads, feel-good, 104 BPM, ${BASE}` },
  { id: "afrobeats-2", title: "Sunday Fit", mood: "Afrobeats", bpm: 108, prompt: `upbeat afropop instrumental, syncopated percussion, congas, plucked guitar, catchy synth lead, summer vibe, 108 BPM, ${BASE}` },
  { id: "afrobeats-3", title: "Slow Wine", mood: "Afrobeats", bpm: 100, prompt: `smooth afro R&B groove, laid-back drums, log drum, soft keys, sensual premium mood, 100 BPM, ${BASE}` },
  { id: "amapiano-1", title: "Joburg Deep", mood: "Amapiano", bpm: 112, prompt: `amapiano instrumental, log drum bassline, shakers, jazzy piano chords, deep house feel, stylish, 112 BPM, ${BASE}` },
  { id: "amapiano-2", title: "Private Piano", mood: "Amapiano", bpm: 113, prompt: `private school amapiano, soft log drums, airy pads, saxophone hook, elegant luxury mood, 113 BPM, ${BASE}` },
  { id: "trap-1", title: "Night Drop", mood: "Trap", bpm: 140, prompt: `hard modern trap beat, heavy 808, fast hi-hat rolls, dark bell melody, confident streetwear mood, 140 BPM, ${BASE}` },
  { id: "trap-2", title: "Luxe Trap", mood: "Trap", bpm: 135, prompt: `melodic luxury trap beat, smooth 808, crisp snare, orchestral pluck melody, premium fashion mood, 135 BPM, ${BASE}` },
  { id: "afro-house-1", title: "Runway", mood: "Afro house", bpm: 122, prompt: `afro house instrumental, driving four-on-the-floor kick, tribal percussion, hypnotic synth, runway fashion show energy, 122 BPM, ${BASE}` },
  { id: "afro-drill-3", title: "Asante Flex", mood: "Afro drill", bpm: 140, prompt: `Ghana drill beat in the asakaa style, bouncing 808 slides, rattling hi-hats, aggressive horn stabs, 140 BPM, ${BASE}` },
];

export type AdMusicTrack = {
  id: string;
  title: string;
  mood: string;
  bpm: number;
  beat: number;
  firstBeat: number;
  path: string;
  seconds: number;
  license: string;
  createdAt: string;
};

export const AD_MUSIC_FOLDER = "_ad-music/v1";
