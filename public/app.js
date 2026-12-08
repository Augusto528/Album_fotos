// Álbum de fotos: interface (JavaScript puro, sem build).

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const estado = {
  config: { precisaSenha: false, maxMb: 25 },
  sorteadas: [],
  todas: [],
  visorLista: [],
  visorIndice: 0,
  timerAuto: null,
};

// ---------- Utilidades ----------
const aleatorio = (min, max) => min + Math.random() * (max - min);

function embaralhar(lista) {
  const a = lista.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const formatoData = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
function legenda(foto) {
  const d = new Date(foto.dataFoto || foto.enviadaEm);
  return isNaN(d) ? '' : formatoData.format(d);
}

let timerAviso;
function avisar(msg) {
  const el = $('#aviso');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(timerAviso);
  timerAviso = setTimeout(() => (el.hidden = true), 3500);
}

function senhaHeaders() {
  if (!estado.config.precisaSenha) return {};
  let senha = localStorage.getItem('albumSenha');
  if (!senha) {
    senha = prompt('Digite a senha do álbum:') || '';
    if (senha) localStorage.setItem('albumSenha', senha);
  }
  return { 'x-album-senha': senha };
}

function senhaRecusada() {
  localStorage.removeItem('albumSenha');
  avisar('Senha incorreta. Tente de novo.');
}

async function api(url, opcoes) {
  const r = await fetch(url, opcoes);
  if (!r.ok && r.status !== 204) {
    const corpo = await r.json().catch(() => ({}));
    const erro = new Error(corpo.erro || `Erro ${r.status}`);
    erro.status = r.status;
    throw erro;
  }
  return r.status === 204 ? null : r.json();
}

// ---------- Abas ----------
function irPara(tela) {
  $$('.aba').forEach((b) => b.classList.toggle('ativa', b.dataset.tela === tela));
  $$('.tela').forEach((t) => t.classList.toggle('ativa', t.id === `tela-${tela}`));
  if (tela === 'todas') carregarTodas();
  if (tela === 'mural') { if (!estado.sorteadas.length) sortear(); else desenharMural(); }
  if (tela !== 'mural') pararAuto();
}

$$('.aba').forEach((b) => b.addEventListener('click', () => irPara(b.dataset.tela)));
$$('[data-ir]').forEach((b) => b.addEventListener('click', () => irPara(b.dataset.ir)));

// ---------- Mural aleatório ----------
async function sortear() {
  const n = Number($('#quantidade').value);
  try {
    estado.sorteadas = await api(`/api/aleatorias?n=${n}`);
  } catch (e) {
    avisar(e.message);
    return;
  }
  desenharMural();
}

function criarFigura(foto, i) {
  const fig = document.createElement('figure');
  fig.className = 'foto';
  fig.style.setProperty('--atraso', `${i * 70}ms`);
  const img = document.createElement('img');
  img.src = foto.url;
  img.alt = foto.nome;
  img.decoding = 'async';
  const cap = document.createElement('figcaption');
  cap.textContent = legenda(foto);
  fig.append(img, cap);
  fig.addEventListener('click', () => abrirVisor(estado.sorteadas, i));
  return fig;
}

function desenharMural() {
  const mural = $('#mural');
  const estilo = $('#estilo').value;
  const fotos = estado.sorteadas;
  mural.className = `mural ${estilo}`;
  mural.replaceChildren();
  mural.style.height = '';
  $('#vazio').hidden = fotos.length > 0;
  if (!fotos.length) return;

  const figuras = fotos.map(criarFigura);

  if (estilo === 'polaroid') posicionarPolaroids(mural, figuras);
  mural.append(...figuras);
}

// Espalha as polaroids numa "mesa": grade invisível + deslocamento e giro aleatórios.
function posicionarPolaroids(mural, figuras) {
  const largura = mural.clientWidth || window.innerWidth - 32;
  const n = figuras.length;
  // Tamanho do cartão: grande o bastante para ver bem, pequeno o bastante para caber em poucas linhas.
  const lado = Math.max(120, Math.min(220, largura / Math.ceil(Math.sqrt(n * 1.8)) - 44));
  const cartaoL = lado + 20;
  const cartaoA = lado + 52;
  const colunasMax = Math.max(1, Math.min(n, Math.floor(largura / (cartaoL + 18))));
  const linhas = Math.ceil(n / colunasMax);
  // Distribui as fotos por igual entre as linhas, para não sobrar buraco na mesa.
  const colunas = Math.ceil(n / linhas);
  const celulaL = largura / colunas;
  const celulaA = cartaoA + 22;
  const altura = linhas * celulaA + 30;
  mural.style.height = `${altura}px`;

  // Embaralha as células para que a ordem de "queda" pareça natural.
  const celulas = embaralhar([...Array(linhas * colunas).keys()]).slice(0, n);
  const folgaX = Math.max(0, (celulaL - cartaoL) / 2 - 6) + celulaL * 0.06;

  figuras.forEach((f, i) => {
    const c = celulas[i];
    const col = c % colunas;
    const lin = Math.floor(c / colunas);
    let x = col * celulaL + celulaL / 2 + aleatorio(-folgaX, folgaX);
    const y = lin * celulaA + celulaA / 2 + 10 + aleatorio(-14, 14);
    x = Math.min(Math.max(x, cartaoL / 2 + 4), largura - cartaoL / 2 - 4);
    f.style.left = `${x}px`;
    f.style.top = `${y}px`;
    f.style.width = `${cartaoL}px`;
    f.style.height = `${cartaoA}px`;
    f.style.fontSize = lado < 170 ? '0.8rem' : '';
    f.style.zIndex = String(1 + Math.floor(Math.random() * 20));
    f.style.setProperty('--giro', `${aleatorio(-7, 7).toFixed(1)}deg`);
    f.style.setProperty('--fita', `${aleatorio(-8, 8).toFixed(1)}deg`);
  });
}

function pararAuto() {
  clearInterval(estado.timerAuto);
  estado.timerAuto = null;
  const b = $('#auto');
  b.setAttribute('aria-pressed', 'false');
  b.textContent = '▶ Automático';
}

$('#sortear').addEventListener('click', sortear);
$('#estilo').addEventListener('change', desenharMural);
$('#quantidade').addEventListener('change', sortear);
$('#auto').addEventListener('click', () => {
  if (estado.timerAuto) return pararAuto();
  estado.timerAuto = setInterval(sortear, 9000);
  const b = $('#auto');
  b.setAttribute('aria-pressed', 'true');
  b.textContent = '⏸ Pausar';
  sortear();
});

let timerResize;
let larguraAnterior = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth === larguraAnterior) return;
  larguraAnterior = window.innerWidth;
  clearTimeout(timerResize);
  timerResize = setTimeout(() => {
    if ($('#tela-mural').classList.contains('ativa') && $('#estilo').value === 'polaroid') desenharMural();
  }, 250);
});

