// Senha do álbum: protege envio e exclusão de fotos.
//
// Ao acertar a senha, o navegador recebe um cookie httpOnly com uma assinatura
// derivada da senha. Trocar ALBUM_SENHA invalida todos os cookies antigos.

import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { usandoSupabase } from './repo';

export const COOKIE = 'album_sessao';
const VALIDADE_DIAS = 90;

function senha(): string {
  return process.env.ALBUM_SENHA ?? '';
}

function assinatura(s: string): string {
  return crypto.createHmac('sha256', s).update('sessao-album-v1').digest('hex');
}

function iguais(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Sem senha definida só é permitido usar em modo local (no próprio computador). */
export function senhaObrigatoria(): boolean {
  return Boolean(senha()) || usandoSupabase();
}

export function configuracaoValida(): boolean {
  return !usandoSupabase() || Boolean(senha());
}

export function senhaCorreta(tentativa: string): boolean {
  return Boolean(senha()) && iguais(tentativa, senha());
}

export function valorDoCookie(): string {
  return assinatura(senha());
}

export const opcoesCookie = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: VALIDADE_DIAS * 24 * 60 * 60,
};

/** Confere se quem fez a requisição entrou com a senha. */
export async function autorizado(): Promise<boolean> {
  if (!senhaObrigatoria()) return true;
  if (!senha()) return false;
  const valor = (await cookies()).get(COOKIE)?.value ?? '';
  return iguais(valor, valorDoCookie());
}
