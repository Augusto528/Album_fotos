// Álbum de fotos: página de envio e organização (JavaScript puro, sem build).
// O mural fica em / (index.html + mural.js) e só mostra as fotos.

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const estado = {
  config: { precisaSenha: false, maxMb: 25 },
  todas: [],
  visorLista: [],
  visorIndice: 0,
};

// ---------- Utilidades ----------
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
}

$$('.aba').forEach((b) => b.addEventListener('click', () => irPara(b.dataset.tela)));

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
})();
