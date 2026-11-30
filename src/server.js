import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase, rowToProduct } from './db.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(rootDir, 'data'));
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
// Si no se define SESSION_SECRET, se genera uno al arrancar (las sesiones se cierran al reiniciar).
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_HOURS = Number(process.env.SESSION_HOURS) || 12;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

if (!ADMIN_PASSWORD) {
  console.warn('⚠  ADMIN_PASSWORD no está definida: el panel de administración está desactivado.');
}

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
const db = openDatabase(DATA_DIR);
const app = express();
if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? true : process.env.TRUST_PROXY);
app.disable('x-powered-by');
app.use(express.json({ limit: '6mb' }));

// ---------- Utilidades ----------
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function sign(value) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(value).digest('base64url');
}

function createToken() {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + SESSION_HOURS * 3600 * 1000 })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function verifyToken(token) {
  const [payload, signature] = String(token || '').split('.');
  if (!payload || !signature || !safeEqual(sign(payload), signature)) return false;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString()).exp > Date.now();
  } catch {
    return false;
  }
}

function requireAdmin(req, res, next) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!ADMIN_PASSWORD || !verifyToken(token)) return res.status(401).json({ error: 'Sesión no válida o caducada. Vuelve a entrar.' });
  next();
}

const loginAttempts = new Map();
function tooManyAttempts(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.reset < now) {
    loginAttempts.set(ip, { count: 1, reset: now + 15 * 60 * 1000 });
    return false;
  }
  entry.count += 1;
  return entry.count > 10;
}

function text(value, field, max, { required = true } = {}) {
  const result = String(value ?? '').trim();
  if (required && !result) throw new HttpError(400, `Falta el campo «${field}».`);
  if (result.length > max) throw new HttpError(400, `«${field}» no puede tener más de ${max} caracteres.`);
  return result;
}

function price(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new HttpError(400, 'El precio no es válido.');
  return Math.round(n * 100) / 100;
}

const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
function saveImage(dataUrl) {
  const match = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
  if (!match || !IMAGE_TYPES[match[1]]) throw new HttpError(400, 'La foto debe ser JPG, PNG, WEBP o GIF.');
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > MAX_IMAGE_BYTES) throw new HttpError(400, 'La foto es demasiado grande (máximo 3 MB).');
  const filename = `${crypto.randomUUID()}.${IMAGE_TYPES[match[1]]}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
  return `/uploads/${filename}`;
}

function deleteImage(imagePath) {
  if (!imagePath || !imagePath.startsWith('/uploads/')) return;
  const file = path.join(UPLOADS_DIR, path.basename(imagePath));
  fs.rm(file, { force: true }, () => {});
}

function ensureCategory(name) {
  const exists = db.prepare('SELECT 1 FROM categories WHERE name = ?').get(name);
  if (!exists) {
    const next = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM categories').get().p;
    db.prepare('INSERT INTO categories (name, emoji, position) VALUES (?, ?, ?)').run(name, '✳', next);
  }
}

function getMenu() {
  const categories = db.prepare('SELECT name, emoji FROM categories ORDER BY position, name').all().map(c => ({ ...c }));
  const products = db.prepare(`SELECT p.* FROM products p JOIN categories c ON c.name = p.category
    ORDER BY c.position, p.position, p.name`).all().map(rowToProduct);
  return { categories, products };
}

function productFromBody(body) {
  return {
    name: text(body.name, 'Nombre', 60),
    description: text(body.description, 'Descripción', 150),
    price: price(body.price),
    category: text(body.category, 'Categoría', 40),
    emoji: text(body.emoji, 'Emoji', 8, { required: false }) || '☕',
    isNew: Boolean(body.isNew)
  };
}

// ---------- API pública ----------
app.get('/api/menu', (req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.json(getMenu());
});

app.get('/api/health', (req, res) => res.json({ ok: true }));

// ---------- Autenticación ----------
app.post('/api/login', (req, res) => {
  if (!ADMIN_PASSWORD) return res.status(503).json({ error: 'El panel no está configurado en el servidor.' });
  if (tooManyAttempts(req.ip)) return res.status(429).json({ error: 'Demasiados intentos. Espera unos minutos.' });
  if (!safeEqual(req.body?.password ?? '', ADMIN_PASSWORD)) {
    return res.status(401).json({ error: 'Contraseña incorrecta. Inténtalo de nuevo.' });
  }
  loginAttempts.delete(req.ip);
  res.json({ token: createToken(), expiresInHours: SESSION_HOURS });
});

app.get('/api/session', requireAdmin, (req, res) => res.json({ ok: true }));

// ---------- API de administración ----------
app.post('/api/products', requireAdmin, (req, res) => {
  const item = productFromBody(req.body || {});
  const image = req.body.image ? saveImage(req.body.image) : '';
  const id = `item-${crypto.randomUUID().slice(0, 12)}`;
  ensureCategory(item.category);
  const position = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM products WHERE category = ?').get(item.category).p;
  db.prepare(`INSERT INTO products (id, name, description, price, category, emoji, image, is_new, position)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, item.name, item.description, item.price, item.category, item.emoji, image, item.isNew ? 1 : 0, position);
  res.status(201).json(rowToProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(id)));
});

