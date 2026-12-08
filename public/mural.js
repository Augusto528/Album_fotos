// Mural de fotos de família: só as fotos, trocando sozinhas.
//
// A cada sorteio o mural escolhe QUANTAS fotos mostrar (normalmente de 3 a 6) olhando o
// formato das fotos sorteadas: fotos que ficam grandes juntas vêm em menor número,
// fotos que se encaixam bem vêm em maior número. O fundo acompanha as cores das fotos.
//
// Opções pela URL (todas opcionais):
//   ?n=4            fixa a quantidade de fotos por sorteio (1 a 12)
//   ?intervalo=15   segundos entre um sorteio e outro (padrão 15)
//
// Atalhos: espaço ou → sorteia agora · F tela cheia · clique duplo tela cheia.

const params = new URLSearchParams(location.search);
const N_FIXO = params.has('n') ? Math.min(Math.max(parseInt(params.get('n'), 10) || 4, 1), 12) : null;
const INTERVALO = Math.max(parseFloat(params.get('intervalo')) || 15, 4) * 1000;
const CANDIDATAS = 10; // quantas fotos pedir ao servidor para escolher a combinação

const mural = document.getElementById('mural');
const vazio = document.getElementById('vazio');
const camadas = [...document.querySelectorAll('.fundo-camada')];
let camadaAtiva = 0;

let atuais = []; // [{ foto, img, el, razao, peso, dx, dy, giro, cor }]
let timer = null;
let trocando = false;

const aleatorio = (min, max) => min + Math.random() * (max - min);
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

function embaralhar(lista) {
  const a = lista.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Sorteia um item usando pesos: [[valor, peso], ...]
function sortearComPeso(opcoes) {
  const total = opcoes.reduce((s, [, p]) => s + p, 0);
  let r = Math.random() * total;
  for (const [v, p] of opcoes) if ((r -= p) <= 0) return v;
  return opcoes[opcoes.length - 1][0];
}

// Carrega a imagem por completo antes de mostrar, para saber suas dimensões e cores.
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

// ---------- Cores ----------
// Reduz a foto a 24x24 pixels e tira a cor média, dando mais peso aos pixels com cor
// (para que uma foto com um vestido vermelho puxe o fundo para o vermelho).
function corDaFoto(img) {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 24;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 24, 24);
    const d = ctx.getImageData(0, 0, 24, 24).data;
    let r = 0, g = 0, b = 0, peso = 0;
    for (let i = 0; i < d.length; i += 4) {
      const max = Math.max(d[i], d[i + 1], d[i + 2]);
      const min = Math.min(d[i], d[i + 1], d[i + 2]);
      const w = 0.2 + (max - min) / 255; // pixels mais saturados contam mais
      r += d[i] * w; g += d[i + 1] * w; b += d[i + 2] * w; peso += w;
    }
    return rgbParaHsl(r / peso, g / peso, b / peso);
  } catch {
    return { h: 30, s: 0.15, l: 0.4 };
  }
}

function rgbParaHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 30, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s, l };
}

// Versão escura e calma de uma cor: boa para fundo, não cansa a vista.
function escura(cor, luz) {
  // Fotos em preto e branco ganham um cinza levemente quente.
  const pb = cor.s < 0.08;
  const s = pb ? 0.1 : Math.min(cor.s * 0.9, 0.5);
  const h = pb ? 30 : cor.h;
  return `hsl(${h.toFixed(0)} ${(s * 100).toFixed(0)}% ${(luz * 100).toFixed(1)}%)`;
}

// Média de várias cores (no círculo de matizes, para não errar entre vermelho e roxo).
function mediaCores(cores) {
  let x = 0, y = 0, s = 0;
  for (const c of cores) {
    x += Math.cos(c.h * Math.PI / 180) * (c.s + 0.05);
    y += Math.sin(c.h * Math.PI / 180) * (c.s + 0.05);
    s += c.s;
  }
  const h = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  return { h, s: s / cores.length };
}

function pintarFundo(itens, posicoes) {
  const W = window.innerWidth, H = window.innerHeight;
  const media = mediaCores(itens.map((it) => it.cor));
  const brilhos = itens.map((it) => {
    const p = posicoes.get(it);
    const x = ((p.cx / W) * 100).toFixed(1);
    const y = ((p.cy / H) * 100).toFixed(1);
    const raio = Math.max(p.w, p.h) * 1.5;
    return `radial-gradient(circle ${raio.toFixed(0)}px at ${x}% ${y}%, ${escura(it.cor, 0.27)}, transparent)`;
  });
  const base = `linear-gradient(160deg, ${escura(media, 0.2)}, ${escura(media, 0.1)})`;

  // Duas camadas que se revezam, para a cor mudar devagar.
  const proxima = camadas[1 - camadaAtiva];
  proxima.style.backgroundImage = [...brilhos, base].join(', ');
  proxima.classList.add('ativa');
  camadas[camadaAtiva].classList.remove('ativa');
  camadaAtiva = 1 - camadaAtiva;
}

