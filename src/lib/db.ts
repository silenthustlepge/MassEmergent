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
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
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
  return db.all<Account[]>('SELECT id, email, full_name, status, created_at FROM accounts WHERE status = ? ORDER BY created_at DESC', 'verified');
}

export async function getAccountLoginDetails(id: number): Promise<Pick<Account, 'access_token' | 'refresh_token'> | null> {
  const db = await getDb();
  const account = await db.get<{access_token: string, refresh_token: string}>(
    'SELECT access_token, refresh_token FROM accounts WHERE id = ?',
    id
  );
  return account || null;
}