app.put('/api/products/:id', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!existing) throw new HttpError(404, 'Ese producto ya no existe.');
  const item = productFromBody(req.body || {});
  // image: undefined = mantener; '' = quitar; data:... = reemplazar
  let image = existing.image;
  if (req.body.image === '') image = '';
  else if (typeof req.body.image === 'string' && req.body.image.startsWith('data:')) image = saveImage(req.body.image);
  ensureCategory(item.category);
  db.prepare(`UPDATE products SET name = ?, description = ?, price = ?, category = ?, emoji = ?, image = ?, is_new = ?, updated_at = datetime('now')
    WHERE id = ?`).run(item.name, item.description, item.price, item.category, item.emoji, image, item.isNew ? 1 : 0, existing.id);
  if (image !== existing.image) deleteImage(existing.image);
  res.json(rowToProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(existing.id)));
});

app.delete('/api/products/:id', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!existing) throw new HttpError(404, 'Ese producto ya no existe.');
  db.prepare('DELETE FROM products WHERE id = ?').run(existing.id);
  deleteImage(existing.image);
  res.status(204).end();
});

app.post('/api/categories', requireAdmin, (req, res) => {
  const name = text(req.body?.name, 'Nombre', 40);
  const emoji = text(req.body?.emoji, 'Emoji', 8, { required: false }) || '✳';
  if (db.prepare('SELECT 1 FROM categories WHERE name = ?').get(name)) throw new HttpError(409, 'Esa categoría ya existe.');
  const next = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM categories').get().p;
  db.prepare('INSERT INTO categories (name, emoji, position) VALUES (?, ?, ?)').run(name, emoji, next);
  res.status(201).json({ name, emoji });
});

app.put('/api/categories/:name', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM categories WHERE name = ?').get(req.params.name);
  if (!existing) throw new HttpError(404, 'Esa categoría no existe.');
  const name = text(req.body?.name ?? existing.name, 'Nombre', 40);
  const emoji = text(req.body?.emoji ?? existing.emoji, 'Emoji', 8, { required: false }) || '✳';
  if (name !== existing.name && db.prepare('SELECT 1 FROM categories WHERE name = ?').get(name)) throw new HttpError(409, 'Esa categoría ya existe.');
  db.prepare('UPDATE categories SET name = ?, emoji = ? WHERE name = ?').run(name, emoji, existing.name);
  res.json({ name, emoji });
});

app.delete('/api/categories/:name', requireAdmin, (req, res) => {
  const used = db.prepare('SELECT COUNT(*) AS n FROM products WHERE category = ?').get(req.params.name).n;
  if (used > 0) throw new HttpError(409, 'No se puede borrar una categoría que todavía tiene productos.');
  const result = db.prepare('DELETE FROM categories WHERE name = ?').run(req.params.name);
  if (result.changes === 0) throw new HttpError(404, 'Esa categoría no existe.');
  res.status(204).end();
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada.' }));

// ---------- Archivos estáticos ----------
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '30d', immutable: true }));
app.use(express.static(path.join(rootDir, 'public')));

// ---------- Errores ----------
app.use((error, req, res, next) => {
  if (error.type === 'entity.too.large') return res.status(413).json({ error: 'La foto es demasiado grande.' });
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Datos no válidos.' });
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
  console.error(error);
  res.status(500).json({ error: 'Error interno del servidor.' });
});

app.listen(PORT, () => {
  console.log(`Mely & Yuli escuchando en http://localhost:${PORT} (datos en ${DATA_DIR})`);
});
