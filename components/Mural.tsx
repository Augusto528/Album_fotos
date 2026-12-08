'use client';

// Mural de fotos de família: só as fotos, trocando sozinhas.
//
// A cada sorteio o mural escolhe QUANTAS fotos mostrar (normalmente de 3 a 6) olhando o
// formato das fotos sorteadas, e pinta o fundo com tons escuros das cores delas.
//
// Opções pela URL (todas opcionais):
//   ?n=4            fixa a quantidade de fotos por sorteio (1 a 12)
//   ?intervalo=15   segundos entre um sorteio e outro (padrão 15)
//
// Atalhos: espaço ou → sorteia agora · F tela cheia · clique duplo tela cheia.

import { useEffect, useRef, useState } from 'react';
import { aleatorio, escolherQuantidade, planejar, posicionar, type ItemLayout, type Plano, type Posicao } from '@/lib/layout';
import { escura, mediaCores } from '@/lib/cores';
import type { Cor } from '@/lib/tipos';

interface FotoSorteada {
  id: string;
  url: string;
  largura: number;
  altura: number;
  cor: Cor;
}

interface Item extends ItemLayout {
  foto: FotoSorteada;
  el: HTMLElement;
}

const CANDIDATAS = 10;
const esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

function carregar(url: string): Promise<HTMLImageElement | null> {
  return new Promise((ok) => {
    const img = new Image();
    img.decoding = 'async';
    img.alt = '';
    img.onload = () => ok(img.naturalWidth ? img : null);
    img.onerror = () => ok(null);
    img.src = url;
  });
}

