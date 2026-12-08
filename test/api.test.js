const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'album-'));
const app = require('../server');

// PNG 1x1 válido.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

let servidor, base;
before(() => new Promise((ok) => {
  servidor = app.listen(0, () => { base = `http://localhost:${servidor.address().port}`; ok(); });
}));
after(() => { servidor.close(); fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true }); });

async function enviar(nome, tipo = 'image/png') {
  const form = new FormData();
  form.append('data', '1700000000000');
  form.append('fotos', new Blob([PNG], { type: tipo }), nome);
  return fetch(`${base}/api/fotos`, { method: 'POST', body: form });
}

test('envia fotos e lista', async () => {
  for (let i = 0; i < 5; i++) assert.strictEqual((await enviar(`foto${i}.png`)).status, 201);
  const lista = await (await fetch(`${base}/api/fotos`)).json();
  assert.strictEqual(lista.length, 5);
  assert.strictEqual(lista[0].dataFoto, new Date(1700000000000).toISOString());
  const img = await fetch(base + lista[0].url);
  assert.strictEqual(img.status, 200);
});

test('recusa arquivo que não é imagem', async () => {
  const r = await enviar('texto.txt', 'text/plain');
  assert.strictEqual(r.status, 400);
});

test('sorteia fotos aleatórias sem repetir', async () => {
  const r = await (await fetch(`${base}/api/aleatorias?n=3`)).json();
  assert.strictEqual(r.length, 3);
  assert.strictEqual(new Set(r.map((f) => f.id)).size, 3);
  const todas = await (await fetch(`${base}/api/aleatorias?n=50`)).json();
  assert.strictEqual(todas.length, 5);
});

test('apaga foto', async () => {
  const [f] = await (await fetch(`${base}/api/fotos`)).json();
  assert.strictEqual((await fetch(`${base}/api/fotos/${f.id}`, { method: 'DELETE' })).status, 204);
  const lista = await (await fetch(`${base}/api/fotos`)).json();
  assert.strictEqual(lista.length, 4);
});
