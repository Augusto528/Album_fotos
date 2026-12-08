// Gera endereços assinados para o navegador enviar os arquivos direto ao armazenamento.
import { NextResponse, type NextRequest } from 'next/server';
import { repo } from '@/lib/repo';
import { erro, exigirSenha, falhaInterna } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const negado = await exigirSenha();
  if (negado) return negado;
  const corpo = await req.json().catch(() => ({}));
  const quantidade = Number(corpo.quantidade);
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 20) return erro('Quantidade inválida (1 a 20).');
  try {
    return NextResponse.json(await repo().prepararEnvio(quantidade));
  } catch (e) {
    return falhaInterna(e);
  }
}
