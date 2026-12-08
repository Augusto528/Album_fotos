'use client';

// Página de envio e organização das fotos (protegida por senha).
//
// - Envio em massa: arraste várias fotos ou uma pasta inteira, escolha arquivos ou pasta,
//   ou cole (Ctrl+V). As fotos vão 3 por vez, direto para o armazenamento, e as que já
//   estão no álbum são puladas automaticamente.
// - Exclusão em massa: clique para selecionar (Shift+clique seleciona um intervalo),
//   "Selecionar todas", e apague todas as selecionadas de uma vez.
// - Períodos (intervalos de anos) para o modo cronológico do mural: crie, edite, mude a
//   ordem e apague; escolha o período antes de enviar, ou coloque várias fotos num período
//   de uma vez pela seleção.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { enviarArquivo, impressaoDigital, prepararFoto } from '@/lib/imagem';
import { posicaoCronologica, problemaNosAnos, rotuloPeriodo } from '@/lib/periodos';
import type { EnvioPreparado, Foto, Musica, MusicaPreparada, Periodo } from '@/lib/tipos';

type EstadoAcesso = 'carregando' | 'entrar' | 'ok' | 'sem-config';
type EstadoItem = 'esperando' | 'verificando' | 'enviando' | 'ok' | 'repetida' | 'erro';
/** Filtro do acervo: todas, só as sem período, ou o id de um período. */
type Filtro = 'todas' | 'sem' | string;

interface ItemFila {
  chave: string;
  nome: string;
  estado: EstadoItem;
  progresso: number;
  erro?: string;
}

const ENVIOS_SIMULTANEOS = 3;
const LOTE = 9;
const EXTENSOES = /\.(jpe?g|png|webp|gif|avif|heic|heif|bmp|tiff?)$/i;

class NaoAutorizado extends Error {}

async function api<T>(url: string, opcoes?: RequestInit): Promise<T> {
  const r = await fetch(url, {
    ...opcoes,
    headers: { 'Content-Type': 'application/json', ...(opcoes?.headers ?? {}) },
  });
  const corpo = await r.json().catch(() => ({}));
  if (r.status === 401) throw new NaoAutorizado(corpo.erro ?? 'Entre com a senha.');
  if (!r.ok) throw Object.assign(new Error(corpo.erro ?? `Erro ${r.status}`), { status: r.status });
  return corpo as T;
}

// Lê arquivos de pastas arrastadas (inclusive subpastas).
async function lerItensArrastados(itens: DataTransferItemList): Promise<File[]> {
  const entradas = [...itens]
    .map((i) => (i.kind === 'file' ? i.webkitGetAsEntry?.() : null))
    .filter((e): e is FileSystemEntry => Boolean(e));
  if (!entradas.length) return [];
  const arquivos: File[] = [];
  const visitar = async (e: FileSystemEntry): Promise<void> => {
    if (e.isFile) {
      arquivos.push(await new Promise<File>((ok, falha) => (e as FileSystemFileEntry).file(ok, falha)));
    } else if (e.isDirectory) {
      const leitor = (e as FileSystemDirectoryEntry).createReader();
      for (;;) {
        const lote = await new Promise<FileSystemEntry[]>((ok, falha) => leitor.readEntries(ok, falha));
        if (!lote.length) break;
        for (const filho of lote) await visitar(filho);
      }
    }
  };
  for (const e of entradas) await visitar(e);
  return arquivos;
}

