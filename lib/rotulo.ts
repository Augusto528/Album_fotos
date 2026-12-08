// Onde fica o rótulo com os anos (ex.: "1990 – 1995") no modo cronológico do mural.
//
// Para o rótulo nunca cobrir uma foto, o mural reserva uma faixa fina no alto ou embaixo
// da tela e arruma as fotos só no espaço que sobra. O rótulo fica dentro dessa faixa,
// num lugar sorteado. Embaixo só vale o centro: à direita ficam os botões e à esquerda
// aparece o nome da música.

import type { Tela } from './layout';

export const LUGARES = ['topo-esq', 'topo-centro', 'topo-dir', 'base-centro'] as const;
export type LugarRotulo = (typeof LUGARES)[number];

/** Tamanho da letra do rótulo e altura da faixa reservada, em px. */
export function medidasRotulo({ W, H }: Tela) {
  const fonte = Math.round(Math.min(Math.max(Math.min(W, H) * 0.05, 24), 56));
  return { fonte, faixa: Math.round(fonte * 1.9) };
}

/** Espaço livre para as fotos (e quanto descer as fotos), dado onde está o rótulo. */
export function areaDasFotos(tela: Tela, lugar: LugarRotulo | null): { tela: Tela; deslocY: number } {
  if (!lugar) return { tela, deslocY: 0 };
  const { faixa } = medidasRotulo(tela);
  return { tela: { W: tela.W, H: tela.H - faixa }, deslocY: lugar.startsWith('topo') ? faixa : 0 };
}

/** Sorteia um lugar para o rótulo, diferente do anterior quando der. */
export function sortearLugar(anterior: LugarRotulo | null = null): LugarRotulo {
  const opcoes = LUGARES.filter((l) => l !== anterior);
  return opcoes[Math.floor(Math.random() * opcoes.length)];
}
