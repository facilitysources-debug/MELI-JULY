import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { seedCategories, seedProducts } from './seed.js';

export function openDatabase(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'carta.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS categories (
      name TEXT PRIMARY KEY,
      emoji TEXT NOT NULL DEFAULT '✳',
      position INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price REAL NOT NULL,
      category TEXT NOT NULL REFERENCES categories(name) ON UPDATE CASCADE,
      emoji TEXT NOT NULL DEFAULT '☕',
      image TEXT NOT NULL DEFAULT '',
      is_new INTEGER NOT NULL DEFAULT 0,
      position INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const count = db.prepare('SELECT COUNT(*) AS n FROM categories').get().n;
  if (count === 0) {
    const insertCategory = db.prepare('INSERT INTO categories (name, emoji, position) VALUES (?, ?, ?)');
    const insertProduct = db.prepare(`INSERT INTO products (id, name, description, price, category, emoji, image, is_new, position)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    db.exec('BEGIN');
    try {
      for (const c of seedCategories) insertCategory.run(c.name, c.emoji, c.position);
      for (const p of seedProducts) {
        insertProduct.run(p.id, p.name, p.description, p.price, p.category, p.emoji, p.image, p.isNew ? 1 : 0, p.position);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  return db;
}

export function rowToProduct(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    price: row.price,
    category: row.category,
    emoji: row.emoji,
    image: row.image,
    isNew: Boolean(row.is_new)
  };
}
