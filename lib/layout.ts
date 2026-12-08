// Arrumação das fotos no mural (funções puras, testáveis sem navegador).
//
// As fotos são distribuídas em linhas, como num álbum. Cada uma mantém sua proporção
// original e recebe um "peso" aleatório que a deixa um pouco maior ou menor. Testamos
// várias divisões em linhas e ordens, e guardamos a que deixa as fotos maiores sem
// apertar a tela. O espaço que sobra é repartido entre as fotos.

export interface ItemLayout {
  razao: number; // largura / altura
  peso: number; // 0.8 a 1.2: deixa a foto um pouco maior ou menor
  dx: number; // deslocamento sorteado, em fração da largura
  dy: number; // deslocamento sorteado, em fração da altura da linha
  giro: number; // graus
}

export interface Tela {
  W: number;
  H: number;
}

interface Linha<T> {
  g: T[];
  alturaBase: number;
  alturaLinha: number;
}

export interface Plano<T> {
  medidas: Linha<T>[];
  escala: number;
  alturaTotal: number;
  cobertura: number;
  nota: number;
}

export interface Posicao {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export const aleatorio = (min: number, max: number) => min + Math.random() * (max - min);

export function embaralhar<T>(lista: T[]): T[] {
  const a = lista.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function medidas({ W, H }: Tela) {
  const menor = Math.min(W, H);
  return { margem: menor * 0.065, gap: menor * 0.06 };
}

/** Divide a lista em `linhas` grupos com quantidades parecidas. */
export function dividir<T>(itens: T[], linhas: number): T[][] {
  const grupos: T[][] = [];
  let i = 0;
  for (let l = 0; l < linhas; l++) {
    const qtd = Math.round((itens.length - i) / (linhas - l));
    grupos.push(itens.slice(i, i + qtd));
    i += qtd;
  }
  return grupos.filter((g) => g.length);
}

export function planejar<T extends ItemLayout>(itens: T[], tela: Tela): Plano<T> {
  const { W, H } = tela;
  const { margem, gap } = medidas(tela);
  const areaW = W - margem * 2;
  const areaH = H - margem * 2;
  const maxLinhas = Math.min(itens.length, H > W ? 5 : 3);

  let melhor: Plano<T> | null = null;
  const ordens = [itens, ...Array.from({ length: 5 }, () => embaralhar(itens))];
  for (const ordem of ordens) {
    for (let linhas = 1; linhas <= maxLinhas; linhas++) {
      const grupos = dividir(ordem, linhas);
      const med = grupos.map((g) => {
        const somaRazoes = g.reduce((s, it) => s + it.razao * it.peso, 0);
        const alturaBase = (areaW - gap * (g.length - 1)) / somaRazoes;
        const alturaLinha = alturaBase * Math.max(...g.map((it) => it.peso));
        return { g, alturaBase, alturaLinha };
      });
      const alturaTotal = med.reduce((s, m) => s + m.alturaLinha, 0) + gap * (med.length - 1);
      const escala = Math.min(1, areaH / alturaTotal);
      let area = 0;
      let menorFoto = Infinity;
      for (const m of med) {
        for (const it of m.g) {
          const h = m.alturaBase * it.peso * escala;
          area += h * h * it.razao;
          menorFoto = Math.min(menorFoto, h * h * it.razao);
        }
      }
      const cobertura = area / (W * H);
      // Penaliza combinações em que uma foto fica minúscula perto das outras.
      const equilibrio = Math.min(1, (menorFoto * itens.length) / area / 0.45);
      // Acima de ~62% da tela ocupada as fotos ficam apertadas: isso também perde pontos.
      const aperto = Math.max(0, cobertura - 0.62) * 1.5;
      const nota = (cobertura - aperto) * (0.75 + 0.25 * equilibrio);
      if (!melhor || nota > melhor.nota) melhor = { medidas: med, escala, alturaTotal, cobertura, nota };
    }
  }
  return melhor!;
}

export function posicionar<T extends ItemLayout>(plano: Plano<T>, tela: Tela): Map<T, Posicao> {
  const { W, H } = tela;
  const { margem, gap } = medidas(tela);
  const areaW = W - margem * 2;
  const areaH = H - margem * 2;
  const { medidas: med, escala, alturaTotal } = plano;
  const linhas = med.length;

  // Espaço vertical que sobra: uma parte vira respiro entre as linhas.
  const sobraV = Math.max(0, areaH - alturaTotal * escala);
  const extraV = Math.min(sobraV / (linhas + 1), gap * 1.2);
  const gapV = gap * escala + extraV;
  const alturaBloco = alturaTotal * escala + extraV * (linhas - 1);
  let y = (H - alturaBloco) / 2;

  const posicoes = new Map<T, Posicao>();
  for (const m of med) {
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
      const giro = (Math.abs(it.giro) * Math.PI) / 180;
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

function sortearComPeso<V>(opcoes: [V, number][]): V {
  const total = opcoes.reduce((s, [, p]) => s + p, 0);
  let r = Math.random() * total;
  for (const [v, p] of opcoes) if ((r -= p) <= 0) return v;
  return opcoes[opcoes.length - 1][0];
}

/**
 * Decide quantas fotos mostrar. Para cada quantidade possível, testa algumas combinações
 * das candidatas e vê quanto da tela elas ocupam. Descarta as que deixam as fotos pequenas
 * demais ou a tela vazia demais; entre as boas, sorteia uma (com preferência por 4).
 */
export function escolherQuantidade<T extends ItemLayout>(
  candidatas: T[],
  tela: Tela,
  fixo: number | null = null,
): { k: number; escolha: T[]; plano: Plano<T> } {
  const { W, H } = tela;
  const retrato = H > W * 1.1;
  const pequena = Math.min(W, H) < 500;
  let faixa = fixo
    ? [Math.min(fixo, candidatas.length)]
    : (retrato || pequena ? [2, 3, 4] : [3, 4, 5, 6]).filter((k) => k <= candidatas.length);
  if (!faixa.length) faixa = [candidatas.length];

  const preferencia: Record<number, number> = { 2: 0.6, 3: 1, 4: 1.4, 5: 1.1, 6: 0.8 };
  const resultados = faixa.map((k) => {
    let melhor: { k: number; escolha: T[]; plano: Plano<T> } | null = null;
    for (let t = 0; t < 4; t++) {
      const escolha = (t === 0 ? candidatas : embaralhar(candidatas)).slice(0, k);
      const plano = planejar(escolha, tela);
      if (!melhor || plano.nota > melhor.plano.nota) melhor = { k, escolha, plano };
    }
    return melhor!;
  });

  const maior = Math.max(...resultados.map((r) => r.plano.nota));
  const boas = resultados.filter((r) => r.plano.nota >= maior * 0.8 && r.plano.cobertura >= 0.3);
  return sortearComPeso((boas.length ? boas : resultados).map((r) => [r, preferencia[r.k] ?? 1]));
}
