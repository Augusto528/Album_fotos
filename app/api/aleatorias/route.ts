// Sorteia fotos para o mural. Público: não precisa de senha.
import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { repo } from '@/lib/repo';
import { falhaInterna } from '@/lib/http';

export const dynamic = 'force-dynamic';

function embaralhar<T>(lista: T[]): T[] {
  const a = lista.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export async function GET(req: NextRequest) {
  try {
    const p = req.nextUrl.searchParams;
    const n = Math.min(Math.max(parseInt(p.get('n') ?? '', 10) || 5, 1), 60);
    const excluir = new Set((p.get('excluir') ?? '').split(',').filter(Boolean));
    const todas = await repo().listar();
    // Fotos da rodada anterior só voltam se faltar foto.
    const novas = embaralhar(todas.filter((f) => !excluir.has(f.id)));
    const repetidas = embaralhar(todas.filter((f) => excluir.has(f.id)));
    const escolhidas = novas.concat(repetidas).slice(0, n).map((f) => ({
      id: f.id, url: f.url, largura: f.largura, altura: f.altura, cor: f.cor,
    }));
    return NextResponse.json(escolhidas, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return falhaInterna(e);
  }
}
