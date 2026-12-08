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
import type { Cor, EnvioPreparado, Foto, Musica, MusicaPreparada, NovaFoto, Periodo } from './tipos';
import { posicaoCronologica } from './periodos';

export const BUCKET = 'fotos';
export const BUCKET_MUSICAS = 'musicas';

/** Formatos de música aceitos: extensão → tipo. */
export const FORMATOS_MUSICA: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
};

export class FotoRepetida extends Error {}

export interface Repo {
  listar(): Promise<Foto[]>;
  prepararEnvio(quantidade: number): Promise<EnvioPreparado[]>;
  registrar(nova: NovaFoto): Promise<Foto>;
  apagar(ids: string[]): Promise<number>;
  hashesExistentes(hashes: string[]): Promise<string[]>;
  listarMusicas(): Promise<Musica[]>;
  prepararMusica(extensao: string): Promise<MusicaPreparada>;
  registrarMusica(id: string, extensao: string, nome: string, tamanho: number): Promise<Musica>;
  apagarMusicas(ids: string[]): Promise<number>;
  listarPeriodos(): Promise<Periodo[]>;
  criarPeriodo(anoInicio: number, anoFim: number): Promise<Periodo>;
  editarPeriodo(id: string, anoInicio: number, anoFim: number): Promise<Periodo>;
  reordenarPeriodos(ids: string[]): Promise<void>;
  apagarPeriodo(id: string): Promise<void>;
  /** Coloca as fotos num período (ou tira de qualquer período, com null). */
  definirPeriodo(fotoIds: string[], periodoId: string | null): Promise<number>;
}

export class PeriodoInexistente extends Error {}

const UUID = /^[0-9a-f-]{36}$/;

const caminhoMusica = (id: string, ext: string) => `musicas/${id}.${ext}`;

function validarMusica(id: string, ext: string): void {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('id inválido');
  if (!FORMATOS_MUSICA[ext]) throw new Error('formato de música inválido');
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
  if (n.periodoId != null && !UUID.test(n.periodoId)) throw new Error('período inválido');
}

/** Lista na ordem escolhida, com o período novo encaixado pela data. */
function comNovo(lista: Periodo[], novo: Periodo): Periodo[] {
  const ordenada = lista.slice().sort((a, b) => a.ordem - b.ordem);
  ordenada.splice(posicaoCronologica(ordenada, novo), 0, novo);
  return ordenada.map((p, i) => ({ ...p, ordem: i }));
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
  periodo_id?: string | null;
}

interface LinhaPeriodo {
  id: string;
  ano_inicio: number;
  ano_fim: number;
  ordem: number;
}

