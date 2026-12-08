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
import { Trilha } from '@/lib/trilha';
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
  const [controlesVisiveis, setControlesVisiveis] = useState(true);
  const [somLigado, setSomLigado] = useState(false);
  const [faixa, setFaixa] = useState('');
  const sortearAgora = useRef<() => void>(() => {});
  // Foto aberta em tela cheia: lista das fotos que estavam no mural e qual delas.
  const [aberta, setAberta] = useState<{ urls: string[]; indice: number } | null>(null);
  const abertaRef = useRef(aberta);
  abertaRef.current = aberta;
  const entrouEmTelaCheia = useRef(false);
  const trilha = useRef<Trilha | null>(null);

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
      if (trocando || !vivo || abertaRef.current) return; // pausa enquanto uma foto está aberta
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
          it.el.classList.remove('visivel', 'assentada');
          it.el.onclick = null;
          it.el.classList.add('saindo');
        });
        if (antigos.length) await esperar(900);

        atuais = novos;
        novos.forEach((it, i) => {
          it.el.className = 'copia entrando';
          it.el.onclick = () => abrirFoto(atuais.map((a) => a.foto.url), atuais.indexOf(it));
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
        // Depois de entrar, a foto responde mais rápido ao mouse (sem o atraso da entrada).
        setTimeout(() => novos.forEach((it) => it.el.classList.contains('visivel') && it.el.classList.add('assentada')), 3200);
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
    sortearAgora.current = () => {
      sortear();
      reagendar();
    };

    const telaCheia = () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen?.().catch(() => {});
    };
    const aoTeclar = (e: KeyboardEvent) => {
      if (abertaRef.current) {
        if (e.key === 'Escape') fecharFoto();
        if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); moverFoto(1); }
        if (e.key === 'ArrowLeft') moverFoto(-1);
        return;
      }
      if (e.key === ' ' || e.key === 'ArrowRight') {
        e.preventDefault();
        sortear();
        reagendar();
      }
      if (e.key === 'f' || e.key === 'F') telaCheia();
      if (e.key === 'm' || e.key === 'M') alternarSom();
      if ((e.key === 'n' || e.key === 'N') && trilha.current?.tocando) trilha.current.proxima();
    };

    // Esconde o cursor e os botões quando o mouse fica parado.
    let timerMouse: ReturnType<typeof setTimeout>;
    const aoMover = () => {
      document.body.classList.remove('sem-mouse');
      setControlesVisiveis(true);
      clearTimeout(timerMouse);
      timerMouse = setTimeout(() => {
        document.body.classList.add('sem-mouse');
        setControlesVisiveis(false);
      }, 3000);
    };
    aoMover();

    // Se a pessoa deixou o som ligado da última vez, ele volta no primeiro clique ou tecla
    // (os navegadores não deixam tocar som antes disso).
    const religar = () => {
      if (localStorage.getItem('albumSom') === '1' && !trilha.current?.tocando) alternarSom();
    };
    window.addEventListener('pointerdown', religar, { once: true });
    window.addEventListener('keydown', religar, { once: true });

    // Ao mudar o tamanho da janela, refaz a arrumação das fotos que estão na tela.
    let timerResize: ReturnType<typeof setTimeout>;
    const aoRedimensionar = () => {
      clearTimeout(timerResize);
      timerResize = setTimeout(() => {
        if (atuais.length) pintarFundo(atuais, aplicar(atuais, planejar(atuais, tela())));
      }, 150);
    };

    // Se a pessoa sair da tela cheia pelo navegador (Esc), fecha a foto também.
    const aoMudarTelaCheia = () => {
      if (!document.fullscreenElement && entrouEmTelaCheia.current && abertaRef.current) fecharFoto();
    };
    document.addEventListener('fullscreenchange', aoMudarTelaCheia);
    window.addEventListener('keydown', aoTeclar);
    const aoClicarDuas = (e: MouseEvent) => {
      if (!(e.target as Element).closest?.('.controles')) telaCheia();
    };
    window.addEventListener('dblclick', aoClicarDuas);
    window.addEventListener('mousemove', aoMover);
    window.addEventListener('touchstart', aoMover);
    window.addEventListener('resize', aoRedimensionar);
    sortear();

    return () => {
      vivo = false;
      clearInterval(timer);
      clearTimeout(timerMouse);
      clearTimeout(timerResize);
      window.removeEventListener('keydown', aoTeclar);
      document.removeEventListener('fullscreenchange', aoMudarTelaCheia);
      window.removeEventListener('dblclick', aoClicarDuas);
      window.removeEventListener('mousemove', aoMover);
      window.removeEventListener('touchstart', aoMover);
      window.removeEventListener('pointerdown', religar);
      window.removeEventListener('keydown', religar);
      trilha.current?.desligar();
      window.removeEventListener('resize', aoRedimensionar);
      mural.replaceChildren();
    };
  }, []);

  // ---------- Foto em tela cheia ----------
  function abrirFoto(urls: string[], indice: number) {
    if (indice < 0) return;
    setAberta({ urls, indice });
    // Ocupa a tela toda de verdade (como um vídeo em tela cheia), se ainda não estiver.
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().then(() => { entrouEmTelaCheia.current = true; }).catch(() => {});
    }
  }

  function fecharFoto() {
    setAberta(null);
    if (entrouEmTelaCheia.current && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    entrouEmTelaCheia.current = false;
  }

  function moverFoto(d: number) {
    setAberta((a) => (a ? { ...a, indice: (a.indice + d + a.urls.length) % a.urls.length } : a));
  }

  // ---------- Som ----------
  const timerFaixa = useRef<ReturnType<typeof setTimeout>>(undefined);
  function mostrarFaixa(nome: string) {
    setFaixa(nome);
    clearTimeout(timerFaixa.current);
    timerFaixa.current = setTimeout(() => setFaixa(''), 6000);
  }

  // Declarada com function para poder ser usada dentro do useEffect acima.
  function alternarSom() {
    if (!trilha.current) {
      trilha.current = new Trilha();
      trilha.current.aoTrocarFaixa = mostrarFaixa;
    }
    const t = trilha.current;
    if (t.tocando) {
      t.desligar();
      setSomLigado(false);
      localStorage.setItem('albumSom', '0');
    } else {
      t.ligar();
      setSomLigado(true);
      localStorage.setItem('albumSom', '1');
    }
  }

  return (
    <>
      <div className="fundo" aria-hidden="true">
        <div className="fundo-camada ativa" ref={(el) => { camadasRef.current[0] = el; }} />
        <div className="fundo-camada" ref={(el) => { camadasRef.current[1] = el; }} />
        <div className="vinheta" />
      </div>
      <main ref={muralRef} className="mural" aria-live="polite" />
      {vazio && <p className="vazio">Ainda não há fotos no álbum.</p>}

      <div className={`controles ${controlesVisiveis ? 'visiveis' : ''}`}>
        <button title="Sortear outras fotos (espaço)" aria-label="Sortear outras fotos" onClick={() => sortearAgora.current()}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v4.5h-4.5" /></svg>
        </button>
        <button
          title={somLigado ? 'Desligar a música (M)' : 'Ligar a música (M)'}
          aria-label={somLigado ? 'Desligar a música' : 'Ligar a música'}
          aria-pressed={somLigado}
          onClick={alternarSom}
        >
          {somLigado ? (
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M16 9.5l5 5M21 9.5l-5 5" /></svg>
          )}
        </button>
        {somLigado && (
          <button title="Próxima música (N)" aria-label="Próxima música" onClick={() => trilha.current?.proxima()}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l8 6-8 6zM17 6v12" /></svg>
          </button>
        )}
      </div>
      {faixa && <p className="faixa" aria-live="polite">♪ {faixa}</p>}

      {aberta && (
        <div className="foto-aberta" onClick={fecharFoto} role="dialog" aria-label="Foto em tela cheia">
          {/* fundo: a própria foto, desfocada, para preencher a tela toda */}
          <div className="foto-aberta-fundo" style={{ backgroundImage: `url("${aberta.urls[aberta.indice]}")` }} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={aberta.urls[aberta.indice]} src={aberta.urls[aberta.indice]} alt="" />
          {aberta.urls.length > 1 && (
            <>
              <button className="foto-nav ant" aria-label="Foto anterior" onClick={(e) => { e.stopPropagation(); moverFoto(-1); }}>‹</button>
              <button className="foto-nav prox" aria-label="Próxima foto" onClick={(e) => { e.stopPropagation(); moverFoto(1); }}>›</button>
            </>
          )}
          <button className="foto-fechar" aria-label="Fechar" onClick={(e) => { e.stopPropagation(); fecharFoto(); }}>✕</button>
        </div>
      )}
    </>
  );
}
