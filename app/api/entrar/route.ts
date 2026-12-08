// Entrar e sair da área de envio.
import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE, opcoesCookie, senhaCorreta, senhaObrigatoria, configuracaoValida, autorizado, valorDoCookie } from '@/lib/auth';
import { erro } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Diz se a pessoa já está autorizada (e se o álbum pede senha). */
export async function GET() {
  return NextResponse.json({
    precisaSenha: senhaObrigatoria(),
    configurado: configuracaoValida(),
    autorizado: configuracaoValida() && (await autorizado()),
  });
}

export async function POST(req: NextRequest) {
  const corpo = await req.json().catch(() => ({}));
  const tentativa = typeof corpo.senha === 'string' ? corpo.senha : '';
  if (!configuracaoValida()) return erro('O servidor ainda não tem a senha configurada (ALBUM_SENHA).', 503);
  if (!senhaCorreta(tentativa)) {
    // Uma pequena espera deixa tentativas em massa bem mais lentas.
    await new Promise((ok) => setTimeout(ok, 800));
    return erro('Senha incorreta.', 401);
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, valorDoCookie(), opcoesCookie);
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, '', { ...opcoesCookie, maxAge: 0 });
  return res;
}
