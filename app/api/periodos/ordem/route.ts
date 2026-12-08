// Salva a ordem dos períodos: { ids: [...] }, na sequência em que o mural deve mostrá-los.
import { NextResponse, type NextRequest } from 'next/server';
import { repo } from '@/lib/repo';
import { erro, exigirSenha, falhaInterna } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function PUT(req: NextRequest) {
  const negado = await exigirSenha();
  if (negado) return negado;
  const c = await req.json().catch(() => ({}));
  const ids: unknown = c.ids;
  if (!Array.isArray(ids) || ids.length > 500 || !ids.every((i) => typeof i === 'string' && /^[0-9a-f-]{36}$/.test(i))) {
    return erro('Lista de períodos inválida.');
  }
  try {
    await repo().reordenarPeriodos(ids as string[]);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return falhaInterna(e);
  }
}
