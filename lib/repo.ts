// Onde as fotos ficam guardadas.
//
// - Com SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY: arquivos no Supabase Storage (bucket
//   "fotos", público para leitura) e dados na tabela "fotos" do Postgres.
// - Sem elas: modo local, tudo na pasta .dados/ (bom para testar no computador).
//
// Em ambos os modos o navegador envia os arquivos direto para o armazenamento, com um
// endereço assinado que vale só para aquele arquivo. Assim fotos grandes não passam
// pelo servidor do Next (a Vercel limita o tamanho das requisições).

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Cor, EnvioPreparado, Foto, NovaFoto } from './tipos';

export const BUCKET = 'fotos';

export class FotoRepetida extends Error {}

export interface Repo {
  listar(): Promise<Foto[]>;
  prepararEnvio(quantidade: number): Promise<EnvioPreparado[]>;
  registrar(nova: NovaFoto): Promise<Foto>;
  apagar(ids: string[]): Promise<number>;
  hashesExistentes(hashes: string[]): Promise<string[]>;
}

export function usandoSupabase(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function repo(): Repo {
  return usandoSupabase() ? supabaseRepo() : localRepo();
}

const caminhos = (id: string) => ({ foto: `fotos/${id}.jpg`, miniatura: `miniaturas/${id}.jpg` });

function validarNova(n: NovaFoto): void {
  const uuid = /^[0-9a-f-]{36}$/;
  if (!uuid.test(n.id)) throw new Error('id inválido');
  if (!(n.largura > 0 && n.altura > 0)) throw new Error('dimensões inválidas');
  if (!/^[0-9a-f]{40,64}$/.test(n.hash)) throw new Error('hash inválido');
}

// ---------------------------------------------------------------- Supabase

interface Linha {
  id: string;
  nome: string;
  largura: number;
  altura: number;
  cor: Cor;
  tamanho: number;
  hash: string;
  data_foto: string | null;
  criada_em: string;
}

let clienteSupabase: SupabaseClient | null = null;
function supa(): SupabaseClient {
  clienteSupabase ??= createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return clienteSupabase;
}

function supabaseRepo(): Repo {
  const s = supa();
  const publica = (caminho: string) => s.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl;
  const paraFoto = (l: Linha): Foto => ({
    id: l.id,
    url: publica(caminhos(l.id).foto),
    miniaturaUrl: publica(caminhos(l.id).miniatura),
    nome: l.nome,
    largura: l.largura,
    altura: l.altura,
    cor: l.cor,
    tamanho: l.tamanho,
    hash: l.hash,
    dataFoto: l.data_foto,
    criadaEm: l.criada_em,
  });

  return {
    async listar() {
      const todas: Linha[] = [];
      for (let de = 0; ; de += 1000) {
        const { data, error } = await s
          .from('fotos')
          .select('*')
          .order('criada_em', { ascending: false })
          .range(de, de + 999);
        if (error) throw error;
        todas.push(...(data as Linha[]));
        if (data.length < 1000) break;
      }
      return todas.map(paraFoto);
    },

    async prepararEnvio(quantidade) {
      return Promise.all(
        Array.from({ length: quantidade }, async () => {
          const id = crypto.randomUUID();
          const c = caminhos(id);
          const [foto, mini] = await Promise.all([
            s.storage.from(BUCKET).createSignedUploadUrl(c.foto),
            s.storage.from(BUCKET).createSignedUploadUrl(c.miniatura),
          ]);
          if (foto.error) throw foto.error;
          if (mini.error) throw mini.error;
          return {
            id,
            foto: { caminho: c.foto, url: foto.data.signedUrl },
            miniatura: { caminho: c.miniatura, url: mini.data.signedUrl },
          };
        }),
      );
    },

    async registrar(n) {
      validarNova(n);
      const { data, error } = await s
        .from('fotos')
        .insert({
          id: n.id,
          nome: n.nome.slice(0, 300),
          largura: Math.round(n.largura),
          altura: Math.round(n.altura),
          cor: n.cor,
          tamanho: Math.round(n.tamanho),
          hash: n.hash,
          data_foto: n.dataFoto,
        })
        .select()
        .single();
      if (error) {
        if (error.code === '23505') {
          await s.storage.from(BUCKET).remove(Object.values(caminhos(n.id)));
          throw new FotoRepetida('Esta foto já está no álbum.');
        }
        throw error;
      }
      return paraFoto(data as Linha);
    },

    async apagar(ids) {
      if (!ids.length) return 0;
      const arquivos = ids.flatMap((id) => Object.values(caminhos(id)));
      const { error: erroArquivos } = await s.storage.from(BUCKET).remove(arquivos);
      if (erroArquivos) throw erroArquivos;
      const { data, error } = await s.from('fotos').delete().in('id', ids).select('id');
      if (error) throw error;
      return data.length;
    },

    async hashesExistentes(hashes) {
      if (!hashes.length) return [];
      const { data, error } = await s.from('fotos').select('hash').in('hash', hashes);
      if (error) throw error;
      return data.map((d: { hash: string }) => d.hash);
    },
  };
}

// ---------------------------------------------------------------- Local

// Só usada no modo local; o comentário evita que o build inclua a pasta do projeto inteira.
const PASTA = path.join(/*turbopackIgnore: true*/ process.cwd(), '.dados');
const ARQUIVO_DB = path.join(PASTA, 'fotos.json');

const g = globalThis as unknown as { __albumSegredoLocal?: string };
const segredoLocal = () => (g.__albumSegredoLocal ??= crypto.randomBytes(32).toString('hex'));

/** Token que autoriza enviar um arquivo para um caminho, no modo local. */
export function tokenLocal(caminho: string): string {
  return crypto.createHmac('sha256', segredoLocal()).update(caminho).digest('hex');
}

/** Resolve um caminho de arquivo do modo local, sem deixar sair da pasta .dados. */
export function arquivoLocal(caminho: string): string | null {
  if (!/^(fotos|miniaturas)\/[0-9a-f-]{36}\.jpg$/.test(caminho)) return null;
  return path.join(PASTA, 'arquivos', caminho);
}

type LinhaLocal = Omit<Foto, 'url' | 'miniaturaUrl'>;

async function lerLocal(): Promise<LinhaLocal[]> {
  try {
    return JSON.parse(await fs.readFile(ARQUIVO_DB, 'utf8'));
  } catch {
    return [];
  }
}

async function gravarLocal(linhas: LinhaLocal[]): Promise<void> {
  await fs.mkdir(PASTA, { recursive: true });
  const tmp = `${ARQUIVO_DB}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(linhas, null, 2));
  await fs.rename(tmp, ARQUIVO_DB);
}

// Uma fila simples para que gravações simultâneas não se atropelem.
let filaLocal: Promise<unknown> = Promise.resolve();
function emFila<T>(tarefa: () => Promise<T>): Promise<T> {
  const r = filaLocal.then(tarefa, tarefa);
  filaLocal = r.catch(() => {});
  return r;
}

function localRepo(): Repo {
  const paraFoto = (l: LinhaLocal): Foto => ({
    ...l,
    url: `/api/local/${caminhos(l.id).foto}`,
    miniaturaUrl: `/api/local/${caminhos(l.id).miniatura}`,
  });
  const destino = (caminho: string) => ({ caminho, url: `/api/local/${caminho}?token=${tokenLocal(caminho)}` });

  return {
    async listar() {
      return (await lerLocal()).map(paraFoto);
    },

    async prepararEnvio(quantidade) {
      return Array.from({ length: quantidade }, () => {
        const id = crypto.randomUUID();
        const c = caminhos(id);
        return { id, foto: destino(c.foto), miniatura: destino(c.miniatura) };
      });
    },

    registrar(n) {
      return emFila(async () => {
        validarNova(n);
        const linhas = await lerLocal();
        if (linhas.some((l) => l.hash === n.hash)) {
          for (const c of Object.values(caminhos(n.id))) await fs.rm(arquivoLocal(c)!, { force: true });
          throw new FotoRepetida('Esta foto já está no álbum.');
        }
        const linha: LinhaLocal = {
          id: n.id,
          nome: n.nome.slice(0, 300),
          largura: Math.round(n.largura),
          altura: Math.round(n.altura),
          cor: n.cor,
          tamanho: Math.round(n.tamanho),
          hash: n.hash,
          dataFoto: n.dataFoto,
          criadaEm: new Date().toISOString(),
        };
        linhas.unshift(linha);
        await gravarLocal(linhas);
        return paraFoto(linha);
      });
    },

    apagar(ids) {
      return emFila(async () => {
        const alvo = new Set(ids);
        const linhas = await lerLocal();
        const ficam = linhas.filter((l) => !alvo.has(l.id));
        await gravarLocal(ficam);
        for (const id of ids) {
          for (const c of Object.values(caminhos(id))) {
            const a = arquivoLocal(c);
            if (a) await fs.rm(a, { force: true });
          }
        }
        return linhas.length - ficam.length;
      });
    },

    async hashesExistentes(hashes) {
      const existentes = new Set((await lerLocal()).map((l) => l.hash));
      return hashes.filter((h) => existentes.has(h));
    },
  };
}
