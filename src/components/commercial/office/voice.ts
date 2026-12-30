import type { OfficePayload } from "@/lib/commercial/office/protocol";

type Signal = Omit<OfficePayload<"rtc">, "from" | "to">;
type Ice = NonNullable<Signal["ice"]>;
/** O que é preciso para perceber uma falha à distância: se o outro respondeu e que caminhos havia. */
export type VoiceReport = {
  ok: boolean;
  tries: number;
  answered: boolean;
  ice: string;
  mine: string;
  theirs: string;
};
export type MediaKind = "microphone" | "camera" | "screen";
/** Alguém ao alcance da minha voz. A sessão muda quando essa pessoa abre o escritório outra vez. */
export type InReach = { id: string; session: string; volume: number };

/** Ordem fixa das quatro faixas em cada ligação: ligar o microfone ou a câmara nunca obriga a renegociar. */
const SLOTS = ["audio", "video", "video", "audio"] as const;
const [MIC, CAM, SCREEN, SOUND] = [0, 1, 2, 3];
/** Quem se afasta deixa logo de me ouvir; a ligação espera um pouco, para não estar sempre a abrir e fechar. */
const LINGER_MS = 6000;
const ANSWER_MS = 6000;
const SPEAKING_LEVEL = 0.02;
const BASIC_ICE: RTCIceServer[] = [{ urls: "stun:stun.cloudflare.com:3478" }];

type Peer = {
  id: string;
  session: string;
  sid: string;
  pc: RTCPeerConnection;
  /** O volume com que ouço esta pessoa; 0 quando está fora de alcance. */
  volume: number;
  sound: HTMLAudioElement[];
  video: (MediaStream | undefined)[];
  ice: RTCIceCandidateInit[];
  out: RTCIceCandidateInit[];
  /** Tipos de caminho que cada lado ofereceu (host, srflx, relay). */
  mine: Set<string>;
  theirs: Set<string>;
  outTimer?: ReturnType<typeof setTimeout>;
  linger?: ReturnType<typeof setTimeout>;
  watch?: ReturnType<typeof setTimeout>;
};

/**
 * Voz, câmara e ecrã, de navegador para navegador (WebRTC). Só há ligação com quem está perto ou na mesma sala,
 * e o que é meu só segue para essas pessoas. Os avisos para ligar passam pelo canal privado do escritório.
 */
export class OfficeVoice {
  private peers = new Map<string, Peer>();
  private reach = new Map<string, InReach>();
  private mine = new Map<MediaKind, MediaStreamTrack>();
  private screenSound?: MediaStreamTrack;
  private asking = new Map<MediaKind, Promise<boolean>>();
  /** Pedidos que chegaram antes de eu ver a pessoa ao pé de mim. */
  private early = new Map<string, { sid: string; sdp: string; at: number }>();
  private earlyIce = new Map<string, RTCIceCandidateInit[]>();
  private fails = new Map<string, number>();
  private retryAt = new Map<string, number>();
  private servers: RTCIceServer[] = [];
  private serversAt = 0;
  private meter?: { ctx: AudioContext; node: AnalyserNode; data: Float32Array<ArrayBuffer> };
  private closed = false;
  private blocked = false;

  constructor(
    private meId: string,
    private on: {
      send: (to: string, signal: Signal) => void;
      ice: () => Promise<RTCIceServer[]>;
      change: () => void;
      error: (message: string) => void;
      /** O navegador parou uma faixa minha ("Parar partilha", microfone desligado do cabo). */
      ended: (kind: MediaKind) => void;
      /** Uma ligação falhou ou abriu: vai para os registos, sem nomes nem endereços. */
      report?: (r: VoiceReport) => void;
    },
  ) {
    window.addEventListener("pointerdown", this.unlock);
    window.addEventListener("click", this.unlock);
    window.addEventListener("keydown", this.unlock);
  }
  private unlock = () => {
    if (!this.blocked) return;
    this.blocked = false;
    for (const p of this.peers.values()) p.sound.forEach((a) => this.play(a));
  };