// ---------- Envio de fotos ----------
const zona = $('#zona');
const entrada = $('#arquivos');

entrada.addEventListener('change', () => {
  enviarArquivos(entrada.files);
  entrada.value = '';
});
zona.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); entrada.click(); }
});

['dragenter', 'dragover'].forEach((ev) =>
  zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.add('arrastando'); }));
['dragleave', 'drop'].forEach((ev) =>
  zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.remove('arrastando'); }));
zona.addEventListener('drop', (e) => enviarArquivos(e.dataTransfer.files));

// Arrastar fotos para qualquer lugar da página leva para a aba de envio.
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  if (!zona.contains(e.target) && e.dataTransfer.files.length) {
    irPara('enviar');
    enviarArquivos(e.dataTransfer.files);
  }
});

// Colar imagens (Ctrl+V).
window.addEventListener('paste', (e) => {
  const arquivos = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
  if (arquivos.length) {
    irPara('enviar');
    enviarArquivos(arquivos);
  }
});

function enviarArquivos(lista) {
  const arquivos = [...lista].filter((f) => f.type.startsWith('image/'));
  if (!arquivos.length) return avisar('Escolha arquivos de imagem.');
  const headers = senhaHeaders();
  const tarefas = arquivos.map((f) => () => enviarUm(f, headers));
  // Envia 3 por vez.
  let proxima = 0;
  let ok = 0;
  const trabalhador = async () => {
    while (proxima < tarefas.length) {
      const t = tarefas[proxima++];
      if (await t()) ok++;
    }
  };
  Promise.all([...Array(Math.min(3, tarefas.length))].map(trabalhador)).then(() => {
    if (ok) {
      avisar(`${ok} foto${ok > 1 ? 's' : ''} adicionada${ok > 1 ? 's' : ''} ao álbum ✨`);
      estado.sorteadas = [];
      atualizarContador();
    }
  });
}

