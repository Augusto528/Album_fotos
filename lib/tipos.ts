// Tipos compartilhados entre o servidor e as páginas.

/** Cor média de uma foto, em HSL (h: 0-360, s e l: 0-1). */
export interface Cor {
  h: number;
  s: number;
  l: number;
}

export interface Foto {
  id: string;
  /** Endereço público da foto (versão para exibir no mural). */
  url: string;
  /** Endereço público da miniatura (usada na página de envio). */
  miniaturaUrl: string;
  nome: string;
  largura: number;
  altura: number;
  cor: Cor;
  tamanho: number;
  hash: string;
  dataFoto: string | null;
  criadaEm: string;
}

/** O que o navegador manda depois de enviar os arquivos de uma foto. */
export interface NovaFoto {
  id: string;
  nome: string;
  largura: number;
  altura: number;
  cor: Cor;
  tamanho: number;
  hash: string;
  dataFoto: string | null;
}

/** Endereço para onde o navegador envia um arquivo (PUT com FormData). */
export interface DestinoEnvio {
  caminho: string;
  url: string;
}

export interface EnvioPreparado {
  id: string;
  foto: DestinoEnvio;
  miniatura: DestinoEnvio;
}

/** Uma música enviada para tocar no mural. */
export interface Musica {
  id: string;
  nome: string;
  url: string;
  tamanho: number;
  criadaEm: string;
}

export interface MusicaPreparada {
  id: string;
  destino: DestinoEnvio;
}
