// Gera o endereço assinado para o navegador enviar um arquivo de música.
import { NextResponse, type NextRequest } from 'next/server';
import { FORMATOS_MUSICA, repo } from '@/lib/repo';
import { erro, exigirSenha, falhaInterna } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const negado = await exigirSenha();
  if (negado) return negado;
  const c = await req.json().catch(() => ({}));
  if (!FORMATOS_MUSICA[c.extensao]) return erro('Formato não aceito. Use MP3, M4A ou OGG.');
  try {
    return NextResponse.json(await repo().prepararMusica(c.extensao));
  } catch (e) {
    return falhaInterna(e);
  }
}
