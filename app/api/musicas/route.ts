// Músicas do mural. Listar é público (o mural precisa); registrar e apagar exigem a senha.
import { NextResponse, type NextRequest } from 'next/server';
import { FORMATOS_MUSICA, repo } from '@/lib/repo';
import { erro, exigirSenha, falhaInterna } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json(await repo().listarMusicas(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return falhaInterna(e);
  }
}

export async function POST(req: NextRequest) {
  const negado = await exigirSenha();
  if (negado) return negado;
  const c = await req.json().catch(() => ({}));
  if (typeof c.id !== 'string' || !FORMATOS_MUSICA[c.extensao] || typeof c.nome !== 'string') {
    return erro('Dados da música incompletos.');
  }
  try {
    return NextResponse.json(await repo().registrarMusica(c.id, c.extensao, c.nome, Number(c.tamanho) || 0), { status: 201 });
  } catch (e) {
    if (e instanceof Error && /inválid/.test(e.message)) return erro(e.message);
    return falhaInterna(e);
  }
}

export async function DELETE(req: NextRequest) {
  const negado = await exigirSenha();
  if (negado) return negado;
  const c = await req.json().catch(() => ({}));
  const ids: unknown = c.ids;
  if (!Array.isArray(ids) || ids.length > 200 || !ids.every((i) => typeof i === 'string' && /^[0-9a-f-]{36}$/.test(i))) {
    return erro('Lista de músicas inválida.');
  }
  try {
    return NextResponse.json({ apagadas: await repo().apagarMusicas(ids) });
  } catch (e) {
    return falhaInterna(e);
  }
}
