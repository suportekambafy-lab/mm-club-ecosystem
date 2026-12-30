/** Number of times the sale bell sound is played for one closed sale. */
export const SALE_BELL_STRIKES = 3;

/** Pause between two strikes, in milliseconds. */
export const SALE_BELL_STRIKE_GAP_MS = 350;

/** Failsafe: never wait longer than this for one strike to finish, in milliseconds. */
export const SALE_BELL_STRIKE_TIMEOUT_MS = 2500;

export function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

export function waitEnded(audio: HTMLAudioElement) {
  return new Promise<void>((resolve) => {
    const done = () => {
      audio.removeEventListener("ended", done);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, SALE_BELL_STRIKE_TIMEOUT_MS);
    audio.addEventListener("ended", done);
  });
}
