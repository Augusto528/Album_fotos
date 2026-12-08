// Lista, registra e apaga fotos. Tudo aqui exige a senha.
import { NextResponse, type NextRequest } from 'next/server';
import { FotoRepetida, repo } from '@/lib/repo';
import { erro, exigirSenha, falhaInterna } from '@/lib/http';
import type { NovaFoto } from '@/lib/tipos';

export const dynamic = 'force-dynamic';

export async function GET() {
  const negado = await exigirSenha();
  if (negado) return negado;
  try {
    return NextResponse.json(await repo().listar(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return falhaInterna(e);
  }
}

/** Registra uma foto cujos arquivos o navegador já enviou. */
export async function POST(req: NextRequest) {
  const negado = await exigirSenha();
  if (negado) return negado;
  const n = (await req.json().catch(() => null)) as NovaFoto | null;
  if (!n || typeof n.id !== 'string' || typeof n.hash !== 'string') return erro('Dados da foto incompletos.');
  try {
    return NextResponse.json(await repo().registrar(n), { status: 201 });
  } catch (e) {
    if (e instanceof FotoRepetida) return erro(e.message, 409);
    if (e instanceof Error && /inválid/.test(e.message)) return erro(e.message);
    return falhaInterna(e);
  }
}

/** Apaga várias fotos de uma vez: { ids: [...] }. */
export async function DELETE(req: NextRequest) {
  const negado = await exigirSenha();
  if (negado) return negado;
  const corpo = await req.json().catch(() => ({}));
  const ids: unknown = corpo.ids;
  if (!Array.isArray(ids) || !ids.every((i) => typeof i === 'string' && /^[0-9a-f-]{36}$/.test(i))) {
    return erro('Lista de fotos inválida.');
  }
  if (ids.length > 1000) return erro('Apague no máximo 1000 fotos por vez.');
  try {
    return NextResponse.json({ apagadas: await repo().apagar(ids) });
  } catch (e) {
    return falhaInterna(e);
  }
}