const formatoTamanho = (bytes: number) =>
  bytes >= 1024 ** 3
    ? `${(bytes / 1024 ** 3).toFixed(2)} GB`
    : bytes >= 1024 ** 2
      ? `${(bytes / 1024 ** 2).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const formatoData = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });

export default function PainelEnvio() {
  const [acesso, setAcesso] = useState<EstadoAcesso>('carregando');
  const [precisaSenha, setPrecisaSenha] = useState(true);
  const [senha, setSenha] = useState('');
  const [erroSenha, setErroSenha] = useState('');
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [carregandoFotos, setCarregandoFotos] = useState(true);
  const [fila, setFila] = useState<ItemFila[]>([]);
  const [selecao, setSelecao] = useState<Set<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const [apagando, setApagando] = useState(false);
  const [visor, setVisor] = useState<number | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [aviso, setAviso] = useState('');
  const [musicas, setMusicas] = useState<Musica[]>([]);
  const [enviandoMusica, setEnviandoMusica] = useState<{ nome: string; progresso: number } | null>(null);
  const [apagarMusica, setApagarMusica] = useState<string | null>(null);
  const entradaMusicas = useRef<HTMLInputElement>(null);
  const [periodos, setPeriodos] = useState<Periodo[]>([]);
  const [periodosIndisponiveis, setPeriodosIndisponiveis] = useState(false);
  const [periodoEnvio, setPeriodoEnvio] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [novoInicio, setNovoInicio] = useState('');
  const [novoFim, setNovoFim] = useState('');
  const [editando, setEditando] = useState<{ id: string; inicio: string; fim: string } | null>(null);
  const [apagarPeriodoId, setApagarPeriodoId] = useState<string | null>(null);
  const [movendo, setMovendo] = useState(false);
  const periodoDoItemRef = useRef(new Map<string, string>());
  const fotosRef = useRef<Foto[]>([]);
  fotosRef.current = fotos;
  const periodoEnvioRef = useRef('');
  periodoEnvioRef.current = periodoEnvio;

  const arquivosRef = useRef(new Map<string, File>());
  const pendentesRef = useRef<string[]>([]);
  const rodandoRef = useRef(false);
  const hashesRef = useRef(new Set<string>());
  const ultimoCliqueRef = useRef<number | null>(null);
  const entradaArquivos = useRef<HTMLInputElement>(null);
  const entradaPasta = useRef<HTMLInputElement>(null);

  const avisar = useCallback((msg: string) => {
    setAviso(msg);
    setTimeout(() => setAviso((a) => (a === msg ? '' : a)), 4000);
  }, []);

  const atualizarItem = useCallback((chave: string, mudanca: Partial<ItemFila>) => {
    setFila((f) => f.map((i) => (i.chave === chave ? { ...i, ...mudanca } : i)));
  }, []);

  // ---------- Acesso ----------
  const carregarFotos = useCallback(async () => {
    try {
      const lista = await api<Foto[]>('/api/fotos');
      setFotos(lista);
      hashesRef.current = new Set(lista.map((f) => f.hash));
    } catch (e) {
      if (e instanceof NaoAutorizado) setAcesso('entrar');
      else avisar((e as Error).message);
    } finally {
      setCarregandoFotos(false);
    }
  }, [avisar]);

  // ---------- Músicas ----------
  const carregarMusicas = useCallback(async () => {
    try {
      setMusicas(await api<Musica[]>('/api/musicas'));
    } catch {
      setMusicas([]);
    }
  }, []);

  async function enviarMusicas(lista: File[]) {
    for (const arquivo of lista) {
      const extensao = arquivo.name.split('.').pop()?.toLowerCase() ?? '';
      if (!['mp3', 'm4a', 'ogg'].includes(extensao)) {
        avisar(`${arquivo.name}: use arquivos MP3, M4A ou OGG.`);
        continue;
      }
      if (arquivo.size > 50 * 1024 * 1024) {
        avisar(`${arquivo.name}: maior que 50 MB.`);
        continue;
      }
      try {
        setEnviandoMusica({ nome: arquivo.name, progresso: 0 });
        const { id, destino } = await api<MusicaPreparada>('/api/musicas/preparar', {
          method: 'POST',
          body: JSON.stringify({ extensao }),
        });
        await enviarArquivo(destino.url, arquivo, (f) => setEnviandoMusica({ nome: arquivo.name, progresso: f }), arquivo.name);
        const musica = await api<Musica>('/api/musicas', {
          method: 'POST',
          body: JSON.stringify({ id, extensao, nome: arquivo.name, tamanho: arquivo.size }),
        });
        setMusicas((m) => [...m, musica]);
      } catch (e) {
        if (e instanceof NaoAutorizado) setAcesso('entrar');
        avisar(`${arquivo.name}: ${(e as Error).message}`);
      }
    }
    setEnviandoMusica(null);
  }

  async function removerMusica(id: string) {
    try {
      await api('/api/musicas', { method: 'DELETE', body: JSON.stringify({ ids: [id] }) });
      setMusicas((m) => m.filter((x) => x.id !== id));
    } catch (e) {
      if (e instanceof NaoAutorizado) setAcesso('entrar');
      else avisar((e as Error).message);
    } finally {
      setApagarMusica(null);
    }
  }

  useEffect(() => {
    if (acesso === 'ok') carregarMusicas();
  }, [acesso, carregarMusicas]);

  // ---------- Períodos ----------
  const carregarPeriodos = useCallback(async () => {
    try {
      setPeriodos(await api<Periodo[]>('/api/periodos'));
      setPeriodosIndisponiveis(false);
    } catch {
      // Normalmente: a tabela de períodos ainda não foi criada no Supabase.
      setPeriodosIndisponiveis(true);
    }
  }, []);

  useEffect(() => {
    if (acesso === 'ok') carregarPeriodos();
  }, [acesso, carregarPeriodos]);

  const tratarErro = useCallback((e: unknown) => {
    if (e instanceof NaoAutorizado) setAcesso('entrar');
    else avisar((e as Error).message);
  }, [avisar]);

  async function criarPeriodo(e: React.FormEvent) {
    e.preventDefault();
    const anoInicio = Number(novoInicio);
    const anoFim = novoFim.trim() ? Number(novoFim) : anoInicio;
    const problema = problemaNosAnos(anoInicio, anoFim);
    if (problema) return avisar(problema);
    try {
      const p = await api<Periodo>('/api/periodos', { method: 'POST', body: JSON.stringify({ anoInicio, anoFim }) });
      setPeriodos((lista) => {
        const nova = lista.slice();
        nova.splice(posicaoCronologica(nova, p), 0, p);
        return nova;
      });
      setNovoInicio('');
      setNovoFim('');
      // Já deixa o período novo escolhido para os próximos envios.
      setPeriodoEnvio(p.id);
      avisar(`Período ${rotuloPeriodo(p)} criado.`);
    } catch (err) {
      tratarErro(err);
    }
  }

  async function salvarEdicao() {
    if (!editando) return;
    const anoInicio = Number(editando.inicio);
    const anoFim = editando.fim.trim() ? Number(editando.fim) : anoInicio;
    const problema = problemaNosAnos(anoInicio, anoFim);
    if (problema) return avisar(problema);
    try {
      const p = await api<Periodo>('/api/periodos', { method: 'PATCH', body: JSON.stringify({ id: editando.id, anoInicio, anoFim }) });
      setPeriodos((lista) => lista.map((x) => (x.id === p.id ? { ...x, anoInicio: p.anoInicio, anoFim: p.anoFim } : x)));
      setEditando(null);
    } catch (err) {
      tratarErro(err);
    }
  }

  async function moverPeriodo(i: number, direcao: -1 | 1) {
    const j = i + direcao;
    if (j < 0 || j >= periodos.length) return;
    const nova = periodos.slice();
    [nova[i], nova[j]] = [nova[j], nova[i]];
    setPeriodos(nova);
    try {
      await api('/api/periodos/ordem', { method: 'PUT', body: JSON.stringify({ ids: nova.map((p) => p.id) }) });
    } catch (err) {
      setPeriodos(periodos);
      tratarErro(err);
    }
  }

  function ordenarPorAno() {
    const nova = periodos.slice().sort((a, b) => a.anoInicio - b.anoInicio || a.anoFim - b.anoFim);
    setPeriodos(nova);
    api('/api/periodos/ordem', { method: 'PUT', body: JSON.stringify({ ids: nova.map((p) => p.id) }) }).catch((err) => {
      setPeriodos(periodos);
      tratarErro(err);
    });
  }

  async function apagarPeriodo(id: string) {
    try {
      await api('/api/periodos', { method: 'DELETE', body: JSON.stringify({ id }) });
      setPeriodos((lista) => lista.filter((p) => p.id !== id));
      setFotos((f) => f.map((foto) => (foto.periodoId === id ? { ...foto, periodoId: null } : foto)));
      if (periodoEnvio === id) setPeriodoEnvio('');
      if (filtro === id) setFiltro('todas');
    } catch (err) {
      tratarErro(err);
    } finally {
      setApagarPeriodoId(null);
    }
  }

  /** Coloca fotos num período (ou tira, com null). */
  const definirPeriodo = useCallback(async (ids: string[], periodoId: string | null) => {
    if (!ids.length) return 0;
    let alteradas = 0;
    for (let i = 0; i < ids.length; i += 1000) {
      const r = await api<{ alteradas: number }>('/api/fotos', {
        method: 'PATCH',
        body: JSON.stringify({ ids: ids.slice(i, i + 1000), periodoId }),
      });
      alteradas += r.alteradas;
    }
    const alvo = new Set(ids);
    setFotos((f) => f.map((foto) => (alvo.has(foto.id) ? { ...foto, periodoId } : foto)));
    return alteradas;
  }, []);

  async function moverSelecionadas(valor: string) {
    const periodoId = valor === 'sem' ? null : valor;
    const ids = [...selecao];
    setMovendo(true);
    try {
      const n = await definirPeriodo(ids, periodoId);
      const destino = periodoId ? rotuloPeriodo(periodos.find((p) => p.id === periodoId)!) : 'sem período';
      avisar(`${n} foto${n === 1 ? '' : 's'} em ${destino}.`);
      setSelecao(new Set());
    } catch (err) {
      tratarErro(err);
    } finally {
      setMovendo(false);
    }
  }

  const contagemPorPeriodo = useMemo(() => {
    const c = new Map<string, number>();
    for (const f of fotos) {
      const k = f.periodoId ?? 'sem';
      c.set(k, (c.get(k) ?? 0) + 1);
    }
    return c;
  }, [fotos]);

  const nomePeriodo = useMemo(() => new Map(periodos.map((p) => [p.id, rotuloPeriodo(p)])), [periodos]);

  // Fotos que aparecem na grade, conforme o filtro escolhido.
  const visiveis = useMemo(
    () =>
      filtro === 'todas'
        ? fotos
        : filtro === 'sem'
          ? fotos.filter((f) => !f.periodoId || !nomePeriodo.has(f.periodoId))
          : fotos.filter((f) => f.periodoId === filtro),
    [fotos, filtro, nomePeriodo],
  );

  useEffect(() => {
    api<{ precisaSenha: boolean; configurado: boolean; autorizado: boolean }>('/api/entrar')
      .then((r) => {
        setPrecisaSenha(r.precisaSenha);
        if (!r.configurado) setAcesso('sem-config');
        else if (r.autorizado) {
          setAcesso('ok');
          carregarFotos();
        } else setAcesso('entrar');
      })
      .catch(() => setAcesso('entrar'));
  }, [carregarFotos]);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setErroSenha('');
    try {
      await api('/api/entrar', { method: 'POST', body: JSON.stringify({ senha }) });
      setSenha('');
      setAcesso('ok');
      carregarFotos();
      if (pendentesRef.current.length) processarFila();
    } catch (err) {
      setErroSenha((err as Error).message);
    }
  }

  async function sair() {
    await api('/api/entrar', { method: 'DELETE' }).catch(() => {});
    setFotos([]);
    setSelecao(new Set());
    setAcesso('entrar');
  }

  // ---------- Fila de envio ----------
  const adicionarArquivos = useCallback((lista: File[]) => {
    const imagens = lista.filter((f) => f.type.startsWith('image/') || EXTENSOES.test(f.name));
    const ignorados = lista.length - imagens.length;
    if (!imagens.length) {
      avisar(ignorados ? 'Nenhuma imagem encontrada nos arquivos escolhidos.' : 'Nenhum arquivo escolhido.');
      return;
    }
    const novos = imagens.map((arquivo) => {
      const chave = crypto.randomUUID();
      arquivosRef.current.set(chave, arquivo);
      if (periodoEnvioRef.current) periodoDoItemRef.current.set(chave, periodoEnvioRef.current);
      return { chave, nome: arquivo.webkitRelativePath || arquivo.name, estado: 'esperando' as const, progresso: 0 };
    });
    setFila((f) => [...f, ...novos]);
    pendentesRef.current.push(...novos.map((n) => n.chave));
    if (ignorados) avisar(`${ignorados} arquivo(s) que não são imagens foram ignorados.`);
    processarFila();
    // processarFila é estável o bastante: usa só refs e setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avisar]);

  async function processarFila() {
    if (rodandoRef.current) return;
    rodandoRef.current = true;
    try {
      while (pendentesRef.current.length) {
        const lote = pendentesRef.current.splice(0, LOTE);
        try {
          await processarLote(lote);
        } catch (e) {
          if (e instanceof NaoAutorizado) {
            // Volta o lote para a fila; continua depois que a pessoa entrar de novo.
            pendentesRef.current.unshift(...lote);
            setFila((f) => f.map((i) => (lote.includes(i.chave) ? { ...i, estado: 'esperando', progresso: 0 } : i)));
            setAcesso('entrar');
            return;
          }
          for (const chave of lote) atualizarItem(chave, { estado: 'erro', erro: (e as Error).message });
        }
      }
    } finally {
      rodandoRef.current = false;
    }
  }

  async function processarLote(chaves: string[]) {
    // 1. Impressão digital de cada arquivo, para pular fotos repetidas.
    const hashes = new Map<string, string>();
    for (const chave of chaves) {
      atualizarItem(chave, { estado: 'verificando', erro: undefined });
      hashes.set(chave, await impressaoDigital(arquivosRef.current.get(chave)!));
    }
    const { existentes } = await api<{ existentes: string[] }>('/api/fotos/existentes', {
      method: 'POST',
      body: JSON.stringify({ hashes: [...new Set(hashes.values())] }),
    });
    const jaTem = new Set([...existentes, ...hashesRef.current]);
    const vaoSubir: string[] = [];
    // Foto repetida enviada com um período escolhido: a que já está no álbum vai para esse período.
    const porHash = new Map(fotosRef.current.map((f) => [f.hash, f]));
    const mudarPeriodo = new Map<string, string[]>();
    for (const chave of chaves) {
      const h = hashes.get(chave)!;
      if (jaTem.has(h)) {
        atualizarItem(chave, { estado: 'repetida', progresso: 1 });
        arquivosRef.current.delete(chave);
        const periodoId = periodoDoItemRef.current.get(chave);
        const existente = porHash.get(h);
        if (periodoId && existente && existente.periodoId !== periodoId) {
          mudarPeriodo.set(periodoId, [...(mudarPeriodo.get(periodoId) ?? []), existente.id]);
        }
        periodoDoItemRef.current.delete(chave);
      } else {
        jaTem.add(h); // a mesma foto duas vezes na mesma leva também conta como repetida
        vaoSubir.push(chave);
      }
    }
    for (const [periodoId, ids] of mudarPeriodo) await definirPeriodo(ids, periodoId);
    if (!vaoSubir.length) return;

    // 2. Endereços assinados para enviar direto ao armazenamento.
    const destinos = await api<EnvioPreparado[]>('/api/fotos/preparar', {
      method: 'POST',
      body: JSON.stringify({ quantidade: vaoSubir.length }),
    });

    // 3. Prepara e envia, algumas por vez.
    let proxima = 0;
    const trabalhador = async () => {
      while (proxima < vaoSubir.length) {
        const i = proxima++;
        await enviarUma(vaoSubir[i], destinos[i], hashes.get(vaoSubir[i])!);
      }
    };
    await Promise.all(Array.from({ length: Math.min(ENVIOS_SIMULTANEOS, vaoSubir.length) }, trabalhador));
  }

  async function enviarUma(chave: string, destino: EnvioPreparado, hash: string) {
    const arquivo = arquivosRef.current.get(chave)!;
    try {
      atualizarItem(chave, { estado: 'enviando', progresso: 0.03 });
      const p = await prepararFoto(arquivo);
      await enviarArquivo(destino.miniatura.url, p.miniatura);
      atualizarItem(chave, { progresso: 0.1 });
      await enviarArquivo(destino.foto.url, p.foto, (f) => atualizarItem(chave, { progresso: 0.1 + f * 0.85 }));
      const foto = await api<Foto>('/api/fotos', {
        method: 'POST',
        body: JSON.stringify({
          id: destino.id,
          nome: arquivo.name,
          largura: p.largura,
          altura: p.altura,
          cor: p.cor,
          tamanho: p.foto.size,
          hash,
          dataFoto: arquivo.lastModified ? new Date(arquivo.lastModified).toISOString() : null,
          periodoId: periodoDoItemRef.current.get(chave) ?? null,
        }),
      });
      hashesRef.current.add(hash);
      setFotos((f) => [foto, ...f]);
      atualizarItem(chave, { estado: 'ok', progresso: 1 });
      arquivosRef.current.delete(chave);
      periodoDoItemRef.current.delete(chave);
    } catch (e) {
      if (e instanceof NaoAutorizado) throw e;
      const status = (e as { status?: number }).status;
      if (status === 409) {
        atualizarItem(chave, { estado: 'repetida', progresso: 1 });
        arquivosRef.current.delete(chave);
      } else {
        atualizarItem(chave, { estado: 'erro', erro: (e as Error).message });
      }
    }
  }

  function tentarDeNovo() {
    const comErro = fila.filter((i) => i.estado === 'erro' && arquivosRef.current.has(i.chave)).map((i) => i.chave);
    if (!comErro.length) return;
    setFila((f) => f.map((i) => (comErro.includes(i.chave) ? { ...i, estado: 'esperando', progresso: 0, erro: undefined } : i)));
    pendentesRef.current.push(...comErro);
    processarFila();
  }

  function limparConcluidos() {
    setFila((f) => f.filter((i) => !['ok', 'repetida'].includes(i.estado)));
  }

  // Arrastar e colar em qualquer lugar da página.
  useEffect(() => {
    if (acesso !== 'ok') return;
    const aoColar = (e: ClipboardEvent) => {
      const arquivos = [...(e.clipboardData?.files ?? [])];
      if (arquivos.length) adicionarArquivos(arquivos);
    };
    let contador = 0;
    const entrou = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      contador++;
      setArrastando(true);
    };
    const saiu = () => {
      contador = Math.max(0, contador - 1);
      if (!contador) setArrastando(false);
    };
    const sobre = (e: DragEvent) => e.preventDefault();
    const soltou = async (e: DragEvent) => {
      e.preventDefault();
      contador = 0;
      setArrastando(false);
      if (!e.dataTransfer) return;
      const daPasta = await lerItensArrastados(e.dataTransfer.items).catch(() => []);
      adicionarArquivos(daPasta.length ? daPasta : [...e.dataTransfer.files]);
    };
    window.addEventListener('paste', aoColar);
    window.addEventListener('dragenter', entrou);
    window.addEventListener('dragleave', saiu);
    window.addEventListener('dragover', sobre);
    window.addEventListener('drop', soltou);
    return () => {
      window.removeEventListener('paste', aoColar);
      window.removeEventListener('dragenter', entrou);
      window.removeEventListener('dragleave', saiu);
      window.removeEventListener('dragover', sobre);
      window.removeEventListener('drop', soltou);
    };
  }, [acesso, adicionarArquivos]);

  // ---------- Seleção e exclusão ----------
  function clicarFoto(i: number, e: React.MouseEvent) {
    const id = visiveis[i].id;
    const anterior = ultimoCliqueRef.current;
    const intervalo = e.shiftKey && anterior !== null;
    setSelecao((atual) => {
      const nova = new Set(atual);
      if (intervalo) {
        const [a, b] = [anterior, i].sort((x, y) => x - y);
        const marcar = !atual.has(id);
        for (let j = a; j <= b; j++) {
          if (marcar) nova.add(visiveis[j].id);
          else nova.delete(visiveis[j].id);
        }
      } else if (nova.has(id)) nova.delete(id);
      else nova.add(id);
      return nova;
    });
    ultimoCliqueRef.current = i;
  }

  async function apagarSelecionadas() {
    const ids = [...selecao];
    setApagando(true);
    try {
      let apagadas = 0;
      for (let i = 0; i < ids.length; i += 200) {
        const r = await api<{ apagadas: number }>('/api/fotos', {
          method: 'DELETE',
          body: JSON.stringify({ ids: ids.slice(i, i + 200) }),
        });
        apagadas += r.apagadas;
      }
      const removidas = new Set(ids);
      setFotos((f) => {
        for (const foto of f) if (removidas.has(foto.id)) hashesRef.current.delete(foto.hash);
        return f.filter((foto) => !removidas.has(foto.id));
      });
      setSelecao(new Set());
      avisar(`${apagadas} foto${apagadas === 1 ? '' : 's'} apagada${apagadas === 1 ? '' : 's'}.`);
    } catch (e) {
      if (e instanceof NaoAutorizado) setAcesso('entrar');
      else avisar((e as Error).message);
    } finally {
      setApagando(false);
      setConfirmando(false);
    }
  }

  // Teclado: Esc fecha o visor/limpa a seleção, setas navegam no visor, Ctrl+A seleciona todas.
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (['INPUT', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (visor !== null) {
        if (e.key === 'Escape') setVisor(null);
        if (e.key === 'ArrowRight') setVisor((v) => (v! + 1) % visiveis.length);
        if (e.key === 'ArrowLeft') setVisor((v) => (v! - 1 + visiveis.length) % visiveis.length);
        return;
      }
      if (e.key === 'Escape') {
        if (confirmando) setConfirmando(false);
        else setSelecao(new Set());
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && visiveis.length) {
        e.preventDefault();
        setSelecao(new Set(visiveis.map((f) => f.id)));
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selecao.size && !confirmando) setConfirmando(true);
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [visor, visiveis, selecao, confirmando]);

  // ---------- Resumo da fila ----------
  const resumo = useMemo(() => {
    const conta = (estado: EstadoItem) => fila.filter((i) => i.estado === estado).length;
    const total = fila.length;
    const prontas = conta('ok') + conta('repetida') + conta('erro');
    const progresso = total ? fila.reduce((s, i) => s + (i.estado === 'erro' ? 1 : i.progresso), 0) / total : 0;
    const emAndamento = prontas < total;
    return { total, prontas, ok: conta('ok'), repetidas: conta('repetida'), erros: conta('erro'), progresso: emAndamento ? progresso : 1, emAndamento };
  }, [fila]);

  const espacoUsado = useMemo(() => fotos.reduce((s, f) => s + f.tamanho, 0), [fotos]);

  // ---------- Telas ----------
  if (acesso === 'carregando') return <main className="centro"><p className="suave">Carregando…</p></main>;

  if (acesso === 'sem-config') {
    return (
      <main className="centro">
        <div className="cartao">
          <h1 className="marca">Álbum de fotos</h1>
          <p>O servidor ainda não tem a senha do álbum configurada.</p>
          <p className="suave">Defina a variável de ambiente <code>ALBUM_SENHA</code> (na Vercel: Settings → Environment Variables) e publique de novo.</p>
        </div>
      </main>
    );
  }

  if (acesso === 'entrar') {
    return (
      <main className="centro">
        <form className="cartao" onSubmit={entrar}>
          <h1 className="marca">Álbum de fotos</h1>
          <p className="suave">{precisaSenha ? 'Digite a senha para enviar ou apagar fotos.' : 'Entrar'}</p>
          <input
            type="password"
            className="campo"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            placeholder="Senha do álbum"
            autoFocus
            autoComplete="current-password"
          />
          {erroSenha && <p className="erro-texto">{erroSenha}</p>}
          <button className="botao principal largo" disabled={!senha}>Entrar</button>
          {resumo.emAndamento && <p className="suave">Seus envios continuam depois que você entrar.</p>}
        </form>
      </main>
    );
  }

  const fotoVisor = visor !== null ? visiveis[visor] : null;

  return (
    <>
      <header className="topo">
        <h1 className="marca">Álbum de fotos <span className="marca-sub">· gerenciar</span></h1>
        <div className="topo-acoes">
          <a className="botao" href="/" target="_blank" rel="noopener">Ver o mural ↗</a>
          {precisaSenha && <button className="botao discreto" onClick={sair}>Sair</button>}
        </div>
      </header>

      <main className="conteudo">
        {/* ENVIO */}
        <section className={`zona ${arrastando ? 'arrastando' : ''}`}>
          <span className="zona-icone">⬆</span>
          <span className="zona-titulo">Arraste fotos ou pastas para cá</span>
          <span className="zona-sub">pode mandar muitas de uma vez · também dá para colar (Ctrl+V)</span>
          {periodos.length > 0 && (
            <label className="zona-periodo">
              Período destas fotos:
              <select className="campo-select" value={periodoEnvio} onChange={(e) => setPeriodoEnvio(e.target.value)}>
                <option value="">sem período</option>
                {periodos.map((p) => <option key={p.id} value={p.id}>{rotuloPeriodo(p)}</option>)}
              </select>
            </label>
          )}
          <div className="zona-botoes">
            <button className="botao principal" onClick={() => entradaArquivos.current?.click()}>Escolher fotos</button>
            <button className="botao" onClick={() => entradaPasta.current?.click()}>Escolher uma pasta</button>
          </div>
          <input
            ref={entradaArquivos}
            type="file"
            accept="image/*,.heic,.heif"
            multiple
            hidden
            onChange={(e) => { adicionarArquivos([...(e.target.files ?? [])]); e.target.value = ''; }}
          />
          <input
            ref={entradaPasta}
            type="file"
            multiple
            hidden
            {...{ webkitdirectory: '', directory: '' }}
            onChange={(e) => { adicionarArquivos([...(e.target.files ?? [])]); e.target.value = ''; }}
          />
        </section>

        {resumo.total > 0 && (
          <section className="fila">
            <div className="fila-topo">
              <strong>
                {resumo.emAndamento
                  ? `Enviando… ${resumo.prontas} de ${resumo.total}`
                  : `Pronto: ${resumo.ok} enviada${resumo.ok === 1 ? '' : 's'}`}
              </strong>
              <span className="suave">
                {resumo.repetidas > 0 && ` · ${resumo.repetidas} já estava${resumo.repetidas === 1 ? '' : 'm'} no álbum`}
                {resumo.erros > 0 && ` · ${resumo.erros} com erro`}
              </span>
              <span className="espaco" />
              {resumo.erros > 0 && !resumo.emAndamento && (
                <button className="botao pequeno" onClick={tentarDeNovo}>Tentar de novo</button>
              )}
              {!resumo.emAndamento && <button className="botao pequeno discreto" onClick={limparConcluidos}>Limpar lista</button>}
            </div>
            <div className="barra-geral"><span style={{ width: `${resumo.progresso * 100}%` }} /></div>
            <ul className="fila-itens">
              {fila
                .filter((i) => i.estado !== 'ok' || resumo.emAndamento)
                .slice(-60)
                .map((i) => (
                  <li key={i.chave} className={`item-${i.estado}`}>
                    <span className="item-nome" title={i.nome}>{i.nome}</span>
                    <span className="item-estado">
                      {{
                        esperando: 'na fila',
                        verificando: 'verificando…',
                        enviando: `${Math.round(i.progresso * 100)}%`,
                        ok: '✓ enviada',
                        repetida: 'já estava no álbum',
                        erro: i.erro ?? 'erro',
                      }[i.estado]}
                    </span>
                  </li>
                ))}
            </ul>
          </section>
        )}

        {/* PERÍODOS */}
        <section className="periodos">
          <div className="barra-periodos">
            <h2>Períodos <span className="contador">{periodos.length}</span></h2>
            <span className="suave dica">O modo cronológico do mural mostra os períodos nesta ordem, com os anos num canto da tela.</span>
            <span className="espaco" />
            {periodos.length > 1 && (
              <button className="botao pequeno discreto" onClick={ordenarPorAno} title="Arruma a lista pelos anos">Ordenar por ano</button>
            )}
          </div>
          {periodosIndisponiveis ? (
            <p className="suave">
              Os períodos ainda não estão ativados no banco. Rode de novo o arquivo <code>supabase/schema.sql</code> no SQL Editor do Supabase.
            </p>
          ) : (
            <>
              {periodos.length > 0 && (
                <ol className="lista-periodos">
                  {periodos.map((p, i) => (
                    <li key={p.id}>
                      <span className="ordem-botoes">
                        <button className="botao-icone" aria-label="Subir" title="Subir" disabled={i === 0} onClick={() => moverPeriodo(i, -1)}>↑</button>
                        <button className="botao-icone" aria-label="Descer" title="Descer" disabled={i === periodos.length - 1} onClick={() => moverPeriodo(i, 1)}>↓</button>
                      </span>
                      {editando?.id === p.id ? (
                        <form className="periodo-form" onSubmit={(e) => { e.preventDefault(); salvarEdicao(); }}>
                          <input className="campo ano" inputMode="numeric" value={editando.inicio} onChange={(e) => setEditando({ ...editando, inicio: e.target.value })} autoFocus aria-label="Ano inicial" />
                          <span className="suave">até</span>
                          <input className="campo ano" inputMode="numeric" value={editando.fim} onChange={(e) => setEditando({ ...editando, fim: e.target.value })} aria-label="Ano final" />
                          <button className="botao pequeno principal">Salvar</button>
                          <button type="button" className="botao pequeno discreto" onClick={() => setEditando(null)}>Cancelar</button>
                        </form>
                      ) : (
                        <>
                          <button className="periodo-nome" title="Ver as fotos deste período" onClick={() => setFiltro(p.id)}>
                            {rotuloPeriodo(p)}
                          </button>
                          <span className="suave">{contagemPorPeriodo.get(p.id) ?? 0} foto{contagemPorPeriodo.get(p.id) === 1 ? '' : 's'}</span>
                          <span className="espaco" />
                          {apagarPeriodoId === p.id ? (
                            <>
                              <span className="suave">Apagar? As fotos continuam no álbum, sem período.</span>
                              <button className="botao pequeno perigo" onClick={() => apagarPeriodo(p.id)}>Apagar</button>
                              <button className="botao pequeno discreto" onClick={() => setApagarPeriodoId(null)}>Cancelar</button>
                            </>
                          ) : (
                            <>
                              <button className="botao pequeno discreto" onClick={() => setEditando({ id: p.id, inicio: String(p.anoInicio), fim: String(p.anoFim) })}>Editar</button>
                              <button className="botao pequeno discreto" title="Apagar período" onClick={() => setApagarPeriodoId(p.id)}>✕</button>
                            </>
                          )}
                        </>
                      )}
                    </li>
                  ))}
                </ol>
              )}
              <form className="periodo-form novo" onSubmit={criarPeriodo}>
                <span>Novo período:</span>
                <input className="campo ano" inputMode="numeric" placeholder="1990" value={novoInicio} onChange={(e) => setNovoInicio(e.target.value)} aria-label="Ano inicial" />
                <span className="suave">até</span>
                <input className="campo ano" inputMode="numeric" placeholder="1995" value={novoFim} onChange={(e) => setNovoFim(e.target.value)} aria-label="Ano final" />
                <button className="botao pequeno principal" disabled={!novoInicio.trim()}>Criar</button>
              </form>
            </>
          )}
        </section>

        {/* FOTOS DO ÁLBUM */}
        <section className="acervo">
          <div className={`barra-acervo ${selecao.size ? 'com-selecao' : ''}`}>
            {selecao.size ? (
              <>
                <strong>{selecao.size} selecionada{selecao.size === 1 ? '' : 's'}</strong>
                <button className="botao pequeno discreto" onClick={() => setSelecao(new Set(visiveis.map((f) => f.id)))}>
                  Selecionar todas ({visiveis.length})
                </button>
                <button className="botao pequeno discreto" onClick={() => setSelecao(new Set())}>Limpar seleção</button>
                <span className="espaco" />
                {periodos.length > 0 && (
                  <select
                    className="campo-select escuro"
                    value=""
                    disabled={movendo}
                    onChange={(e) => e.target.value && moverSelecionadas(e.target.value)}
                    aria-label="Colocar as selecionadas num período"
                  >
                    <option value="">{movendo ? 'Mudando…' : 'Colocar no período…'}</option>
                    {periodos.map((p) => <option key={p.id} value={p.id}>{rotuloPeriodo(p)}</option>)}
                    <option value="sem">sem período</option>
                  </select>
                )}
                <button className="botao pequeno perigo" onClick={() => setConfirmando(true)}>
                  Apagar {selecao.size} foto{selecao.size === 1 ? '' : 's'}
                </button>
              </>
            ) : (
              <>
                <h2>Fotos no álbum <span className="contador">{fotos.length}</span></h2>
                <span className="suave">{fotos.length > 0 && `${formatoTamanho(espacoUsado)} usados`}</span>
                <span className="espaco" />
                {fotos.length > 0 && (
                  <>
                    <span className="suave dica">Clique nas fotos para selecionar · Shift+clique seleciona várias</span>
                    <button className="botao pequeno" onClick={() => setSelecao(new Set(visiveis.map((f) => f.id)))}>
                      Selecionar todas
                    </button>
                  </>
                )}
              </>
            )}
          </div>

          {periodos.length > 0 && fotos.length > 0 && (
            <div className="filtros" role="tablist" aria-label="Filtrar por período">
              {[
                { id: 'todas', nome: 'Todas', n: fotos.length },
                ...periodos.map((p) => ({ id: p.id, nome: rotuloPeriodo(p), n: contagemPorPeriodo.get(p.id) ?? 0 })),
                { id: 'sem', nome: 'Sem período', n: fotos.length - periodos.reduce((s, p) => s + (contagemPorPeriodo.get(p.id) ?? 0), 0) },
              ].map((f) => (
                <button
                  key={f.id}
                  role="tab"
                  aria-selected={filtro === f.id}
                  className={`filtro ${filtro === f.id ? 'ativo' : ''}`}
                  onClick={() => { setFiltro(f.id); setSelecao(new Set()); ultimoCliqueRef.current = null; }}
                >
                  {f.nome} <span className="contador">{f.n}</span>
                </button>
              ))}
            </div>
          )}

          {carregandoFotos ? (
            <p className="suave">Carregando fotos…</p>
          ) : fotos.length === 0 ? (
            <p className="suave vazio">Nenhuma foto ainda. Envie as primeiras aí em cima.</p>
          ) : visiveis.length === 0 ? (
            <p className="suave vazio">Nenhuma foto aqui ainda. Selecione fotos em &quot;Todas&quot; e use &quot;Colocar no período…&quot;.</p>
          ) : (
            <div className="grade">
              {visiveis.map((f, i) => (
                <div
                  key={f.id}
                  className={`item ${selecao.has(f.id) ? 'selecionada' : ''}`}
                  onClick={(e) => clicarFoto(i, e)}
                  role="checkbox"
                  aria-checked={selecao.has(f.id)}
                  tabIndex={0}
                  onKeyDown={(e) => e.key === ' ' && (e.preventDefault(), clicarFoto(i, e as unknown as React.MouseEvent))}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.miniaturaUrl} alt={f.nome} loading="lazy" draggable={false} />
                  <span className="marcador" aria-hidden="true">{selecao.has(f.id) ? '✓' : ''}</span>
                  {f.periodoId && nomePeriodo.has(f.periodoId) && <span className="selo-periodo">{nomePeriodo.get(f.periodoId)}</span>}
                  <button
                    className="ampliar"
                    title="Ver maior"
                    onClick={(e) => { e.stopPropagation(); setVisor(i); }}
                  >
                    ⤢
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
        {/* MÚSICAS */}
        <section className="musicas">
          <div className="barra-musicas">
            <h2>Músicas do mural <span className="contador">{musicas.length}</span></h2>
            <span className="espaco" />
            <button className="botao pequeno" onClick={() => entradaMusicas.current?.click()} disabled={Boolean(enviandoMusica)}>
              Enviar músicas
            </button>
            <input
              ref={entradaMusicas}
              type="file"
              accept=".mp3,.m4a,.ogg,audio/mpeg,audio/mp4,audio/ogg"
              multiple
              hidden
              onChange={(e) => { enviarMusicas([...(e.target.files ?? [])]); e.target.value = ''; }}
            />
          </div>
          <p className="suave texto-musicas">
            {musicas.length
              ? 'O mural toca estas músicas em ordem aleatória, com entrada e saída suaves. Para voltar à música ambiente, apague todas.'
              : 'Sem músicas enviadas, o mural toca uma música ambiente calma, criada no próprio navegador (piano, caixinha de música e um leve chiado de disco). Para usar gravações, envie arquivos MP3, M4A ou OGG.'}
          </p>
          {enviandoMusica && (
            <div className="enviando-musica">
              <span>Enviando {enviandoMusica.nome}…</span>
              <div className="barra-geral"><span style={{ width: `${enviandoMusica.progresso * 100}%` }} /></div>
            </div>
          )}
          {musicas.length > 0 && (
            <ul className="lista-musicas">
              {musicas.map((m) => (
                <li key={m.id}>
                  <span className="item-nome" title={m.nome}>♪ {m.nome}</span>
                  <span className="suave">{formatoTamanho(m.tamanho)}</span>
                  <audio src={m.url} controls preload="none" />
                  {apagarMusica === m.id ? (
                    <>
                      <button className="botao pequeno perigo" onClick={() => removerMusica(m.id)}>Apagar</button>
                      <button className="botao pequeno discreto" onClick={() => setApagarMusica(null)}>Cancelar</button>
                    </>
                  ) : (
                    <button className="botao pequeno discreto" title="Apagar música" onClick={() => setApagarMusica(m.id)}>✕</button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <details className="dica-musicas">
            <summary>Onde achar músicas calmas que podem ser usadas</summary>
            <ul>
              <li><strong>Musopen</strong> (musopen.org): gravações de música clássica em domínio público. Combinam com fotos antigas: Satie (Gymnopédies, Gnossiennes), Debussy (Clair de Lune, Rêverie), Chopin (Noturnos), Schumann (Träumerei).</li>
              <li><strong>Wikimedia Commons</strong> (commons.wikimedia.org, categoria &quot;Audio files of classical music&quot;): muitas gravações em domínio público ou CC0. Confira a licença de cada arquivo.</li>
              <li><strong>Pixabay Music</strong> (pixabay.com/music): busque por &quot;nostalgic piano&quot;, &quot;calm acoustic&quot;, &quot;memories&quot;. A licença da Pixabay permite usar sem pagar nem dar crédito.</li>
            </ul>
            <p className="suave">Evite músicas compradas ou de streaming: o site é público e quem abrir o mural ouve a música.</p>
          </details>
        </section>
      </main>

      {confirmando && (
        <div className="modal-fundo" onClick={() => !apagando && setConfirmando(false)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Apagar {selecao.size} foto{selecao.size === 1 ? '' : 's'}?</h3>
            <p className="suave">As fotos saem do álbum e do armazenamento. Isso não pode ser desfeito.</p>
            <div className="modal-botoes">
              <button className="botao" onClick={() => setConfirmando(false)} disabled={apagando}>Cancelar</button>
              <button className="botao perigo" onClick={apagarSelecionadas} disabled={apagando} autoFocus>
                {apagando ? 'Apagando…' : 'Apagar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {fotoVisor && (
        <div className="visor" onClick={() => setVisor(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={fotoVisor.url} alt={fotoVisor.nome} onClick={(e) => e.stopPropagation()} />
          <button className="visor-fechar" aria-label="Fechar" onClick={() => setVisor(null)}>✕</button>
          <button className="visor-nav ant" aria-label="Anterior" onClick={(e) => { e.stopPropagation(); setVisor((visor! - 1 + visiveis.length) % visiveis.length); }}>‹</button>
          <button className="visor-nav prox" aria-label="Próxima" onClick={(e) => { e.stopPropagation(); setVisor((visor! + 1) % visiveis.length); }}>›</button>
          <p className="visor-legenda">
            {fotoVisor.nome}
            {fotoVisor.periodoId && nomePeriodo.has(fotoVisor.periodoId) && ` · ${nomePeriodo.get(fotoVisor.periodoId)}`}
            {' · '}{fotoVisor.largura}×{fotoVisor.altura} · enviada em {formatoData.format(new Date(fotoVisor.criadaEm))} · {visor! + 1} de {visiveis.length}
          </p>
        </div>
      )}

      {arrastando && <div className="soltar-aqui"><span>Solte para enviar ao álbum</span></div>}
      {aviso && <div className="aviso">{aviso}</div>}
    </>
  );
}