  /* ---------- o que é meu ---------- */
  setMine(kind: MediaKind, on: boolean): Promise<boolean> {
    if (!on) {
      this.drop(kind);
      return Promise.resolve(true);
    }
    if (this.mine.has(kind)) return Promise.resolve(true);
    // Dois cliques seguidos pedem o microfone uma vez.
    const pending = this.asking.get(kind);
    if (pending) return pending;
    const ask = this.take(kind).finally(() => this.asking.delete(kind));
    this.asking.set(kind, ask);
    return ask;
  }
  private async take(kind: MediaKind): Promise<boolean> {
    let stream: MediaStream;
    try {
      stream =
        kind === "screen"
          ? await navigator.mediaDevices.getDisplayMedia({
              video: { frameRate: 15 },
              audio: true,
            })
          : await navigator.mediaDevices.getUserMedia(
              kind === "microphone"
                ? {
                    audio: {
                      echoCancellation: true,
                      noiseSuppression: true,
                      autoGainControl: true,
                    },
                  }
                : { video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: 24 } },
            );
    } catch (err) {
      const name = (err as { name?: string } | null)?.name,
        cam = kind === "camera";
      // Fechar a janela de escolha do ecrã não é um erro.
      if (kind !== "screen")
        this.on.error(
          name === "NotAllowedError"
            ? `O navegador não deu acesso ${cam ? "à câmara" : "ao microfone"}. Carrega no cadeado ao lado do endereço e permite.`
            : name === "NotFoundError"
              ? `Não encontrei ${cam ? "nenhuma câmara" : "nenhum microfone"} neste aparelho.`
              : `Não consegui ligar ${cam ? "a câmara" : "o microfone"}. Vê se outra aplicação o está a usar.`,
        );
      else if (name !== "NotAllowedError") this.on.error("Não consegui partilhar o ecrã.");
      return false;
    }
    if (this.closed) {
      stream.getTracks().forEach((t) => t.stop());
      return false;
    }
    const track = (kind === "microphone" ? stream.getAudioTracks() : stream.getVideoTracks())[0];
    if (kind === "screen") {
      track.contentHint = "detail";
      this.screenSound = stream.getAudioTracks()[0];
    }
    this.mine.set(kind, track);
    track.addEventListener("ended", () => {
      if (this.mine.get(kind) !== track) return;
      this.drop(kind);
      this.on.ended(kind);
    });
    if (kind === "microphone") this.listenToMe(stream);
    this.peers.forEach((p) => this.give(p));
    this.on.change();
    return true;
  }
  private drop(kind: MediaKind) {
    const track = this.mine.get(kind);
    if (!track) return;
    this.mine.delete(kind);
    track.stop();
    if (kind === "screen") {
      this.screenSound?.stop();
      this.screenSound = undefined;
    }
    if (kind === "microphone") {
      void this.meter?.ctx.close().catch(() => {});
      this.meter = undefined;
    }
    this.peers.forEach((p) => this.give(p));
    this.on.change();
  }
  private listenToMe(stream: MediaStream) {
    try {
      const ctx = new AudioContext(),
        node = ctx.createAnalyser();
      node.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(node);
      this.meter = { ctx, node, data: new Float32Array(node.fftSize) };
    } catch {
      /* só serve para acender o meu nome quando falo */
    }
  }
  /** Entrega a esta pessoa o que é meu, ou nada, se já não está ao alcance. */
  private give(p: Peer) {
    const t = p.pc.getTransceivers();
    if (t.length < SLOTS.length) return;
    const near = p.volume > 0,
      want: (MediaStreamTrack | null)[] = [];
    want[MIC] = (near && this.mine.get("microphone")) || null;
    want[CAM] = (near && this.mine.get("camera")) || null;
    want[SCREEN] = (near && this.mine.get("screen")) || null;
    want[SOUND] = (near && this.screenSound) || null;
    want.forEach((track, i) => {
      if (t[i].sender.track !== track) void t[i].sender.replaceTrack(track).catch(() => {});
    });
    // Quanto mais gente, menor a imagem que mando a cada um: a internet de casa agradece.
    const crowd = [...this.peers.values()].filter((q) => q.volume > 0).length;
    void this.limit(
      t[CAM].sender,
      crowd > 4 ? 200_000 : crowd > 2 ? 400_000 : 800_000,
      crowd > 4 ? 2 : 1,
    );
    void this.limit(t[SCREEN].sender, crowd > 4 ? 800_000 : 1_800_000, 1);
  }
  private async limit(sender: RTCRtpSender, maxBitrate: number, scaleResolutionDownBy: number) {
    try {
      const q = sender.getParameters();
      if (!q.encodings?.length || q.encodings[0].maxBitrate === maxBitrate) return;
      Object.assign(q.encodings[0], { maxBitrate, scaleResolutionDownBy });
      await sender.setParameters(q);
    } catch {
      /* nem todos os navegadores deixam: fica o que ele escolher */
    }
  }

  /* ---------- quem está à volta ---------- */
  update(list: InReach[]) {
    if (this.closed) return;
    this.reach = new Map(list.map((r) => [r.id, r]));
    for (const p of [...this.peers.values()]) {
      const r = this.reach.get(p.id);
      if (r && r.session !== p.session) this.end(p, false);
      else this.setVolume(p, r?.volume ?? 0);
    }
    for (const r of list) {
      if (this.peers.has(r.id)) continue;
      const offer = this.early.get(r.id);
      if (offer) {
        this.early.delete(r.id);
        if (Date.now() - offer.at < 20_000) void this.accept(r, offer.sid, offer.sdp);
      } else if (this.starts(r.id) && Date.now() >= (this.retryAt.get(r.id) ?? 0))
        void this.offer(r);
    }
  }
  /** Só um dos dois é que liga, sempre o mesmo, para nunca ligarem ao mesmo tempo. */
  private starts = (id: string) => this.meId < id;
  private setVolume(p: Peer, volume: number) {
    if (volume === p.volume) return;
    const crossed = volume > 0 !== p.volume > 0;
    p.volume = volume;
    for (const a of p.sound) {
      a.volume = volume;
      // No iPhone o volume não muda: aí ou se ouve ou não se ouve.
      a.muted = volume === 0;
    }
    if (!crossed) return;
    clearTimeout(p.linger);
    if (!volume) p.linger = setTimeout(() => this.end(p, true), LINGER_MS);
    this.peers.forEach((q) => this.give(q));
    this.on.change();
  }

  /* ---------- ligar ---------- */
  private async iceServers() {
    if (!this.servers.length || Date.now() - this.serversAt > 6 * 3_600_000) {
      try {
        this.servers = await this.on.ice();
        this.serversAt = Date.now();
      } catch {
        // Falhou agora: usa o básico só desta vez e volta a pedir na próxima ligação.
        return this.servers.length ? this.servers : BASIC_ICE;
      }
    }
    return this.servers;
  }
  private async open(r: InReach, sid: string): Promise<Peer | null> {
    // Entra já no mapa com uma ligação vazia, para não abrir duas enquanto espero pelos servidores.
    const old = this.peers.get(r.id);
    if (old) this.end(old, false);
    const pc = new RTCPeerConnection({ iceServers: this.servers, bundlePolicy: "max-bundle" });
    const p: Peer = {
      id: r.id,
      session: r.session,
      sid,
      pc,
      volume: this.reach.get(r.id)?.volume ?? 0,
      sound: [],
      video: [],
      ice: this.earlyIce.get(sid) ?? [],
      out: [],
      mine: new Set(),
      theirs: new Set(),
    };
    this.earlyIce.delete(sid);
    this.peers.set(r.id, p);
    pc.onicecandidate = (ev) => {
      if (!ev.candidate) return;
      p.mine.add(`${ev.candidate.type}/${ev.candidate.protocol}`);
      p.out.push(ev.candidate.toJSON());
      p.outTimer ??= setTimeout(() => {
        p.outTimer = undefined;
        if (this.has(p)) this.on.send(p.id, { sid, kind: "ice", ice: p.out.splice(0) as Ice });
      }, 120);
    };
    pc.onconnectionstatechange = () => {
      if (!this.has(p)) return;
      const s = pc.connectionState;
      if (s === "connected") {
        clearTimeout(p.watch);
        this.report(p, true);
        this.fails.delete(p.id);
        this.give(p);
        this.on.change();
      } else if (s === "failed") this.lost(p);
      else if (s === "disconnected") {
        clearTimeout(p.watch);
        p.watch = setTimeout(() => pc.connectionState !== "connected" && this.lost(p), 5000);
      }
    };
    try {
      pc.setConfiguration({ iceServers: await this.iceServers(), bundlePolicy: "max-bundle" });
    } catch {
      /* sem os servidores ainda dá para ligar na mesma rede */
    }
    return this.has(p) ? p : null;
  }
  private has = (p: Peer) => !this.closed && this.peers.get(p.id) === p;
  private async offer(r: InReach) {
    const p = await this.open(r, crypto.randomUUID());
    if (!p) return;
    try {
      SLOTS.forEach((kind) => p.pc.addTransceiver(kind, { direction: "sendrecv" }));
      this.receive(p);
      this.give(p);
      await p.pc.setLocalDescription();
      if (!this.has(p)) return;
      this.on.send(p.id, { sid: p.sid, kind: "offer", sdp: p.pc.localDescription!.sdp });
      p.watch = setTimeout(
        () => p.pc.connectionState !== "connected" && this.lost(p),
        ANSWER_MS * 2,
      );
    } catch {
      if (this.has(p)) this.lost(p);
    }
  }
  private async accept(r: InReach, sid: string, sdp: string) {
    const p = await this.open(r, sid);
    if (!p) return;
    try {
      await p.pc.setRemoteDescription({ type: "offer", sdp });
      p.pc.getTransceivers().forEach((t) => (t.direction = "sendrecv"));
      this.receive(p);
      this.give(p);
      await p.pc.setLocalDescription();
      if (!this.has(p)) return;
      this.on.send(p.id, { sid, kind: "answer", sdp: p.pc.localDescription!.sdp });
      await this.addIce(p);
      p.watch = setTimeout(
        () => p.pc.connectionState !== "connected" && this.lost(p),
        ANSWER_MS * 2,
      );
    } catch {
      if (this.has(p)) this.lost(p);
    }
  }
  private receive(p: Peer) {
    p.pc.getTransceivers().forEach((t, i) => {
      const stream = new MediaStream([t.receiver.track]);
      if (SLOTS[i] === "video") {
        p.video[i] = stream;
        // A imagem só conta quando começa a chegar.
        t.receiver.track.onunmute = t.receiver.track.onmute = this.on.change;
        return;
      }
      const a = new Audio();
      a.autoplay = true;
      a.srcObject = stream;
      a.volume = p.volume;
      a.muted = p.volume === 0;
      p.sound.push(a);
      this.play(a);
    });
  }
  private play(a: HTMLAudioElement) {
    a.play().catch((err: { name?: string }) => {
      if (err?.name !== "NotAllowedError" || this.blocked) return;
      this.blocked = true;
      this.on.error("Clica em qualquer sítio para ouvires a tua equipa.");
    });
  }
  private async addIce(p: Peer) {
    for (const c of p.ice.splice(0)) {
      p.theirs.add(/ typ (\w+)/.exec(c.candidate ?? "")?.[1] ?? "?");
      await p.pc.addIceCandidate(c).catch(() => {});
    }
  }
  private report(p: Peer, ok: boolean) {
    this.on.report?.({
      ok,
      tries: this.fails.get(p.id) ?? 0,
      answered: Boolean(p.pc.remoteDescription),
      ice: p.pc.iceConnectionState,
      mine: [...p.mine].join(),
      theirs: [...p.theirs].join(),
    });
  }
  async receiveSignal(from: string, s: Signal) {
    if (this.closed) return;
    const p = this.peers.get(from);
    if (s.kind === "offer" && s.sdp) {
      const r = this.reach.get(from);
      if (r) await this.accept(r, s.sid, s.sdp);
      else this.early.set(from, { sid: s.sid, sdp: s.sdp, at: Date.now() });
    } else if (s.kind === "ice" && s.ice) {
      if (p?.sid === s.sid) {
        p.ice.push(...(s.ice as RTCIceCandidateInit[]));
        if (p.pc.remoteDescription) await this.addIce(p);
      } else {
        if (this.earlyIce.size > 40) this.earlyIce.clear();
        this.earlyIce.set(s.sid, [
          ...(this.earlyIce.get(s.sid) ?? []),
          ...(s.ice as RTCIceCandidateInit[]),
        ]);
      }
    } else if (!p || p.sid !== s.sid) return;
    else if (s.kind === "answer" && s.sdp) {
      try {
        await p.pc.setRemoteDescription({ type: "answer", sdp: s.sdp });
        await this.addIce(p);
        this.give(p);
      } catch {
        if (this.has(p)) this.lost(p);
      }
    } else if (s.kind === "bye") this.end(p, false);
  }
  /** A ligação caiu ou não chegou a abrir: tenta de novo, cada vez com mais calma. */
  private lost(p: Peer) {
    const n = (this.fails.get(p.id) ?? 0) + 1;
    this.fails.set(p.id, n);
    this.retryAt.set(p.id, Date.now() + Math.min(30_000, 1000 * 2 ** n));
    if (n <= 3) this.report(p, false);
    const answered = Boolean(p.pc.remoteDescription);
    this.end(p, true);
    if (n === 3)
      this.on.error(
        answered
          ? "A rede de um de vocês não está a deixar passar a voz. Vou continuar a tentar."
          : "O teu colega não respondeu à chamada. Se tiver a página aberta há muito tempo, pede-lhe para a recarregar.",
      );
  }
  private end(p: Peer, tell: boolean) {
    if (tell) this.on.send(p.id, { sid: p.sid, kind: "bye" });
    clearTimeout(p.outTimer);
    clearTimeout(p.linger);
    clearTimeout(p.watch);
    p.pc.onicecandidate = p.pc.onconnectionstatechange = null;
    p.pc.close();
    for (const a of p.sound) {
      a.pause();
      a.srcObject = null;
    }
    if (this.peers.get(p.id) === p) this.peers.delete(p.id);
    this.on.change();
  }

  /* ---------- para o ecrã ---------- */
  /** Quem está a falar agora, eu incluído. */
  speaking(): string[] {
    const ids: string[] = [];
    if (this.meter) {
      this.meter.node.getFloatTimeDomainData(this.meter.data);
      let sum = 0;
      for (const v of this.meter.data) sum += v * v;
      if (Math.sqrt(sum / this.meter.data.length) > SPEAKING_LEVEL) ids.push(this.meId);
    }
    for (const p of this.peers.values()) {
      const last = p.pc.getReceivers()[MIC]?.getSynchronizationSources?.()[0];
      if (
        p.volume > 0 &&
        (last?.audioLevel ?? 0) > SPEAKING_LEVEL &&
        performance.timeOrigin + performance.now() - last.timestamp < 1000
      )
        ids.push(p.id);
    }
    return ids;
  }
  private myVideo = new Map<string, MediaStream>();
  media = (id: string, kind: "camera" | "screen"): MediaStream | undefined => {
    if (id !== this.meId) {
      const p = this.peers.get(id);
      return p && p.volume > 0 ? p.video[kind === "camera" ? CAM : SCREEN] : undefined;
    }
    const track = this.mine.get(kind);
    if (!track) return undefined;
    const known = this.myVideo.get(kind);
    if (known?.getVideoTracks()[0] === track) return known;
    const s = new MediaStream([track]);
    this.myVideo.set(kind, s);
    return s;
  };
  /** Com quem estou mesmo ligado (para os testes e para o aviso "a ligar"). */
  connected(id: string) {
    return this.peers.get(id)?.pc.connectionState === "connected";
  }
  close() {
    for (const p of [...this.peers.values()]) this.end(p, true);
    this.closed = true;
    window.removeEventListener("pointerdown", this.unlock);
    window.removeEventListener("click", this.unlock);
    window.removeEventListener("keydown", this.unlock);
    for (const k of [...this.mine.keys()]) this.drop(k);
  }
}