// ---------- Layout ----------
// As fotos são distribuídas em linhas, como num álbum. Cada uma mantém sua proporção
// original e recebe um "peso" aleatório que a deixa um pouco maior ou menor. Testamos
// várias divisões em linhas e ordens, e guardamos a que deixa as fotos maiores.
// O espaço que sobra é repartido entre as fotos (sem exagero), para não aglomerar
// nem deixar buracos grandes.
function medidasTela() {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const menor = Math.min(W, H);
  return { W, H, margem: menor * 0.065, gap: menor * 0.06 };
}

function planejar(itens) {
  const { W, H, margem, gap } = medidasTela();
  const areaW = W - margem * 2;
  const areaH = H - margem * 2;
  const maxLinhas = Math.min(itens.length, H > W ? 5 : 3);

  let melhor = null;
  const ordens = [itens, ...Array.from({ length: 5 }, () => embaralhar(itens))];
  for (const ordem of ordens) {
    for (let linhas = 1; linhas <= maxLinhas; linhas++) {
      const grupos = dividir(ordem, linhas);
      const medidas = grupos.map((g) => {
        const somaRazoes = g.reduce((s, it) => s + it.razao * it.peso, 0);
        const alturaBase = (areaW - gap * (g.length - 1)) / somaRazoes;
        const alturaLinha = alturaBase * Math.max(...g.map((it) => it.peso));
        return { g, alturaBase, alturaLinha };
      });
      const alturaTotal = medidas.reduce((s, m) => s + m.alturaLinha, 0) + gap * (linhas - 1);
      const escala = Math.min(1, areaH / alturaTotal);
      let area = 0;
      let menorFoto = Infinity;
      for (const m of medidas) for (const it of m.g) {
        const h = m.alturaBase * it.peso * escala;
        area += h * h * it.razao;
        menorFoto = Math.min(menorFoto, h * h * it.razao);
      }
      const cobertura = area / (W * H);
      // Penaliza combinações em que uma foto fica minúscula perto das outras.
      const equilibrio = Math.min(1, (menorFoto * itens.length) / area / 0.45);
      // Acima de ~62% da tela ocupada as fotos ficam apertadas: isso também perde pontos.
      const aperto = Math.max(0, cobertura - 0.62) * 1.5;
      const nota = (cobertura - aperto) * (0.75 + 0.25 * equilibrio);
      if (!melhor || nota > melhor.nota) melhor = { medidas, escala, alturaTotal, cobertura, nota };
    }
  }
  return melhor;
}