const paraPeriodo = (l: LinhaPeriodo): Periodo => ({ id: l.id, anoInicio: l.ano_inicio, anoFim: l.ano_fim, ordem: l.ordem });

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
    periodoId: l.periodo_id ?? null,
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
          // Só manda a coluna quando há período: assim o envio segue funcionando mesmo
          // antes de a tabela de períodos existir no banco.
          ...(n.periodoId ? { periodo_id: n.periodoId } : {}),
        })
        .select()
        .single();
      if (error) {
        if (error.code === '23503') throw new PeriodoInexistente('Esse período não existe mais.');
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

    async listarMusicas() {
      const { data, error } = await s.from('musicas').select('*').order('criada_em', { ascending: true });
      if (error) throw error;
      return (data as LinhaMusica[]).map((l) => ({
        id: l.id,
        nome: l.nome,
        url: s.storage.from(BUCKET_MUSICAS).getPublicUrl(caminhoMusica(l.id, l.extensao)).data.publicUrl,
        tamanho: l.tamanho,
        criadaEm: l.criada_em,
      }));
    },

    async prepararMusica(ext) {
      const id = crypto.randomUUID();
      validarMusica(id, ext);
      const caminho = caminhoMusica(id, ext);
      const { data, error } = await s.storage.from(BUCKET_MUSICAS).createSignedUploadUrl(caminho);
      if (error) throw error;
      return { id, destino: { caminho, url: data.signedUrl } };
    },

    async registrarMusica(id, ext, nome, tamanho) {
      validarMusica(id, ext);
      const { data, error } = await s
        .from('musicas')
        .insert({ id, extensao: ext, nome: nome.slice(0, 200), tamanho: Math.round(tamanho) })
        .select()
        .single();
      if (error) throw error;
      const l = data as LinhaMusica;
      return {
        id: l.id,
        nome: l.nome,
        url: s.storage.from(BUCKET_MUSICAS).getPublicUrl(caminhoMusica(l.id, l.extensao)).data.publicUrl,
        tamanho: l.tamanho,
        criadaEm: l.criada_em,
      };
    },

    async apagarMusicas(ids) {
      if (!ids.length) return 0;
      const { data: linhas, error: e1 } = await s.from('musicas').select('id, extensao').in('id', ids);
      if (e1) throw e1;
      const arquivos = (linhas as { id: string; extensao: string }[]).map((l) => caminhoMusica(l.id, l.extensao));
      if (arquivos.length) {
        const { error: e2 } = await s.storage.from(BUCKET_MUSICAS).remove(arquivos);
        if (e2) throw e2;
      }
      const { data, error } = await s.from('musicas').delete().in('id', ids).select('id');
      if (error) throw error;
      return data.length;
    },

    async listarPeriodos() {
      const { data, error } = await s.from('periodos').select('*').order('ordem').order('ano_inicio');
      if (error) throw error;
      return (data as LinhaPeriodo[]).map(paraPeriodo);
    },

    async criarPeriodo(anoInicio, anoFim) {
      const id = crypto.randomUUID();
      const lista = comNovo(await this.listarPeriodos(), { id, anoInicio, anoFim, ordem: 0 });
      const novo = lista.find((p) => p.id === id)!;
      const { error } = await s.from('periodos').insert({ id, ano_inicio: anoInicio, ano_fim: anoFim, ordem: novo.ordem });
      if (error) throw error;
      await this.reordenarPeriodos(lista.map((p) => p.id));
      return novo;
    },

    async editarPeriodo(id, anoInicio, anoFim) {
      const { data, error } = await s
        .from('periodos')
        .update({ ano_inicio: anoInicio, ano_fim: anoFim })
        .eq('id', id)
        .select()
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new PeriodoInexistente('Esse período não existe mais.');
      return paraPeriodo(data as LinhaPeriodo);
    },

    async reordenarPeriodos(ids) {
      const resultados = await Promise.all(ids.map((id, ordem) => s.from('periodos').update({ ordem }).eq('id', id)));
      const falha = resultados.find((r) => r.error);
      if (falha) throw falha.error;
    },

    async apagarPeriodo(id) {
      // As fotos do período ficam "sem período" (on delete set null no banco).
      const { error } = await s.from('periodos').delete().eq('id', id);
      if (error) throw error;
    },

    async definirPeriodo(fotoIds, periodoId) {
      if (!fotoIds.length) return 0;
      let total = 0;
      for (let i = 0; i < fotoIds.length; i += 200) {
        const { data, error } = await s
          .from('fotos')
          .update({ periodo_id: periodoId })
          .in('id', fotoIds.slice(i, i + 200))
          .select('id');
        if (error) {
          if (error.code === '23503') throw new PeriodoInexistente('Esse período não existe mais.');
          throw error;
        }
        total += data.length;
      }
      return total;
    },
  };
}

