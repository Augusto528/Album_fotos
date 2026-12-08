// Preparo das fotos no navegador, antes do envio:
// - lê as dimensões e a cor média;
// - reduz fotos muito grandes para no máximo 2048 px no maior lado (o mural nunca mostra
//   maior que isso, e o plano gratuito do Supabase tem 1 GB);
// - gera uma miniatura de 480 px para a página de envio;
// - calcula uma impressão digital (SHA-256) do arquivo original, para pular repetidas.

import { corMedia } from './cores';
import type { Cor } from './tipos';

export const LADO_MAXIMO = 2048;
const LADO_MINIATURA = 480;

export interface FotoPreparada {
  foto: Blob;
  miniatura: Blob;
  largura: number;
  altura: number;
  cor: Cor;
}

export async function impressaoDigital(arquivo: Blob): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', await arquivo.arrayBuffer());
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function tela(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function paraJpeg(canvas: HTMLCanvasElement, qualidade: number): Promise<Blob> {
  return new Promise((ok, falha) =>
    canvas.toBlob((b) => (b ? ok(b) : falha(new Error('Não deu para converter a foto.'))), 'image/jpeg', qualidade),
  );
}

function desenhar(bitmap: ImageBitmap, ladoMax: number): HTMLCanvasElement {
  const escala = Math.min(1, ladoMax / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * escala));
  const h = Math.max(1, Math.round(bitmap.height * escala));
  const c = tela(w, h);
  const ctx = c.getContext('2d')!;
  // Fundo branco para PNGs com transparência (JPEG não tem transparência).
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, h);
  return c;
}

export async function prepararFoto(arquivo: File): Promise<FotoPreparada> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
  } catch {
    const heic = /\.(heic|heif)$/i.test(arquivo.name) || /hei[cf]/.test(arquivo.type);
    throw new Error(
      heic
        ? 'Formato HEIC (iPhone) não é aberto por este navegador. Converta para JPG ou envie pelo Safari.'
        : 'Não foi possível abrir este arquivo como imagem.',
    );
  }
  try {
    const { width: largura, height: altura } = bitmap;

    const amostra = tela(24, 24);
    const ctx = amostra.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bitmap, 0, 0, 24, 24);
    const cor = corMedia(ctx.getImageData(0, 0, 24, 24).data);

    // JPEG que já é pequeno o bastante vai como está; o resto é reduzido e convertido.
    const jaServe = arquivo.type === 'image/jpeg' && Math.max(largura, altura) <= LADO_MAXIMO;
    const grande = desenhar(bitmap, LADO_MAXIMO);
    const foto = jaServe ? arquivo : await paraJpeg(grande, 0.86);
    const miniatura = await paraJpeg(desenhar(bitmap, LADO_MINIATURA), 0.8);

    return { foto, miniatura, largura: grande.width, altura: grande.height, cor };
  } finally {
    bitmap.close();
  }
}

/** Envia um arquivo para um endereço assinado (Supabase Storage ou modo local). */
export function enviarArquivo(
  url: string,
  arquivo: Blob,
  aoProgredir?: (fracao: number) => void,
  nome = 'foto.jpg',
): Promise<void> {
  return new Promise((ok, falha) => {
    const form = new FormData();
    form.append('cacheControl', '31536000');
    form.append('', arquivo, nome);
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = (e) => e.lengthComputable && aoProgredir?.(e.loaded / e.total);
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? ok() : falha(new Error(`Falha no envio (erro ${xhr.status}).`));
    xhr.onerror = () => falha(new Error('Sem conexão com o armazenamento.'));
    xhr.send(form);
  });
}
