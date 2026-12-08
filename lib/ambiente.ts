// Música ambiente gerada no próprio navegador (Web Audio), feita para o mural.
//
// Não é uma gravação: são acordes suaves e uma melodia de piano/caixinha de música
// sorteada nota a nota, com reverberação e um leve chiado de disco antigo. Nunca se
// repete igual, não gasta internet e não tem questão de direitos autorais: é original
// deste projeto.

export interface Preset {
  nome: string;
  /** Nota MIDI da tônica (60 = dó central). */
  tonica: number;
  /** Escala usada na melodia, em semitons a partir da tônica. */
  escala: number[];
  /** Acordes da progressão, em semitons a partir da tônica. */
  acordes: number[][];
  /** Duração de cada acorde, em segundos. */
  duracao: number;
  timbre: 'piano' | 'caixinha';
  /** Frequência de corte do filtro (mais baixa = mais abafado, mais "antigo"). */
  brilho: number;
  /** Notas da melodia por acorde (média). */
  densidade: number;
}

export const PRESETS: Preset[] = [
  {
    nome: 'Caixinha de música',
    tonica: 60,
    escala: [0, 2, 4, 7, 9],
    acordes: [[0, 4, 7, 11], [-3, 0, 4, 7], [-7, -3, 0, 4], [-5, -1, 2, 9]],
    duracao: 6,
    timbre: 'caixinha',
    brilho: 2600,
    densidade: 4,
  },
  {
    nome: 'Tarde na varanda',
    tonica: 65,
    escala: [0, 2, 4, 7, 9],
    acordes: [[0, 4, 7, 14], [-3, 0, 5, 9], [-7, -3, 2, 5], [-5, 2, 4, 9]],
    duracao: 7,
    timbre: 'piano',
    brilho: 1800,
    densidade: 3,
  },
  {
    nome: 'Lembranças',
    tonica: 57,
    escala: [0, 3, 5, 7, 10],
    acordes: [[0, 3, 7, 14], [-4, 0, 3, 7], [3, 7, 10, 14], [-2, 2, 5, 9]],
    duracao: 8,
    timbre: 'piano',
    brilho: 1400,
    densidade: 2.5,
  },
  {
    nome: 'Entardecer',
    tonica: 62,
    escala: [0, 2, 4, 6, 9, 11],
    acordes: [[0, 4, 7, 11], [2, 5, 9, 12], [-3, 2, 5, 9], [-7, -1, 2, 6]],
    duracao: 7,
    timbre: 'piano',
    brilho: 2000,
    densidade: 3,
  },
];

// Ganho final: deixa a música ambiente num volume parecido com o de uma gravação tocada no mural.
const GANHO = 2.8;
const freq = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
const aleatorio = (min: number, max: number) => min + Math.random() * (max - min);

export class MusicaAmbiente {
  private ctx: AudioContext;
  private saida: GainNode;
  private filtro: BiquadFilterNode;
  private reverb: ConvolverNode;
  private chiado: AudioBufferSourceNode | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private preset: Preset = PRESETS[0];
  private indiceAcorde = 0;
  private ultimaNota = 2;
  private tocando = false;

  constructor(ctx: AudioContext, destino: AudioNode) {
    this.ctx = ctx;
    this.saida = ctx.createGain();
    this.saida.gain.value = 0;

    this.filtro = ctx.createBiquadFilter();
    this.filtro.type = 'lowpass';
    this.filtro.Q.value = 0.3;

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.respostaSala(4.5);
    const molhado = ctx.createGain();
    molhado.gain.value = 0.55;
    const seco = ctx.createGain();
    seco.gain.value = 0.75;

    this.filtro.connect(seco).connect(this.saida);
    this.filtro.connect(this.reverb).connect(molhado).connect(this.saida);
    this.saida.connect(destino);
  }

  get nome() {
    return this.preset.nome;
  }

  /** Começa (ou troca para) um preset, com entrada suave. */
  iniciar(preset: Preset) {
    this.preset = preset;
    this.indiceAcorde = 0;
    this.filtro.frequency.setTargetAtTime(preset.brilho, this.ctx.currentTime, 0.5);
    if (!this.tocando) {
      this.tocando = true;
      this.iniciarChiado();
      this.agendarAcorde(this.ctx.currentTime + 0.1);
    }
    const g = this.saida.gain;
    g.cancelScheduledValues(this.ctx.currentTime);
    g.setValueAtTime(g.value, this.ctx.currentTime);
    g.linearRampToValueAtTime(GANHO, this.ctx.currentTime + 4);
  }

  /** Para com saída suave. Devolve quando o som terminou. */
  async parar(segundos = 2.5): Promise<void> {
    if (!this.tocando) return;
    const g = this.saida.gain;
    g.cancelScheduledValues(this.ctx.currentTime);
    g.setValueAtTime(g.value, this.ctx.currentTime);
    g.linearRampToValueAtTime(0, this.ctx.currentTime + segundos);
    await new Promise((ok) => setTimeout(ok, segundos * 1000 + 100));
    this.tocando = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.chiado?.stop();
    this.chiado = null;
  }