function enviarUm(arquivo, headers) {
  const li = document.createElement('li');
  const previa = document.createElement('img');
  previa.src = URL.createObjectURL(arquivo);
  previa.onload = () => URL.revokeObjectURL(previa.src);
  const barra = document.createElement('div');
  barra.className = 'barra';
  const progresso = document.createElement('span');
  barra.append(progresso);
  const status = document.createElement('div');
  status.className = 'status';
  status.textContent = arquivo.name;
  li.append(previa, barra, status);
  $('#fila').prepend(li);

  if (arquivo.size > estado.config.maxMb * 1024 * 1024) {
    li.classList.add('erro');
    status.textContent = `Maior que ${estado.config.maxMb} MB`;
    return Promise.resolve(false);
  }

  return new Promise((resolver) => {
    const form = new FormData();
    form.append('data', String(arquivo.lastModified || ''));
    form.append('fotos', arquivo);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/fotos');
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progresso.style.width = `${(e.loaded / e.total) * 100}%`;
    };
    xhr.onload = () => {
      if (xhr.status === 201) {
        li.classList.add('ok');
        progresso.style.width = '100%';
        status.textContent = '✓ Enviada';
        resolver(true);
      } else {
        let msg = 'Falha no envio';
        try { msg = JSON.parse(xhr.responseText).erro || msg; } catch {}
        if (xhr.status === 401) senhaRecusada();
        li.classList.add('erro');
        status.textContent = msg;
        resolver(false);
      }
    };
    xhr.onerror = () => {
      li.classList.add('erro');
      status.textContent = 'Sem conexão';
      resolver(false);
    };
    xhr.send(form);
  });
}

// ---------- Todas as fotos ----------
async function atualizarContador() {
  try {
    estado.todas = await api('/api/fotos');
    $('#contador').textContent = estado.todas.length;
  } catch {}
}

async function carregarTodas() {
  await atualizarContador();
  const grade = $('#grade');
  grade.replaceChildren();
  if (!estado.todas.length) {
    grade.innerHTML = '<p class="vazio" style="grid-column:1/-1">Nenhuma foto ainda.</p>';
    return;
  }
  estado.todas.forEach((foto, i) => {
    const item = document.createElement('div');
    item.className = 'item';
    const img = document.createElement('img');
    img.src = foto.url;
    img.alt = foto.nome;
    img.loading = 'lazy';
    const apagar = document.createElement('button');
    apagar.className = 'apagar';
    apagar.title = 'Apagar foto';
    apagar.textContent = '🗑';
    apagar.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm('Apagar esta foto do álbum?')) return;
      try {
        await api(`/api/fotos/${foto.id}`, { method: 'DELETE', headers: senhaHeaders() });
        estado.sorteadas = estado.sorteadas.filter((f) => f.id !== foto.id);
        carregarTodas();
      } catch (err) {
        if (err.status === 401) senhaRecusada();
        else avisar(err.message);
      }
    });
    item.append(img, apagar);
    item.addEventListener('click', () => abrirVisor(estado.todas, i));
    grade.append(item);
  });
}

// ---------- Visualizador ----------
function abrirVisor(lista, i) {
  estado.visorLista = lista;
  estado.visorIndice = i;
  mostrarNoVisor();
  $('#visor').hidden = false;
}
function mostrarNoVisor() {
  const f = estado.visorLista[estado.visorIndice];
  if (!f) return;
  $('#visor-img').src = f.url;
  $('#visor-img').alt = f.nome;
  $('#visor-legenda').textContent = `${legenda(f)} · ${estado.visorIndice + 1} de ${estado.visorLista.length}`;
}
function moverVisor(d) {
  const n = estado.visorLista.length;
  estado.visorIndice = (estado.visorIndice + d + n) % n;
  mostrarNoVisor();
}
const fecharVisor = () => ($('#visor').hidden = true);
$('.visor-fechar').addEventListener('click', fecharVisor);
$('.visor-nav.ant').addEventListener('click', () => moverVisor(-1));
$('.visor-nav.prox').addEventListener('click', () => moverVisor(1));
$('#visor').addEventListener('click', (e) => { if (e.target.id === 'visor') fecharVisor(); });
window.addEventListener('keydown', (e) => {
  if ($('#visor').hidden) return;
  if (e.key === 'Escape') fecharVisor();
  if (e.key === 'ArrowLeft') moverVisor(-1);
  if (e.key === 'ArrowRight') moverVisor(1);
});

// ---------- Início ----------
(async () => {
  try { estado.config = await api('/api/config'); } catch {}
  await atualizarContador();
  sortear();
})();
