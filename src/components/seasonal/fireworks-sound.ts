/**
 * Som do fogo de artifício, gerado no navegador (sem ficheiros de áudio):
 * subida do foguete, estouro com eco e o crepitar das faíscas.
 */
export type FireworksSound = {
  /** Foguete a subir durante `seconds`. `pan` vai de -1 (esquerda) a 1 (direita). */
  launch: (seconds: number, pan: number) => void;
  burst: (big: boolean, pan: number) => void;
};

function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/** Estalinhos soltos, mais juntos no início e a desaparecer. */
function crackleBuffer(ctx: BaseAudioContext): AudioBuffer {
  const seconds = 1.5;
  const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const length = Math.floor(ctx.sampleRate * 0.006);
  for (let n = 0; n < 90; n++) {
    const at = Math.random() ** 1.6;
    const start = Math.floor(at * (data.length - length));
    const level = (1 - at) * (0.3 + Math.random() * 0.7);
    for (let i = 0; i < length; i++) {
      data[start + i] += (Math.random() * 2 - 1) * level * Math.exp((-6 * i) / length);
    }
  }
  return buffer;
}

export function createFireworksSound(ctx: BaseAudioContext): FireworksSound {
  const noise = noiseBuffer(ctx);
  const crackles = [crackleBuffer(ctx), crackleBuffer(ctx), crackleBuffer(ctx)];

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -14;
  limiter.ratio.value = 8;
  limiter.attack.value = 0.002;
  const master = ctx.createGain();
  master.gain.value = 0.62;
  // Folga para o primeiro instante do estouro, que passa antes de o limitador atuar.
  const headroom = ctx.createGain();
  headroom.gain.value = 0.82;
  master.connect(limiter).connect(headroom).connect(ctx.destination);

  // Eco abafado, como num céu aberto.
  const echo = ctx.createDelay(1);
  echo.delayTime.value = 0.27;
  const echoTone = ctx.createBiquadFilter();
  echoTone.type = "lowpass";
  echoTone.frequency.value = 900;
  const echoLevel = ctx.createGain();
  echoLevel.gain.value = 0.34;
  echo.connect(echoTone).connect(echoLevel);
  echoLevel.connect(echo);
  echoLevel.connect(master);

  const output = (pan: number, withEcho: boolean): AudioNode => {
    const node = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if ("pan" in node) node.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    node.connect(master);
    if (withEcho) node.connect(echo);
    return node;
  };

  const play = (buffer: AudioBuffer, at: number, seconds: number, loop = false) => {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    source.start(at, loop ? Math.random() * 1.5 : 0);
    source.stop(at + seconds);
    return source;
  };

  return {
    launch(seconds, pan) {
      const t = ctx.currentTime;
      const out = output(pan, false);

      const air = ctx.createBiquadFilter();
      air.type = "bandpass";
      air.Q.value = 2.5;
      air.frequency.setValueAtTime(500, t);
      air.frequency.exponentialRampToValueAtTime(2400, t + seconds);
      const airLevel = ctx.createGain();
      airLevel.gain.setValueAtTime(0.0001, t);
      airLevel.gain.exponentialRampToValueAtTime(0.5, t + seconds * 0.35);
      airLevel.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
      play(noise, t, seconds, true).connect(air).connect(airLevel).connect(out);

      const whistle = ctx.createOscillator();
      whistle.frequency.setValueAtTime(750 + Math.random() * 250, t);
      whistle.frequency.exponentialRampToValueAtTime(1900 + Math.random() * 500, t + seconds);
      const whistleLevel = ctx.createGain();
      whistleLevel.gain.setValueAtTime(0.0001, t);
      whistleLevel.gain.exponentialRampToValueAtTime(0.07, t + seconds * 0.4);
      whistleLevel.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
      whistle.connect(whistleLevel).connect(out);
      whistle.start(t);
      whistle.stop(t + seconds);
    },

    burst(big, pan) {
      const t = ctx.currentTime;
      const out = output(pan, true);
      const level = big ? 1 : 0.5 + Math.random() * 0.2;
      const length = big ? 2.2 : 1.4;

      const body = ctx.createBiquadFilter();
      body.type = "lowpass";
      body.frequency.setValueAtTime(big ? 3200 : 2600, t);
      body.frequency.exponentialRampToValueAtTime(280, t + length * 0.5);
      const bodyLevel = ctx.createGain();
      bodyLevel.gain.setValueAtTime(level, t);
      bodyLevel.gain.exponentialRampToValueAtTime(0.0001, t + length);
      play(noise, t, length, true).connect(body).connect(bodyLevel).connect(out);

      const thump = ctx.createOscillator();
      thump.frequency.setValueAtTime(big ? 120 : 150, t);
      thump.frequency.exponentialRampToValueAtTime(38, t + 0.45);
      const thumpLevel = ctx.createGain();
      thumpLevel.gain.setValueAtTime(level, t);
      thumpLevel.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      thump.connect(thumpLevel).connect(out);
      thump.start(t);
      thump.stop(t + 0.6);

      const bright = ctx.createBiquadFilter();
      bright.type = "highpass";
      bright.frequency.value = 1800;
      const crackleLevel = ctx.createGain();
      crackleLevel.gain.value = big ? 0.55 : 0.32;
      play(crackles[Math.floor(Math.random() * crackles.length)], t + 0.22, 1.5)
        .connect(bright)
        .connect(crackleLevel)
        .connect(out);
    },
  };
}
