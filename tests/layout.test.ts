import { describe, expect, it } from 'vitest';
import { escolherQuantidade, planejar, posicionar, type ItemLayout } from '@/lib/layout';
import { corMedia, escura, rgbParaHsl } from '@/lib/cores';
import { areaDasFotos, LUGARES, medidasRotulo } from '@/lib/rotulo';
import { posicaoCronologica, problemaNosAnos, rotuloPeriodo } from '@/lib/periodos';

const razoes = [0.7, 1.5, 1, 0.8, 2.1, 0.67, 1.33, 1, 0.78, 1.4];
const item = (razao: number): ItemLayout => ({ razao, peso: 1, dx: 0.08, dy: -0.1, giro: 3.5 });

describe('layout do mural', () => {
  for (const tela of [{ W: 1600, H: 900 }, { W: 1024, H: 768 }, { W: 390, H: 844 }, { W: 3840, H: 2160 }]) {
    it(`mantém todas as fotos dentro da tela ${tela.W}x${tela.H}`, () => {
      for (let rodada = 0; rodada < 40; rodada++) {
        const { escolha, plano } = escolherQuantidade(razoes.map(item), tela);
        const pos = posicionar(plano, tela);
        for (const it of escolha) {
          const p = pos.get(it)!;
          expect(p.cx - p.w / 2).toBeGreaterThanOrEqual(0);
          expect(p.cy - p.h / 2).toBeGreaterThanOrEqual(0);
          expect(p.cx + p.w / 2).toBeLessThanOrEqual(tela.W);
          expect(p.cy + p.h / 2).toBeLessThanOrEqual(tela.H);
          // Mantém a proporção original da foto.
          expect(p.w / p.h).toBeCloseTo(it.razao, 5);
        }
      }
    });
  }

  it('varia a quantidade de fotos entre sorteios numa tela deitada', () => {
    const vistas = new Set<number>();
    for (let i = 0; i < 80; i++) vistas.add(escolherQuantidade(razoes.map(item), { W: 1600, H: 900 }).k);
    expect(vistas.size).toBeGreaterThanOrEqual(3);
    for (const k of vistas) expect(k).toBeGreaterThanOrEqual(3);
  });

  it('respeita a quantidade fixa', () => {
    expect(escolherQuantidade(razoes.map(item), { W: 1600, H: 900 }, 2).escolha).toHaveLength(2);
  });

  it('não ocupa a tela toda nem deixa vazia demais', () => {
    for (let i = 0; i < 30; i++) {
      const { plano } = escolherQuantidade(razoes.map(item), { W: 1600, H: 900 });
      expect(plano.cobertura).toBeGreaterThan(0.3);
      expect(plano.cobertura).toBeLessThan(0.8);
    }
  });

  it('funciona com uma foto só', () => {
    const plano = planejar([item(1.5)], { W: 1600, H: 900 });
    expect(plano.medidas).toHaveLength(1);
  });
});

describe('cores', () => {
  it('converte RGB em HSL', () => {
    const c = rgbParaHsl(255, 0, 0);
    expect(c.h).toBeCloseTo(0);
    expect(c.s).toBeCloseTo(1);
  });

  it('a cor média puxa para os pixels com cor', () => {
    const px = new Uint8ClampedArray([128, 128, 128, 255, 200, 40, 40, 255]);
    const c = corMedia(px);
    expect(c.h).toBeLessThan(20);
    expect(c.s).toBeGreaterThan(0.1);
  });

  it('fotos em preto e branco geram um fundo cinza quente', () => {
    expect(escura({ h: 200, s: 0.02, l: 0.5 }, 0.2)).toBe('hsl(30 10% 20.0%)');
  });
});

describe('rótulo dos anos no modo cronológico', () => {
  for (const tela of [{ W: 1600, H: 900 }, { W: 390, H: 844 }, { W: 1024, H: 768 }]) {
    it(`não deixa nenhuma foto encostar na faixa do rótulo em ${tela.W}x${tela.H}`, () => {
      for (const lugar of LUGARES) {
        const { faixa } = medidasRotulo(tela);
        const area = areaDasFotos(tela, lugar);
        for (let rodada = 0; rodada < 20; rodada++) {
          const { escolha, plano } = escolherQuantidade(razoes.map(item), area.tela);
          const pos = posicionar(plano, area.tela);
          for (const it of escolha) {
            const p = pos.get(it)!;
            const topo = p.cy + area.deslocY - p.h / 2;
            const base = p.cy + area.deslocY + p.h / 2;
            if (lugar.startsWith('topo')) expect(topo).toBeGreaterThanOrEqual(faixa);
            else expect(base).toBeLessThanOrEqual(tela.H - faixa);
          }
        }
      }
    });
  }
});

describe('períodos', () => {
  it('escreve o rótulo e confere os anos', () => {
    expect(rotuloPeriodo({ anoInicio: 1990, anoFim: 1995 })).toBe('1990 – 1995');
    expect(rotuloPeriodo({ anoInicio: 1972, anoFim: 1972 })).toBe('1972');
    expect(problemaNosAnos(1990, 1995)).toBeNull();
    expect(problemaNosAnos(1995, 1990)).toMatch(/antes/);
    expect(problemaNosAnos(19, 1990)).toMatch(/entre/);
  });
  it('encaixa um período novo na posição dos seus anos', () => {
    const lista = [{ anoInicio: 1970, anoFim: 1979 }, { anoInicio: 1990, anoFim: 1995 }];
    expect(posicaoCronologica(lista, { anoInicio: 1980, anoFim: 1989 })).toBe(1);
    expect(posicaoCronologica(lista, { anoInicio: 1960, anoFim: 1965 })).toBe(0);
    expect(posicaoCronologica(lista, { anoInicio: 2000, anoFim: 2005 })).toBe(2);
  });
});
