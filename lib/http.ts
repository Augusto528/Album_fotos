import { NextResponse } from 'next/server';
import { autorizado, configuracaoValida } from './auth';

export function erro(mensagem: string, status = 400) {
  return NextResponse.json({ erro: mensagem }, { status });
}

/** Garante que a requisição veio de quem tem a senha. Devolve uma resposta de erro, ou null. */
export async function exigirSenha(): Promise<NextResponse | null> {
  if (!configuracaoValida()) {
    return erro('Defina a variável ALBUM_SENHA no servidor para poder enviar e apagar fotos.', 503);
  }
  if (!(await autorizado())) return erro('Entre com a senha do álbum.', 401);
  return null;
}

export function falhaInterna(e: unknown) {
  console.error(e);
  return erro('Algo deu errado no servidor. Tente de novo.', 500);
}
