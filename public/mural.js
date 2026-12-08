// Mural de fotos de família: só as fotos, trocando sozinhas.
//
// Opções pela URL (todas opcionais):
//   ?n=4            quantas fotos por sorteio (1 a 12, padrão 4)
//   ?intervalo=15   segundos entre um sorteio e outro (padrão 15)
//
// Atalhos: espaço ou → sorteia agora · F tela cheia · clique duplo tela cheia.

const params = new URLSearchParams(location.search);
const N = Math.min(Math.max(parseInt(params.get('n'), 10) || 4, 1), 12);
const INTERVALO = Math.max(parseFloat(params.get('intervalo')) || 15, 4) * 1000;

const mural = document.getElementById('mural');
const vazio = document.getElementById('vazio');

let atuais = []; // [{ foto, img, el, peso, dx, dy, giro }]
let timer = null;
let trocando = false;

const aleatorio = (min, max) => min + Math.random() * (max - min);

function embaralhar(lista) {
  const a = lista.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Carrega a imagem por completo antes de mostrar, para saber suas dimensões.
function carregar(foto) {
  return new Promise((ok) => {
    const img = new Image();
    img.decoding = 'async';
    img.alt = '';
    img.onload = () => ok(img.naturalWidth ? img : null);
    img.onerror = () => ok(null);
    img.src = foto.url;
  });
}

// ---------- Layout ----------
// As fotos são distribuídas em linhas, como num álbum. Cada uma mantém sua proporção
// original (retrato, paisagem, quadrada) e recebe um "peso" aleatório que a deixa um
// pouco maior ou menor. Testamos 1, 2, 3... linhas e sorteamos uma das arrumações em
// que as fotos aparecem grandes na tela. Depois, cada uma ganha um leve giro e deslocamento.
function calcularLayout(itens, W, H) {
  const margem = Math.min(W, H) * 0.07;
  const gap = Math.min(W, H) * 0.045;
  const areaW = W - margem * 2;
  const areaH = H - margem * 2;

  const opcoes = [];
  for (let linhas = 1; linhas <= itens.length; linhas++) {
    const grupos = dividir(itens, linhas);
    const medidas = grupos.map((g) => {
      const somaRazoes = g.reduce((s, it) => s + it.razao * it.peso, 0);
      const alturaBase = (areaW - gap * (g.length - 1)) / somaRazoes;
      const alturaLinha = alturaBase * Math.max(...g.map((it) => it.peso));
      return { g, alturaBase, alturaLinha };
    });
    const alturaTotal = medidas.reduce((s, m) => s + m.alturaLinha, 0) + gap * (linhas - 1);
    const escala = Math.min(1, areaH / alturaTotal);
    const area = medidas.reduce((s, m) => s + m.g.reduce((a, it) => {
      const h = m.alturaBase * it.peso * escala;
      return a + h * h * it.razao;
    }, 0), 0);
    opcoes.push({ medidas, escala, alturaTotal, area });
  }

  // Sorteia entre as arrumações que aproveitam bem a tela (pelo menos 75% da melhor),
  // assim o mural não fica sempre com a mesma cara.
  const maior = Math.max(...opcoes.map((o) => o.area));
  const boas = opcoes.filter((o) => o.area >= maior * 0.75);
  const { medidas, escala, alturaTotal } = boas[Math.floor(Math.random() * boas.length)];
  let y = (H - alturaTotal * escala) / 2;
  const posicoes = new Map();
  for (const m of medidas) {
    const alturaLinha = m.alturaLinha * escala;
    const larguraLinha = m.g.reduce((s, it) => s + m.alturaBase * escala * it.peso * it.razao, 0)
      + gap * escala * (m.g.length - 1);
    let x = (W - larguraLinha) / 2;
    for (const it of m.g) {
      const h = m.alturaBase * escala * it.peso;
      const w = h * it.razao;
      // Deslocamento limitado ao espaço entre as fotos, para não cobrir a vizinha.
      const folga = gap * escala * 0.45;
      const folgaV = folga + (alturaLinha - h) / 2;
      let cx = x + w / 2 + Math.max(-folga, Math.min(folga, it.dx * w));
      let cy = y + alturaLinha / 2 + Math.max(-folgaV, Math.min(folgaV, it.dy * alturaLinha));
      // Nunca deixa a foto (já girada) sair da tela.
      const giro = Math.abs(it.giro) * Math.PI / 180;
      const meiaL = (w * Math.cos(giro) + h * Math.sin(giro)) / 2 + 8;
      const meiaA = (w * Math.sin(giro) + h * Math.cos(giro)) / 2 + 8;
      cx = Math.max(meiaL, Math.min(W - meiaL, cx));
      cy = Math.max(meiaA, Math.min(H - meiaA, cy));
      posicoes.set(it, { cx, cy, w, h });
      x += w + gap * escala;
    }
    y += alturaLinha + gap * escala;
  }
  return posicoes;
}

// Divide a lista em `linhas` grupos com quantidades parecidas.
function dividir(itens, linhas) {
  const grupos = [];
  let i = 0;
  for (let l = 0; l < linhas; l++) {
    const qtd = Math.round((itens.length - i) / (linhas - l));
    grupos.push(itens.slice(i, i + qtd));
    i += qtd;
  }
  return grupos.filter((g) => g.length);
}

function aplicarLayout(itens) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const pos = calcularLayout(itens, W, H);
  for (const it of itens) {
    const p = pos.get(it);
    // Borda de papel proporcional ao tamanho da foto.
    const borda = Math.round(Math.min(Math.max(Math.min(p.w, p.h) * 0.045, 6), 18));
    const w = p.w - borda * 2;
    const h = p.h - borda * 2;
    it.el.style.setProperty('--borda', `${borda}px`);
    it.el.style.width = `${w + borda * 2}px`;
    it.el.style.height = `${h + borda * 2}px`;
    it.el.style.left = `${p.cx}px`;
    it.el.style.top = `${p.cy}px`;
  }
}

