// Recebe impressões digitais (hash) de fotos e diz quais já estão no álbum.
import { NextResponse, type NextRequest } from 'next/server';
import { repo } from '@/lib/repo';
import { erro, exigirSenha, falhaInterna } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const negado = await exigirSenha();
  if (negado) return negado;
  const corpo = await req.json().catch(() => ({}));
  const hashes: unknown = corpo.hashes;
  if (!Array.isArray(hashes) || hashes.length > 500 || !hashes.every((h) => typeof h === 'string')) {
    return erro('Lista inválida.');
  }
  try {
    return NextResponse.json({ existentes: await repo().hashesExistentes(hashes as string[]) });
  } catch (e) {
    return falhaInterna(e);
  }
}
