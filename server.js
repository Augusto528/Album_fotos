// Álbum de fotos: servidor simples com Express.
// As fotos ficam em DATA_DIR/fotos e os dados (nome, data, tamanho) em DATA_DIR/fotos.json.

const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const PHOTOS_DIR = path.join(DATA_DIR, 'fotos');
const DB_FILE = path.join(DATA_DIR, 'fotos.json');
const SENHA = process.env.ALBUM_SENHA || '';
const MAX_MB = Number(process.env.MAX_MB) || 25;

const TIPOS = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'image/heic': '.heic',
  'image/heif': '.heif',
};

fs.mkdirSync(PHOTOS_DIR, { recursive: true });

// ---------- "Banco" de fotos (arquivo JSON) ----------
function carregar() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch {
    return [];
  }
}

let fotos = carregar();

function salvar() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(fotos, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

// Embaralhamento Fisher-Yates com aleatoriedade criptográfica.
function embaralhar(lista) {
  const a = lista.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function publica(f) {
  return { ...f, url: `/fotos/${f.arquivo}` };
}

// ---------- App ----------
const app = express();
app.disable('x-powered-by');
app.use(express.json());

function exigirSenha(req, res, next) {
  if (!SENHA) return next();
  const enviada = req.get('x-album-senha') || '';
  const a = Buffer.from(enviada);
  const b = Buffer.from(SENHA);
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) return next();
  res.status(401).json({ erro: 'Senha incorreta.' });
}

const upload = multer({
  storage: multer.diskStorage({
    destination: PHOTOS_DIR,
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + TIPOS[file.mimetype]),
  }),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 100 },
  fileFilter: (req, file, cb) => {
    if (TIPOS[file.mimetype]) cb(null, true);
    else cb(new Error(`Tipo de arquivo não suportado: ${file.originalname}`));
  },
});

app.get('/api/config', (req, res) => {
  res.json({ precisaSenha: Boolean(SENHA), maxMb: MAX_MB });
});

// Lista todas as fotos (mais recentes primeiro).
app.get('/api/fotos', (req, res) => {
  res.json(fotos.slice().reverse().map(publica));
});

// Sorteia N fotos aleatórias.
// "excluir" (opcional): ids separados por vírgula que só entram se faltar foto,
// para o mural não repetir as fotos da rodada anterior.
app.get('/api/aleatorias', (req, res) => {
  const n = Math.min(Math.max(parseInt(req.query.n, 10) || 5, 1), 60);
  const excluir = new Set(String(req.query.excluir || '').split(',').filter(Boolean));
  const novas = embaralhar(fotos.filter((f) => !excluir.has(f.id)));
  const repetidas = embaralhar(fotos.filter((f) => excluir.has(f.id)));
  res.json(novas.concat(repetidas).slice(0, n).map(publica));
});

// Envio de uma ou várias fotos (campo "fotos").
app.post('/api/fotos', exigirSenha, (req, res) => {
  upload.array('fotos')(req, res, (err) => {
    if (err) {
      for (const f of req.files || []) fs.rm(f.path, () => {});
      const msg = err.code === 'LIMIT_FILE_SIZE' ? `Arquivo maior que ${MAX_MB} MB.` : err.message;
      return res.status(400).json({ erro: msg });
    }
    // "data" (opcional): data da foto informada pelo navegador (lastModified do arquivo).
    const ms = Number(req.body && req.body.data);
    const dataFoto = Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null;
    const agora = new Date().toISOString();
    const novas = (req.files || []).map((f) => ({
      id: path.parse(f.filename).name,
      arquivo: f.filename,
      nome: Buffer.from(f.originalname, 'latin1').toString('utf8'),
      tamanho: f.size,
      dataFoto: dataFoto || agora,
      enviadaEm: agora,
    }));
    if (!novas.length) return res.status(400).json({ erro: 'Nenhuma foto enviada.' });
    fotos.push(...novas);
    salvar();
    res.status(201).json(novas.map(publica));
  });
});

app.delete('/api/fotos/:id', exigirSenha, (req, res) => {
  const i = fotos.findIndex((f) => f.id === req.params.id);
  if (i === -1) return res.status(404).json({ erro: 'Foto não encontrada.' });
  const [f] = fotos.splice(i, 1);
  salvar();
  fs.rm(path.join(PHOTOS_DIR, f.arquivo), { force: true }, () => {});
  res.status(204).end();
});

app.use('/fotos', express.static(PHOTOS_DIR, { maxAge: '30d', immutable: true }));
// /enviar abre public/enviar.html (página de envio, separada do mural).
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`📷 Álbum de fotos rodando em http://localhost:${PORT}`);
    if (SENHA) console.log('🔒 Envio e exclusão protegidos por senha (ALBUM_SENHA).');
  });
}

module.exports = app;
