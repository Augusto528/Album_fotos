// Períodos (intervalos de anos) do modo cronológico. Listar é público; o resto exige a senha.
import { NextResponse, type NextRequest } from 'next/server';
import { PeriodoInexistente, repo } from '@/lib/repo';
import { erro, exigirSenha, falhaInterna } from '@/lib/http';
import { problemaNosAnos } from '@/lib/periodos';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f-]{36}$/;

export async function GET() {
  try {
    return NextResponse.json(await repo().listarPeriodos(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return falhaInterna(e);
  }
}

/** Cria um período: { anoInicio, anoFim }. Ele entra na lista na posição dos seus anos. */
export async function POST(req: NextRequest) {
  const negado = await exigirSenha();
  if (negado) return negado;
  const c = await req.json().catch(() => ({}));
  const problema = problemaNosAnos(c.anoInicio, c.anoFim);
  if (problema) return erro(problema);
  try {
    return NextResponse.json(await repo().criarPeriodo(c.anoInicio, c.anoFim), { status: 201 });
  } catch (e) {
    return falhaInterna(e);
  }
}

/** Muda os anos de um período: { id, anoInicio, anoFim }. */
export async function PATCH(req: NextRequest) {
  const negado = await exigirSenha();
  if (negado) return negado;
  const c = await req.json().catch(() => ({}));
  if (typeof c.id !== 'string' || !UUID.test(c.id)) return erro('Período inválido.');
  const problema = problemaNosAnos(c.anoInicio, c.anoFim);
  if (problema) return erro(problema);
  try {
    return NextResponse.json(await repo().editarPeriodo(c.id, c.anoInicio, c.anoFim));
  } catch (e) {
    if (e instanceof PeriodoInexistente) return erro(e.message, 404);
    return falhaInterna(e);
  }
}

/** Apaga um período: { id }. As fotos dele ficam sem período (não são apagadas). */
export async function DELETE(req: NextRequest) {
  const negado = await exigirSenha();
  if (negado) return negado;
  const c = await req.json().catch(() => ({}));
  if (typeof c.id !== 'string' || !UUID.test(c.id)) return erro('Período inválido.');
  try {
    await repo().apagarPeriodo(c.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return falhaInterna(e);
  }
}