// ---------- Sorteio e troca ----------
async function sortear() {
  if (trocando) return;
  trocando = true;
  try {
    const excluir = atuais.map((it) => it.foto.id).join(',');
    const r = await fetch(`/api/aleatorias?n=${N}&excluir=${encodeURIComponent(excluir)}`);
    const fotos = r.ok ? await r.json() : [];

    const carregadas = (await Promise.all(fotos.map(async (foto) => ({ foto, img: await carregar(foto) }))))
      .filter((x) => x.img);

    if (!carregadas.length) {
      vazio.hidden = atuais.length > 0;
      return;
    }
    vazio.hidden = true;

    const novos = embaralhar(carregadas).map(({ foto, img }) => {
      const el = document.createElement('figure');
      el.className = 'copia entrando';
      el.append(img);
      return {
        foto, img, el,
        razao: img.naturalWidth / img.naturalHeight,
        peso: aleatorio(0.78, 1.22),
        dx: aleatorio(-0.08, 0.08),
        dy: aleatorio(-0.1, 0.1),
        giro: aleatorio(-4, 4),
      };
    });

    // Tira as fotos atuais com calma.
    const antigos = atuais;
    antigos.forEach((it, i) => {
      it.el.style.setProperty('--atraso', `${i * 90}ms`);
      it.el.classList.remove('visivel');
      it.el.classList.add('saindo');
    });
    if (antigos.length) await esperar(900);

    // Coloca as novas, uma de cada vez.
    atuais = novos;
    novos.forEach((it, i) => {
      it.el.style.setProperty('--giro', `${it.giro.toFixed(2)}deg`);
      it.el.style.setProperty('--atraso', `${i * 260}ms`);
      it.el.style.zIndex = String(i + 1);
      mural.append(it.el);
    });
    aplicarLayout(novos);
    mural.getBoundingClientRect(); // força o navegador a aplicar o estado inicial
    requestAnimationFrame(() => novos.forEach((it) => {
      it.el.classList.remove('entrando');
      it.el.classList.add('visivel');
    }));

    setTimeout(() => antigos.forEach((it) => it.el.remove()), 1400);
  } catch {
    // Sem conexão: tenta de novo no próximo ciclo.
  } finally {
    trocando = false;
  }
}

const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

function agendar() {
  clearInterval(timer);
  timer = setInterval(sortear, INTERVALO);
}

// ---------- Interação mínima ----------
function telaCheia() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

window.addEventListener('keydown', (e) => {
  if (e.key === ' ' || e.key === 'ArrowRight') { e.preventDefault(); sortear(); agendar(); }
  if (e.key === 'f' || e.key === 'F') telaCheia();
});
window.addEventListener('dblclick', telaCheia);

// Esconde o cursor quando o mouse fica parado.
let timerMouse;
window.addEventListener('mousemove', () => {
  document.body.classList.remove('sem-mouse');
  clearTimeout(timerMouse);
  timerMouse = setTimeout(() => document.body.classList.add('sem-mouse'), 2500);
});

let timerResize;
window.addEventListener('resize', () => {
  clearTimeout(timerResize);
  timerResize = setTimeout(() => atuais.length && aplicarLayout(atuais), 150);
});

sortear();
agendar();
