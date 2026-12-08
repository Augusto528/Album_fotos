// Só no modo local (sem Supabase): recebe e serve os arquivos das fotos da pasta .dados/.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { type NextRequest } from 'next/server';
import { FORMATOS_MUSICA, arquivoLocal, tokenLocal, usandoSupabase } from '@/lib/repo';
import { erro } from '@/lib/http';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ caminho: string[] }> };

async function resolver(ctx: Ctx) {
  if (usandoSupabase()) return null;
  const caminho = (await ctx.params).caminho.join('/');
  const arquivo = arquivoLocal(caminho);
  return arquivo ? { caminho, arquivo } : null;
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const r = await resolver(ctx);
  if (!r) return erro('Não encontrado.', 404);
  try {
    const dados = await fs.readFile(r.arquivo);
    return new Response(new Uint8Array(dados), {
      headers: { 'Content-Type': FORMATOS_MUSICA[r.caminho.split('.').pop()!] ?? 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' },
    });
  } catch {
    return erro('Não encontrado.', 404);
  }
}

// Mesmo formato do envio assinado do Supabase: PUT com FormData (campo '' = arquivo).
export async function PUT(req: NextRequest, ctx: Ctx) {
  const r = await resolver(ctx);
  if (!r) return erro('Não encontrado.', 404);
  const token = req.nextUrl.searchParams.get('token') ?? '';
  const esperado = tokenLocal(r.caminho);
  if (token.length !== esperado.length || !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(esperado))) {
    return erro('Endereço de envio inválido.', 403);
  }
  const form = await req.formData();
  const arquivo = form.get('');
  if (!(arquivo instanceof Blob)) return erro('Arquivo ausente.');
  if (arquivo.size > 50 * 1024 * 1024) return erro('Arquivo grande demais.', 413);
  await fs.mkdir(path.dirname(r.arquivo), { recursive: true });
  await fs.writeFile(r.arquivo, Buffer.from(await arquivo.arrayBuffer()));
  return Response.json({ Key: r.caminho });
}