export default function Mural() {
  const muralRef = useRef<HTMLElement>(null);
  const camadasRef = useRef<(HTMLDivElement | null)[]>([]);
  const [vazio, setVazio] = useState(false);

  useEffect(() => {
    const mural = muralRef.current!;
    const camadas = camadasRef.current as HTMLDivElement[];
    const params = new URLSearchParams(location.search);
    const nFixo = params.has('n') ? Math.min(Math.max(parseInt(params.get('n')!, 10) || 4, 1), 12) : null;
    const intervalo = Math.max(parseFloat(params.get('intervalo') ?? '') || 15, 4) * 1000;
    const tela = () => ({ W: window.innerWidth, H: window.innerHeight });

    let atuais: Item[] = [];
    let camadaAtiva = 0;
    let trocando = false;
    let vivo = true;

    function aplicar(itens: Item[], plano: Plano<Item>): Map<Item, Posicao> {
      const posicoes = posicionar(plano, tela());
      for (const it of itens) {
        const p = posicoes.get(it)!;
        const borda = Math.round(Math.min(Math.max(Math.min(p.w, p.h) * 0.045, 6), 18));
        it.el.style.setProperty('--borda', `${borda}px`);
        it.el.style.width = `${p.w}px`;
        it.el.style.height = `${p.h}px`;
        it.el.style.left = `${p.cx}px`;
        it.el.style.top = `${p.cy}px`;
      }
      return posicoes;
    }

    function pintarFundo(itens: Item[], posicoes: Map<Item, Posicao>) {
      const { W, H } = tela();
      const media = mediaCores(itens.map((it) => it.foto.cor));
      const brilhos = itens.map((it) => {
        const p = posicoes.get(it)!;
        const x = ((p.cx / W) * 100).toFixed(1);
        const y = ((p.cy / H) * 100).toFixed(1);
        const raio = Math.max(p.w, p.h) * 1.5;
        return `radial-gradient(circle ${raio.toFixed(0)}px at ${x}% ${y}%, ${escura(it.foto.cor, 0.27)}, transparent)`;
      });
      const base = `linear-gradient(160deg, ${escura(media, 0.2)}, ${escura(media, 0.1)})`;
      // Duas camadas que se revezam, para a cor mudar devagar.
      const proxima = camadas[1 - camadaAtiva];
      proxima.style.backgroundImage = [...brilhos, base].join(', ');
      proxima.classList.add('ativa');
      camadas[camadaAtiva].classList.remove('ativa');
      camadaAtiva = 1 - camadaAtiva;
    }

    async function sortear() {
      if (trocando || !vivo) return;
      trocando = true;
      try {
        const recentes = new Set(atuais.map((it) => it.foto.id));
        const pedir = nFixo ? Math.max(nFixo, CANDIDATAS) : CANDIDATAS;
        const r = await fetch(`/api/aleatorias?n=${pedir}&excluir=${encodeURIComponent([...recentes].join(','))}`);
        const fotos: FotoSorteada[] = r.ok ? await r.json() : [];
        if (!fotos.length) {
          setVazio(atuais.length === 0);
          return;
        }
        setVazio(false);

        // Fotos que acabaram de aparecer só entram se não houver outras suficientes.
        const semRepetir = fotos.filter((f) => !recentes.has(f.id));
        const base = semRepetir.length >= 3 || semRepetir.length === fotos.length ? semRepetir : fotos;

        const candidatas: Item[] = base.map((foto) => ({
          foto,
          el: document.createElement('figure'),
          razao: foto.largura / foto.altura,
          peso: aleatorio(0.82, 1.18),
          dx: aleatorio(-0.08, 0.08),
          dy: aleatorio(-0.1, 0.1),
          giro: aleatorio(-3.5, 3.5),
        }));
        let { escolha: novos } = escolherQuantidade(candidatas, tela(), nFixo);

        // Só baixa as fotos escolhidas (economiza internet), e espera carregarem.
        const imagens = await Promise.all(novos.map((it) => carregar(it.foto.url)));
        novos = novos.filter((it, i) => {
          const img = imagens[i];
          if (img) it.el.append(img);
          return Boolean(img);
        });
        if (!novos.length || !vivo) return;
        const plano = planejar(novos, tela());

        // Tira as fotos atuais com calma.
        const antigos = atuais;
        antigos.forEach((it, i) => {
          it.el.style.setProperty('--atraso', `${i * 90}ms`);
          it.el.classList.remove('visivel');
          it.el.classList.add('saindo');
        });
        if (antigos.length) await esperar(900);

        atuais = novos;
        novos.forEach((it, i) => {
          it.el.className = 'copia entrando';
          it.el.style.setProperty('--giro', `${it.giro.toFixed(2)}deg`);
          it.el.style.setProperty('--atraso', `${i * 240}ms`);
          it.el.style.zIndex = String(i + 1);
          mural.append(it.el);
        });
        pintarFundo(novos, aplicar(novos, plano));
        mural.getBoundingClientRect(); // força o navegador a aplicar o estado inicial
        requestAnimationFrame(() =>
          novos.forEach((it) => {
            it.el.classList.remove('entrando');
            it.el.classList.add('visivel');
          }),
        );
        setTimeout(() => antigos.forEach((it) => it.el.remove()), 1400);
      } catch (e) {
        console.warn('Falha ao sortear fotos:', e);
      } finally {
        trocando = false;
      }
    }

    let timer = setInterval(sortear, intervalo);
    const reagendar = () => {
      clearInterval(timer);
      timer = setInterval(sortear, intervalo);
    };

    const telaCheia = () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen?.().catch(() => {});
    };
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'ArrowRight') {
        e.preventDefault();
        sortear();
        reagendar();
      }
      if (e.key === 'f' || e.key === 'F') telaCheia();
    };

    // Esconde o cursor quando o mouse fica parado.
    let timerMouse: ReturnType<typeof setTimeout>;
    const aoMover = () => {
      document.body.classList.remove('sem-mouse');
      clearTimeout(timerMouse);
      timerMouse = setTimeout(() => document.body.classList.add('sem-mouse'), 2500);
    };

    // Ao mudar o tamanho da janela, refaz a arrumação das fotos que estão na tela.
    let timerResize: ReturnType<typeof setTimeout>;
    const aoRedimensionar = () => {
      clearTimeout(timerResize);
      timerResize = setTimeout(() => {
        if (atuais.length) pintarFundo(atuais, aplicar(atuais, planejar(atuais, tela())));
      }, 150);
    };

    window.addEventListener('keydown', aoTeclar);
    window.addEventListener('dblclick', telaCheia);
    window.addEventListener('mousemove', aoMover);
    window.addEventListener('resize', aoRedimensionar);
    sortear();

    return () => {
      vivo = false;
      clearInterval(timer);
      clearTimeout(timerMouse);
      clearTimeout(timerResize);
      window.removeEventListener('keydown', aoTeclar);
      window.removeEventListener('dblclick', telaCheia);
      window.removeEventListener('mousemove', aoMover);
      window.removeEventListener('resize', aoRedimensionar);
      mural.replaceChildren();
    };
  }, []);

  return (
    <>
      <div className="fundo" aria-hidden="true">
        <div className="fundo-camada ativa" ref={(el) => { camadasRef.current[0] = el; }} />
        <div className="fundo-camada" ref={(el) => { camadasRef.current[1] = el; }} />
        <div className="vinheta" />
      </div>
      <main ref={muralRef} className="mural" aria-live="polite" />
      {vazio && <p className="vazio">Ainda não há fotos no álbum.</p>}
    </>
  );
}