function posicionar(plano) {
  const { W, H, margem, gap } = medidasTela();
  const areaW = W - margem * 2;
  const areaH = H - margem * 2;
  const { medidas, escala, alturaTotal } = plano;
  const linhas = medidas.length;

  // Espaço vertical que sobra: uma parte vira respiro entre as linhas.
  const sobraV = Math.max(0, areaH - alturaTotal * escala);
  const extraV = Math.min(sobraV / (linhas + 1), gap * 1.2);
  const gapV = gap * escala + extraV;
  const alturaBloco = alturaTotal * escala + extraV * (linhas - 1);
  let y = (H - alturaBloco) / 2;

  const posicoes = new Map();
  for (const m of medidas) {
    const alturaLinha = m.alturaLinha * escala;
    const larguraFotos = m.g.reduce((s, it) => s + m.alturaBase * escala * it.peso * it.razao, 0);
    // Espaço horizontal que sobra na linha: idem.
    const sobraH = Math.max(0, areaW - larguraFotos - gap * escala * (m.g.length - 1));
    const extraH = Math.min(sobraH / (m.g.length + 1), gap * 1.5);
    const gapH = gap * escala + extraH;
    let x = (W - (larguraFotos + gapH * (m.g.length - 1))) / 2;

    for (const it of m.g) {
      const h = m.alturaBase * escala * it.peso;
      const w = h * it.razao;
      // Deslocamento limitado ao espaço entre as fotos, para não cobrir a vizinha.
      const folga = gapH * 0.4;
      const folgaV = gapV * 0.4 + (alturaLinha - h) / 2;
      let cx = x + w / 2 + Math.max(-folga, Math.min(folga, it.dx * w));
      let cy = y + alturaLinha / 2 + Math.max(-folgaV, Math.min(folgaV, it.dy * alturaLinha));
      // Nunca deixa a foto (já girada) sair da tela.
      const giro = Math.abs(it.giro) * Math.PI / 180;
      const meiaL = (w * Math.cos(giro) + h * Math.sin(giro)) / 2 + 8;
      const meiaA = (w * Math.sin(giro) + h * Math.cos(giro)) / 2 + 8;
      cx = Math.max(meiaL, Math.min(W - meiaL, cx));
      cy = Math.max(meiaA, Math.min(H - meiaA, cy));
      posicoes.set(it, { cx, cy, w, h });
      x += w + gapH;
    }
    y += alturaLinha + gapV;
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

function aplicar(itens, plano) {
  const posicoes = posicionar(plano);
  for (const it of itens) {
    const p = posicoes.get(it);
    const borda = Math.round(Math.min(Math.max(Math.min(p.w, p.h) * 0.045, 6), 18));
    it.el.style.setProperty('--borda', `${borda}px`);
    it.el.style.width = `${p.w}px`;
    it.el.style.height = `${p.h}px`;
    it.el.style.left = `${p.cx}px`;
    it.el.style.top = `${p.cy}px`;
  }
  return posicoes;
}

// ---------- Quantas fotos mostrar ----------
// Para cada quantidade possível, testa algumas combinações das fotos candidatas e vê
// quanto da tela elas ocupam. Quantidades que deixam as fotos pequenas demais ou a tela
// vazia demais são descartadas; entre as boas, sorteia uma (com preferência por 4).
function escolherQuantidade(candidatas) {
  const { W, H } = medidasTela();
  const retrato = H > W * 1.1;
  const pequena = Math.min(W, H) < 500;
  let faixa = N_FIXO
    ? [Math.min(N_FIXO, candidatas.length)]
    : (retrato || pequena ? [2, 3, 4] : [3, 4, 5, 6]).filter((k) => k <= candidatas.length);
  if (!faixa.length) faixa = [candidatas.length];

  const preferencia = { 2: 0.6, 3: 1, 4: 1.4, 5: 1.1, 6: 0.8 };
  const resultados = [];
  for (const k of faixa) {
    let melhor = null;
    for (let t = 0; t < 4; t++) {
      const escolha = (t === 0 ? candidatas : embaralhar(candidatas)).slice(0, k);
      const plano = planejar(escolha);
      if (!melhor || plano.nota > melhor.plano.nota) melhor = { k, escolha, plano };
    }
    resultados.push(melhor);
  }

  const maior = Math.max(...resultados.map((r) => r.plano.nota));
  // Aceita quem chega perto da melhor e ocupa pelo menos ~30% da tela.
  const boas = resultados.filter((r) => r.plano.nota >= maior * 0.8 && r.plano.cobertura >= 0.3);
  const opcoes = (boas.length ? boas : resultados).map((r) => [r, preferencia[r.k] || 1]);
  return sortearComPeso(opcoes);
}

// ---------- Sorteio e troca ----------
async function sortear() {
  if (trocando) return;
  trocando = true;
  try {
    const excluir = atuais.map((it) => it.foto.id).join(',');
    const pedir = N_FIXO ? Math.max(N_FIXO, CANDIDATAS) : CANDIDATAS;
    const r = await fetch(`/api/aleatorias?n=${pedir}&excluir=${encodeURIComponent(excluir)}`);
    const fotos = r.ok ? await r.json() : [];

    const carregadas = (await Promise.all(fotos.map(async (foto) => ({ foto, img: await carregar(foto) }))))
      .filter((x) => x.img);

    if (!carregadas.length) {
      vazio.hidden = atuais.length > 0;
      return;
    }
    vazio.hidden = true;

    // Fotos que acabaram de aparecer só entram se não houver outras.
    const recentes = new Set(atuais.map((it) => it.foto.id));
    const novasPrimeiro = [
      ...carregadas.filter((c) => !recentes.has(c.foto.id)),
      ...carregadas.filter((c) => recentes.has(c.foto.id)),
    ];
    const semRepetir = novasPrimeiro.filter((c) => !recentes.has(c.foto.id));
    const base = semRepetir.length >= 3 || semRepetir.length === carregadas.length ? semRepetir : novasPrimeiro;

    const candidatas = base.map(({ foto, img }) => {
      const el = document.createElement('figure');
      el.className = 'copia entrando';
      return {
        foto, img, el,
        razao: img.naturalWidth / img.naturalHeight,
        peso: aleatorio(0.82, 1.18),
        dx: aleatorio(-0.08, 0.08),
        dy: aleatorio(-0.1, 0.1),
        giro: aleatorio(-3.5, 3.5),
      };
    });

    const { escolha: novos, plano } = escolherQuantidade(candidatas);
    for (const it of novos) {
      it.el.append(it.img);
      it.cor = corDaFoto(it.img);
    }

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
      it.el.style.setProperty('--giro', `${it.giro.toFixed(2)}deg`);
      it.el.style.setProperty('--atraso', `${i * 240}ms`);
      it.el.style.zIndex = String(i + 1);
      mural.append(it.el);
    });
    const posicoes = aplicar(novos, plano);
    pintarFundo(novos, posicoes);
    mural.getBoundingClientRect(); // força o navegador a aplicar o estado inicial
    requestAnimationFrame(() => novos.forEach((it) => {
      it.el.classList.remove('entrando');
      it.el.classList.add('visivel');
    }));

    setTimeout(() => antigos.forEach((it) => it.el.remove()), 1400);
  } catch (e) {
    console.warn('Falha ao sortear fotos:', e);
  } finally {
    trocando = false;
  }
}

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

// Ao mudar o tamanho da janela, refaz a arrumação das fotos que estão na tela.
let timerResize;
window.addEventListener('resize', () => {
  clearTimeout(timerResize);
  timerResize = setTimeout(() => {
    if (!atuais.length) return;
    pintarFundo(atuais, aplicar(atuais, planejar(atuais)));
  }, 150);
});

sortear();
agendar();
