// Mural: a página principal só mostra as fotos. O envio fica em /enviar.
import { Cormorant_Garamond, Dancing_Script, Parisienne, Playfair_Display } from 'next/font/google';
import Mural from '@/components/Mural';
import './mural.css';

// Letras do rótulo com os anos, no modo cronológico (uma sorteada a cada período).
const cormorant = Cormorant_Garamond({ subsets: ['latin'], weight: '500', style: 'italic', variable: '--fonte-cormorant', display: 'swap' });
const playfair = Playfair_Display({ subsets: ['latin'], weight: '400', style: 'italic', variable: '--fonte-playfair', display: 'swap' });
const dancing = Dancing_Script({ subsets: ['latin'], weight: '500', variable: '--fonte-dancing', display: 'swap' });
const parisienne = Parisienne({ subsets: ['latin'], weight: '400', variable: '--fonte-parisienne', display: 'swap' });

export default function Pagina() {
  return (
    <div className={[cormorant, playfair, dancing, parisienne].map((f) => f.variable).join(' ')}>
      <Mural />
    </div>
  );
}
