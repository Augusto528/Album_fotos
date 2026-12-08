// Página de envio e organização das fotos (não aparece no mural).
import type { Metadata } from 'next';
import PainelEnvio from '@/components/PainelEnvio';
import './enviar.css';

export const metadata: Metadata = {
  title: 'Gerenciar fotos · Álbum de família',
  robots: { index: false, follow: false },
};

export default function PaginaEnviar() {
  return <PainelEnvio />;
}
