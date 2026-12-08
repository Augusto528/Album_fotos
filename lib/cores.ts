// Cores: tirar a cor de uma foto e gerar tons escuros e calmos para o fundo do mural.
import type { Cor } from './tipos';

export function rgbParaHsl(r: number, g: number, b: number): Cor {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 30, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s, l };
}

/** Cor média de pixels RGBA, dando mais peso aos pixels com cor. */
export function corMedia(pixels: Uint8ClampedArray): Cor {
  let r = 0, g = 0, b = 0, peso = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const max = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]);
    const min = Math.min(pixels[i], pixels[i + 1], pixels[i + 2]);
    const w = 0.2 + (max - min) / 255;
    r += pixels[i] * w;
    g += pixels[i + 1] * w;
    b += pixels[i + 2] * w;
    peso += w;
  }
  if (!peso) return { h: 30, s: 0.1, l: 0.4 };
  const c = rgbParaHsl(r / peso, g / peso, b / peso);
  return { h: Math.round(c.h), s: Number(c.s.toFixed(3)), l: Number(c.l.toFixed(3)) };
}

/** Versão escura e calma de uma cor: boa para fundo, não cansa a vista. */
export function escura(cor: Cor, luz: number): string {
  // Fotos em preto e branco ganham um cinza levemente quente.
  const pb = cor.s < 0.08;
  const s = pb ? 0.1 : Math.min(cor.s * 0.9, 0.5);
  const h = pb ? 30 : cor.h;
  return `hsl(${h.toFixed(0)} ${(s * 100).toFixed(0)}% ${(luz * 100).toFixed(1)}%)`;
}

/** Média de várias cores (no círculo de matizes, para não errar entre vermelho e roxo). */
export function mediaCores(cores: Cor[]): Cor {
  let x = 0, y = 0, s = 0;
  for (const c of cores) {
    x += Math.cos((c.h * Math.PI) / 180) * (c.s + 0.05);
    y += Math.sin((c.h * Math.PI) / 180) * (c.s + 0.05);
    s += c.s;
  }
  const h = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return { h, s: s / Math.max(cores.length, 1), l: 0.5 };
}