  // ---------- Partes da música ----------

  private agendarAcorde(inicio: number) {
    if (!this.tocando) return;
    const p = this.preset;
    const acorde = p.acordes[this.indiceAcorde % p.acordes.length];
    this.indiceAcorde++;

    // Acorde de fundo (pad) e baixo.
    for (const intervalo of acorde) this.pad(freq(p.tonica + intervalo), inicio, p.duracao);
    this.pad(freq(p.tonica + acorde[0] - 12), inicio, p.duracao, 0.5);

    // Melodia: notas esparsas, andando quase sempre por grau conjunto.
    const notas = Math.max(1, Math.round(aleatorio(p.densidade - 1, p.densidade + 1)));
    const tempos = Array.from({ length: notas }, () => aleatorio(0.3, p.duracao - 0.6)).sort((a, b) => a - b);
    const oitava = p.timbre === 'caixinha' ? 24 : 12;
    const graus = p.escala.length * 2;
    for (const t of tempos) {
      if (Math.random() < 0.15) continue; // respiros
      const passo = [-2, -1, -1, 1, 1, 2, 0][Math.floor(Math.random() * 7)];
      this.ultimaNota = Math.max(0, Math.min(graus - 1, this.ultimaNota + passo));
      const grau = this.ultimaNota;
      const midi = p.tonica + oitava + p.escala[grau % p.escala.length] + 12 * Math.floor(grau / p.escala.length);
      this.nota(freq(midi), inicio + t, aleatorio(0.45, 0.9));
    }

    // Agenda o próximo acorde um pouco antes do fim deste.
    const proximo = inicio + p.duracao;
    const espera = Math.max(0, (proximo - this.ctx.currentTime - 1) * 1000);
    this.timer = setTimeout(() => this.agendarAcorde(proximo), espera);
  }

  private pad(f: number, inicio: number, duracao: number, volume = 1) {
    const ctx = this.ctx;
    const env = ctx.createGain();
    const pico = 0.035 * volume;
    env.gain.setValueAtTime(0, inicio);
    env.gain.linearRampToValueAtTime(pico, inicio + 2.2);
    env.gain.setValueAtTime(pico, inicio + duracao - 0.5);
    env.gain.linearRampToValueAtTime(0, inicio + duracao + 2.5);
    env.connect(this.filtro);
    for (const [tipo, desafinar] of [['triangle', 0], ['sine', 4]] as const) {
      const o = ctx.createOscillator();
      o.type = tipo;
      o.frequency.value = f;
      o.detune.value = desafinar + aleatorio(-3, 3);
      o.connect(env);
      o.start(inicio);
      o.stop(inicio + duracao + 2.6);
    }
  }

  private nota(f: number, inicio: number, forca: number) {
    const ctx = this.ctx;
    const caixinha = this.preset.timbre === 'caixinha';
    const decaimento = caixinha ? 1.8 : aleatorio(2.8, 4);
    const env = ctx.createGain();
    const pico = 0.11 * forca;
    env.gain.setValueAtTime(0, inicio);
    env.gain.linearRampToValueAtTime(pico, inicio + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, inicio + decaimento);
    env.connect(this.filtro);
    // Harmônicos: piano (mais cheio) ou caixinha de música (mais metálico).
    const parciais = caixinha ? [[1, 1], [4, 0.25], [6.8, 0.06]] : [[1, 1], [2, 0.35], [3, 0.12], [4, 0.05]];
    for (const [mult, ganho] of parciais) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * mult;
      const g = ctx.createGain();
      g.gain.value = ganho;
      o.connect(g).connect(env);
      o.start(inicio);
      o.stop(inicio + decaimento + 0.1);
    }
  }

  /** Estalos bem baixinhos, como um disco de vinil antigo. */
  private iniciarChiado() {
    const ctx = this.ctx;
    const seg = 6;
    const buf = ctx.createBuffer(1, ctx.sampleRate * seg, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      d[i] = (Math.random() * 2 - 1) * 0.012; // chiado de fundo
      if (Math.random() < 0.00012) d[i] = (Math.random() * 2 - 1) * 0.6; // estalo
    }
    const fonte = ctx.createBufferSource();
    fonte.buffer = buf;
    fonte.loop = true;
    const banda = ctx.createBiquadFilter();
    banda.type = 'bandpass';
    banda.frequency.value = 2500;
    banda.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.value = 0.25;
    fonte.connect(banda).connect(g).connect(this.saida);
    fonte.start();
    this.chiado = fonte;
  }

  /** Resposta de uma sala (para a reverberação), gerada com ruído que decai. */
  private respostaSala(segundos: number): AudioBuffer {
    const ctx = this.ctx;
    const n = Math.floor(ctx.sampleRate * segundos);
    const buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    }
    return buf;
  }
}
