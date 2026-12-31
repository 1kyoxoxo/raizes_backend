import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { UNITS, PRODUCTS } from './seed-data.js';
import { hashPassword } from './security.js';

export const DEMO_USERS = [
  { name: 'Gerente Demo', email: 'gerente@raizes.com', role: 'GERENTE' },
  { name: 'Atendente Demo', email: 'atendente@raizes.com', role: 'ATENDENTE' },
  { name: 'Cozinha Demo', email: 'cozinha@raizes.com', role: 'COZINHA' },
  { name: 'Cliente Demo', email: 'demo@raizes.com', role: 'CLIENTE' },
];
const MIGRATIONS = [
  { version: 1, file: './migrations/001_initial.sql' },
  { version: 2, file: './migrations/002_auth.sql' },
  { version: 3, file: './migrations/003_compliance.sql' },
  { version: 4, file: './migrations/004_tokens_products.sql' },
];

// Mapeamento objeto-relacional simples para tabelas e nomes de propriedades.
const mappings = {
  units: ['id', 'name'],
  products: ['id', 'name', 'category', 'price', 'active'],
  customers: ['id', 'consent', 'points', 'consent_at'],
  users: ['id', 'name', 'email', 'password_hash', 'role', 'customer_id', 'created_at'],
  refresh_tokens: ['id', 'user_id', 'token_hash', 'expires_at', 'revoked_at', 'created_at'],
  orders: ['id', 'unit_id', 'customer_id', 'channel', 'status', 'payment', 'payment_method', 'subtotal', 'discount', 'total', 'points_used', 'points_earned', 'created_at'],
  order_items: ['order_id', 'product_id', 'quantity', 'price'],
  movements: ['id', 'unit_id', 'product_id', 'delta', 'reason', 'created_at'],
  audit: ['id', 'order_id', 'action', 'value', 'user_id', 'created_at'],
  access_logs: ['id', 'user_id', 'user_role', 'action', 'resource', 'resource_id', 'path', 'created_at'],
};
export class Repository {
  constructor(db, table) { this.db = db; this.table = table; this.fields = mappings[table]; }
  find(where = {}) {
    const keys = Object.keys(where);
    if (keys.some(k => !this.fields.includes(k))) throw Error('Campo desconhecido');
    return this.db.prepare('SELECT * FROM ' + this.table + (keys.length ? ' WHERE ' + keys.map(k => k + ' = ?').join(' AND ') : '')).all(...Object.values(where));
  }
  insert(row) {
    const keys = Object.keys(row);
    if (keys.some(k => !this.fields.includes(k))) throw Error('Campo desconhecido');
    return this.db.prepare('INSERT INTO ' + this.table + ' (' + keys.join(',') + ') VALUES (' + keys.map(() => '?').join(',') + ')').run(...Object.values(row)).lastInsertRowid;
  }
  update(id, row) {
    const keys = Object.keys(row);
    if (keys.some(k => !this.fields.includes(k))) throw Error('Campo desconhecido');
    this.db.prepare('UPDATE ' + this.table + ' SET ' + keys.map(k => k + ' = ?').join(',') + ' WHERE id = ?').run(...Object.values(row), id);
  }
  delete(id) {
    this.db.prepare('DELETE FROM ' + this.table + ' WHERE id = ?').run(id);
  }
}
export function openDatabase(path = process.env.DATABASE_PATH || 'data/raizes.sqlite') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; CREATE TABLE IF NOT EXISTS migrations (version INTEGER PRIMARY KEY)');
  for (const m of MIGRATIONS) {
    if (!db.prepare('SELECT version FROM migrations WHERE version = ?').get(m.version)) {
      db.exec('BEGIN');
      try {
        db.exec(readFileSync(new URL(m.file, import.meta.url), 'utf8'));
        db.prepare('INSERT INTO migrations VALUES (?)').run(m.version);
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    }
  }
  return db;
}
export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const result = fn(); db.exec('COMMIT'); return result; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}
export function seed(db) {
  transaction(db, () => {
    const units = new Repository(db, 'units'), products = new Repository(db, 'products');
    const customers = new Repository(db, 'customers'), users = new Repository(db, 'users');
    for (const u of UNITS) if (!units.find({ id: u.id }).length) units.insert({ id: u.id, name: u.name });
    for (const p of PRODUCTS) if (!products.find({ id: p.id }).length)
      products.insert({ id: p.id, name: p.name, category: p.category, price: Math.round(p.price * 100) });
    const insert = db.prepare('INSERT OR IGNORE INTO inventory VALUES (?, ?, ?)');
    for (const u of UNITS) for (const p of PRODUCTS) insert.run(u.id, p.id, 50);
    const demoPassword = process.env.DEMO_SEED_PASSWORD || 'Raizes@123';
    const now = new Date().toISOString();
    for (const demo of DEMO_USERS) {
      if (users.find({ email: demo.email }).length) continue;
      const customerId = demo.role === 'CLIENTE'
        ? Number(customers.insert({ consent: 1, points: 0, consent_at: now }))
        : null;
      users.insert({
        name: demo.name,
        email: demo.email,
        password_hash: hashPassword(demoPassword),
        role: demo.role,
        customer_id: customerId,
        created_at: now,
      });
    }
  });
}
