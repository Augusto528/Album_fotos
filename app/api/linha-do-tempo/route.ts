// Modo cronológico do mural: os períodos, na ordem escolhida, cada um com as suas fotos.
// Público (o mural não pede senha). Fotos sem período não entram.
import { NextResponse } from 'next/server';
import { repo } from '@/lib/repo';
import { falhaInterna } from '@/lib/http';
import type { PeriodoMural } from '@/lib/tipos';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const r = repo();
    const [periodos, fotos] = await Promise.all([r.listarPeriodos(), r.listar()]);
    const porPeriodo = new Map<string, PeriodoMural>(
      periodos.map((p) => [p.id, { id: p.id, anoInicio: p.anoInicio, anoFim: p.anoFim, fotos: [] }]),
    );
    for (const f of fotos) {
      if (!f.periodoId) continue;
      porPeriodo.get(f.periodoId)?.fotos.push({ id: f.id, url: f.url, largura: f.largura, altura: f.altura, cor: f.cor });
    }
    const linha = [...porPeriodo.values()].filter((p) => p.fotos.length);
    return NextResponse.json(linha, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return falhaInterna(e);
  }
}
