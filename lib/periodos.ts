// Regras dos períodos (intervalos de anos), usadas pelo servidor e pelas páginas.

export const ANO_MINIMO = 1800;
export const ANO_MAXIMO = 2200;

/** "1990 – 1995", ou só "1990" quando o período é de um ano. */
export function rotuloPeriodo(p: { anoInicio: number; anoFim: number }): string {
  return p.anoInicio === p.anoFim ? String(p.anoInicio) : `${p.anoInicio} – ${p.anoFim}`;
}

/** Confere dois anos digitados. Devolve a mensagem de erro, ou null se estiver tudo certo. */
export function problemaNosAnos(anoInicio: unknown, anoFim: unknown): string | null {
  const ok = (a: unknown) => Number.isInteger(a) && (a as number) >= ANO_MINIMO && (a as number) <= ANO_MAXIMO;
  if (!ok(anoInicio) || !ok(anoFim)) return `Use anos entre ${ANO_MINIMO} e ${ANO_MAXIMO}.`;
  if ((anoFim as number) < (anoInicio as number)) return 'O ano final vem antes do inicial.';
  return null;
}

/** Posição em que um período novo entra, para a lista continuar em ordem de anos. */
export function posicaoCronologica(lista: { anoInicio: number; anoFim: number }[], novo: { anoInicio: number; anoFim: number }): number {
  const i = lista.findIndex((p) => p.anoInicio > novo.anoInicio || (p.anoInicio === novo.anoInicio && p.anoFim > novo.anoFim));
  return i < 0 ? lista.length : i;
}
