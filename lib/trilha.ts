// Trilha sonora do mural.
//
// - Se houver músicas enviadas pela página /enviar, toca essas (em ordem embaralhada,
//   com entrada e saída suaves).
// - Se não houver, toca a música ambiente gerada no navegador (lib/ambiente.ts).
//
// Navegadores só deixam tocar som depois de um clique ou tecla da pessoa: por isso a
// trilha começa desligada e liga pelo botão do mural.

import { MusicaAmbiente, PRESETS } from './ambiente';

interface Faixa {
  nome: string;
  url?: string; // música enviada
  preset?: number; // ou um preset da música ambiente
}

const VOLUME = 0.55;
const embaralhar = <T,>(a: T[]) => {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

export class Trilha {
  private ctx: AudioContext | null = null;
  private ambiente: MusicaAmbiente | null = null;
  private audio: HTMLAudioElement | null = null;
  private faixas: Faixa[] = [];
  private indice = -1;
  private ligada = false;
  private animacao = 0;
  aoTrocarFaixa: (nome: string) => void = () => {};

  get tocando() {
    return this.ligada;
  }

  /** Busca as músicas enviadas; sem elas, usa os presets de música ambiente. */
  async carregarLista() {
    let enviadas: { nome: string; url: string }[] = [];
    try {
      const r = await fetch('/api/musicas');
      if (r.ok) enviadas = await r.json();
    } catch {
      // sem lista: fica com a música ambiente
    }
    this.faixas = enviadas.length
      ? embaralhar(enviadas.map((m) => ({ nome: m.nome.replace(/\.[^.]+$/, ''), url: m.url })))
      : embaralhar(PRESETS.map((p, i) => ({ nome: p.nome, preset: i })));
    this.indice = -1;
  }

  /** Liga a trilha. Precisa ser chamado a partir de um clique ou tecla. */
  async ligar() {
    if (this.ligada) return;
    this.ligada = true;
    if (!this.faixas.length) await this.carregarLista();
    await this.proxima();
  }

  async desligar() {
    if (!this.ligada) return;
    this.ligada = false;
    await Promise.all([this.pararAudio(1.5), this.ambiente?.parar(1.5)]);
  }

  async proxima() {
    if (!this.ligada || !this.faixas.length) return;
    this.indice = (this.indice + 1) % this.faixas.length;
    const faixa = this.faixas[this.indice];
    this.aoTrocarFaixa(faixa.nome);

    if (faixa.url) {
      await this.ambiente?.parar(1.5);
      await this.pararAudio(1.5);
      if (!this.ligada) return;
      const audio = new Audio(faixa.url);
      audio.preload = 'auto';
      audio.volume = 0;
      audio.onended = () => this.proxima();
      audio.onerror = () => setTimeout(() => this.proxima(), 1000);
      this.audio = audio;
      try {
        await audio.play();
        this.fade(audio, VOLUME, 3);
      } catch {
        this.ligada = false;
      }
    } else {
      await this.pararAudio(1.5);
      this.ctx ??= new AudioContext();
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      if (!this.ambiente) {
        const volume = this.ctx.createGain();
        volume.gain.value = VOLUME;
        volume.connect(this.ctx.destination);
        this.ambiente = new MusicaAmbiente(this.ctx, volume);
      }
      this.ambiente.iniciar(PRESETS[faixa.preset!]);
      // A música ambiente não termina sozinha: troca de "faixa" a cada ~4 minutos.
      clearTimeout(this.animacao);
      const atual = this.indice;
      this.animacao = window.setTimeout(() => {
        if (this.ligada && this.indice === atual) this.proxima();
      }, 4 * 60 * 1000);
    }
  }

  private async pararAudio(segundos: number) {
    const audio = this.audio;
    if (!audio) return;
    this.audio = null;
    audio.onended = null;
    audio.onerror = null;
    await this.fade(audio, 0, segundos);
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }

  /** Muda o volume de um <audio> aos poucos. */
  private fade(audio: HTMLAudioElement, alvo: number, segundos: number): Promise<void> {
    return new Promise((ok) => {
      // setInterval (e não requestAnimationFrame) para funcionar mesmo com a aba em segundo plano.
      const inicio = performance.now();
      const de = audio.volume;
      const timer = setInterval(() => {
        const t = Math.min(1, (performance.now() - inicio) / (segundos * 1000));
        audio.volume = Math.max(0, Math.min(1, de + (alvo - de) * t));
        if (t >= 1) {
          clearInterval(timer);
          ok();
        }
      }, 50);
    });
  }
}
