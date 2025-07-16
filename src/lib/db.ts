
import sqlite3 from 'sqlite3';
import { open, type Database } from 'sqlite';
import type { Account } from '@/types';

let db: Database<sqlite3.Database, sqlite3.Statement> | null = null;

async function getDb() {
  if (!db) {
    db = await open({
      filename: './db.sqlite',
      driver: sqlite3.Database,
    });
  }
  return db;
}

export async function initDb() {
  const db = await getDb();
  await db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      full_name TEXT,
      status TEXT NOT NULL,
      access_token TEXT,
      refresh_token TEXT,
      user_info TEXT,
      balance REAL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  // Auto-migrate: add user_info and balance columns if missing
  const pragma = await db.all(`PRAGMA table_info(accounts)`);
  const hasUserInfo = pragma.some(col => col.name === 'user_info');
  if (!hasUserInfo) {
    await db.exec(`ALTER TABLE accounts ADD COLUMN user_info TEXT`);
  }
  const hasBalance = pragma.some(col => col.name === 'balance');
  if (!hasBalance) {
    await db.exec(`ALTER TABLE accounts ADD COLUMN balance REAL DEFAULT 0`);
  }
}

export async function addAccount(
  data: Omit<Account, 'id' | 'created_at'>
): Promise<Account> {
  const db = await getDb();
  const result = await db.run(
    'INSERT INTO accounts (email, password, full_name, status) VALUES (?, ?, ?, ?)',
    data.email,
    data.password,
    data.full_name,
    data.status
  );
  
  const newAccount = await db.get<Account>('SELECT * FROM accounts WHERE id = ?', result.lastID);
  if (!newAccount) {
    throw new Error('Failed to create or retrieve account.');
  }
  return newAccount;
}

export async function updateAccount(
  id: number,
  data: Partial<Account>
): Promise<void> {
  const db = await getDb();
  const fields = Object.keys(data).filter(k => k !== 'id');
  const values = Object.values(data).filter((v, i) => Object.keys(data)[i] !== 'id');

  if (fields.length === 0) return;

  const setClause = fields.map(field => `${field} = ?`).join(', ');
  
  await db.run(
    `UPDATE accounts SET ${setClause} WHERE id = ?`,
    ...values,
    id
  );
}

export async function getVerifiedAccounts(): Promise<Account[]> {
  const db = await getDb();
  return db.all<Account[]>('SELECT id, email, full_name, status, created_at FROM accounts ORDER BY created_at DESC');
}

export async function getAccountLoginDetails(id: number): Promise<Account | null> {
  const db = await getDb();
  const account = await db.get<Account>(
    'SELECT * FROM accounts WHERE id = ?',
    id
  );
  return account || null;
}
