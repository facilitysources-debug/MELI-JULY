import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 3999;
const BASE = `http://localhost:${PORT}`;
const PASSWORD = 'clave-de-prueba';
let server;
let dataDir;
let token;

const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function call(pathname, { method = 'GET', body, auth } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) headers.Authorization = `Bearer ${auth}`;
  const res = await fetch(BASE + pathname, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  return { status: res.status, data };
}

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'carta-'));
  server = spawn(process.execPath, ['src/server.js'], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, ADMIN_PASSWORD: PASSWORD },
    stdio: 'pipe'
  });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) return; } catch { /* aún arrancando */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('El servidor no arrancó');
});

after(() => {
  server.kill();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('la carta pública trae el catálogo inicial', async () => {
  const { status, data } = await call('/api/menu');
  assert.equal(status, 200);
  assert.deepEqual(data.categories.map(c => c.name), ['Cafés', 'Lattes', 'Batidos', 'Frapuccinos']);
  assert.equal(data.products.length, 46);
  assert.equal(data.products.find(p => p.name === 'Pistacho').isNew, true);
});

test('la contraseña incorrecta se rechaza', async () => {
  const { status } = await call('/api/login', { method: 'POST', body: { password: 'mala' } });
  assert.equal(status, 401);
});

test('sin sesión no se puede modificar la carta', async () => {
  const { status } = await call('/api/products', { method: 'POST', body: { name: 'x', description: 'y', price: 1, category: 'Cafés' } });
  assert.equal(status, 401);
  const forged = await call('/api/products/cafe-1', { method: 'DELETE', auth: 'abc.def' });
  assert.equal(forged.status, 401);
});

test('el administrador puede crear, editar y borrar productos con foto', async () => {
  const login = await call('/api/login', { method: 'POST', body: { password: PASSWORD } });
  assert.equal(login.status, 200);
  token = login.data.token;

  const created = await call('/api/products', {
    method: 'POST', auth: token,
    body: { name: 'Tarta de queso', description: 'Casera', price: 1500, category: 'Postres', emoji: '🍰', isNew: true, image: tinyPng }
  });
  assert.equal(created.status, 201);
  assert.match(created.data.image, /^\/uploads\/.+\.png$/);
  const photo = await fetch(BASE + created.data.image);
  assert.equal(photo.status, 200);

  let menu = (await call('/api/menu')).data;
  assert.ok(menu.categories.some(c => c.name === 'Postres'), 'crea la categoría nueva');

  const updated = await call(`/api/products/${created.data.id}`, {
    method: 'PUT', auth: token,
    body: { name: 'Tarta de queso', description: 'Casera', price: 1600, category: 'Postres', emoji: '🍰', isNew: false }
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.price, 1600);
  assert.equal(updated.data.image, created.data.image, 'sin campo image se mantiene la foto');

  const noPhoto = await call(`/api/products/${created.data.id}`, {
    method: 'PUT', auth: token,
    body: { ...updated.data, image: '' }
  });
  assert.equal(noPhoto.data.image, '');

  const removed = await call(`/api/products/${created.data.id}`, { method: 'DELETE', auth: token });
  assert.equal(removed.status, 204);
  menu = (await call('/api/menu')).data;
  assert.equal(menu.products.length, 46);
});

test('valida los datos del producto', async () => {
  const bad = await call('/api/products', { method: 'POST', auth: token, body: { name: '', description: 'x', price: -1, category: 'Cafés' } });
  assert.equal(bad.status, 400);
  const badImage = await call('/api/products', { method: 'POST', auth: token, body: { name: 'a', description: 'b', price: 1, category: 'Cafés', image: 'data:text/html;base64,PGI+' } });
  assert.equal(badImage.status, 400);
});

test('la contraseña no aparece en el frontend', () => {
  const js = fs.readFileSync('public/script.js', 'utf8');
  assert.ok(!/ADMIN_PASSWORD|Mely-Yuli!/.test(js));
});