interface LinhaMusica {
  id: string;
  extensao: string;
  nome: string;
  tamanho: number;
  criada_em: string;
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
  const foto = /^(fotos|miniaturas)\/[0-9a-f-]{36}\.jpg$/.test(caminho);
  const musica = /^musicas\/[0-9a-f-]{36}\.(mp3|m4a|ogg)$/.test(caminho);
  if (!foto && !musica) return null;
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

async function gravarJson(arquivo: string, dados: unknown): Promise<void> {
  await fs.mkdir(PASTA, { recursive: true });
  const tmp = `${arquivo}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(dados, null, 2));
  await fs.rename(tmp, arquivo);
}

const gravarLocal = (linhas: LinhaLocal[]) => gravarJson(ARQUIVO_DB, linhas);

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
    periodoId: l.periodoId ?? null,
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
          periodoId: n.periodoId ?? null,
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

    async listarMusicas() {
      return (await lerMusicasLocal()).map(paraMusicaLocal);
    },

    async prepararMusica(ext) {
      const id = crypto.randomUUID();
      validarMusica(id, ext);
      return { id, destino: destino(caminhoMusica(id, ext)) };
    },

    registrarMusica(id, ext, nome, tamanho) {
      return emFila(async () => {
        validarMusica(id, ext);
        const linhas = await lerMusicasLocal();
        const linha: LinhaMusica = { id, extensao: ext, nome: nome.slice(0, 200), tamanho, criada_em: new Date().toISOString() };
        linhas.push(linha);
        await gravarJson(ARQUIVO_MUSICAS, linhas);
        return paraMusicaLocal(linha);
      });
    },

    apagarMusicas(ids) {
      return emFila(async () => {
        const alvo = new Set(ids);
        const linhas = await lerMusicasLocal();
        const ficam = linhas.filter((l) => !alvo.has(l.id));
        await gravarJson(ARQUIVO_MUSICAS, ficam);
        for (const l of linhas.filter((l) => alvo.has(l.id))) {
          const a = arquivoLocal(caminhoMusica(l.id, l.extensao));
          if (a) await fs.rm(a, { force: true });
        }
        return linhas.length - ficam.length;
      });
    },

    async listarPeriodos() {
      return (await lerPeriodosLocal()).sort((a, b) => a.ordem - b.ordem);
    },

    criarPeriodo(anoInicio, anoFim) {
      return emFila(async () => {
        const id = crypto.randomUUID();
        const lista = comNovo(await lerPeriodosLocal(), { id, anoInicio, anoFim, ordem: 0 });
        await gravarJson(ARQUIVO_PERIODOS, lista);
        return lista.find((p) => p.id === id)!;
      });
    },

    editarPeriodo(id, anoInicio, anoFim) {
      return emFila(async () => {
        const lista = await lerPeriodosLocal();
        const p = lista.find((x) => x.id === id);
        if (!p) throw new PeriodoInexistente('Esse período não existe mais.');
        Object.assign(p, { anoInicio, anoFim });
        await gravarJson(ARQUIVO_PERIODOS, lista);
        return p;
      });
    },

    reordenarPeriodos(ids) {
      return emFila(async () => {
        const lista = await lerPeriodosLocal();
        for (const p of lista) {
          const i = ids.indexOf(p.id);
          if (i >= 0) p.ordem = i;
        }
        await gravarJson(ARQUIVO_PERIODOS, lista);
      });
    },

    apagarPeriodo(id) {
      return emFila(async () => {
        await gravarJson(ARQUIVO_PERIODOS, (await lerPeriodosLocal()).filter((p) => p.id !== id));
        const fotos = await lerLocal();
        for (const f of fotos) if (f.periodoId === id) f.periodoId = null;
        await gravarLocal(fotos);
      });
    },

    definirPeriodo(fotoIds, periodoId) {
      return emFila(async () => {
        if (periodoId && !(await lerPeriodosLocal()).some((p) => p.id === periodoId)) {
          throw new PeriodoInexistente('Esse período não existe mais.');
        }
        const alvo = new Set(fotoIds);
        const fotos = await lerLocal();
        let total = 0;
        for (const f of fotos) {
          if (alvo.has(f.id)) {
            f.periodoId = periodoId;
            total++;
          }
        }
        await gravarLocal(fotos);
        return total;
      });
    },
  };
}

const ARQUIVO_MUSICAS = path.join(PASTA, 'musicas.json');

async function lerMusicasLocal(): Promise<LinhaMusica[]> {
  try {
    return JSON.parse(await fs.readFile(ARQUIVO_MUSICAS, 'utf8'));
  } catch {
    return [];
  }
}

const paraMusicaLocal = (l: LinhaMusica): Musica => ({
  id: l.id,
  nome: l.nome,
  url: `/api/local/${caminhoMusica(l.id, l.extensao)}`,
  tamanho: l.tamanho,
  criadaEm: l.criada_em,
});

const ARQUIVO_PERIODOS = path.join(PASTA, 'periodos.json');

async function lerPeriodosLocal(): Promise<Periodo[]> {
  try {
    return JSON.parse(await fs.readFile(ARQUIVO_PERIODOS, 'utf8'));
  } catch {
    return [];
  }
}
