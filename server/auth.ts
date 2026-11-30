/** Staff logins: phone + password, a session cookie, and role checks. */
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { get, run } from './db';
import { bad } from './util';

export type Role = 'owner' | 'staff' | 'rider';
export interface User {
  id: number;
  name: string;
  phone: string;
  role: Role;
}

const COOKIE = 'ep_session';
const DAYS = 30;

export function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

export function checkPassword(pw: string, stored: string) {
  const [, saltHex, keyHex] = stored.split('$');
  if (!saltHex || !keyHex) return false;
  const key = scryptSync(pw, Buffer.from(saltHex, 'hex'), 64);
  return timingSafeEqual(key, Buffer.from(keyHex, 'hex'));
}

export function validatePassword(pw: string) {
  if (pw.length < 8) bad('Use at least 8 characters for the password.');
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export function startSession(c: Context, userId: number) {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + DAYS * 86_400_000);
  run(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)`, sha(token), userId, expires.toISOString());
  run(`DELETE FROM sessions WHERE expires_at < ?`, new Date().toISOString());
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires,
  });
}

export function endSession(c: Context) {
  const token = getCookie(c, COOKIE);
  if (token) run(`DELETE FROM sessions WHERE token_hash = ?`, sha(token));
  deleteCookie(c, COOKIE, { path: '/' });
}

export function currentUser(c: Context): User | null {
  const token = getCookie(c, COOKIE);
  if (!token) return null;
  return (
    get<User>(
      `SELECT u.id, u.name, u.phone, u.role FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`,
      sha(token),
      new Date().toISOString()
    ) ?? null
  );
}

declare module 'hono' {
  interface ContextVariableMap {
    user: User;
  }
}

/**
 * Requires a signed-in user with one of the roles. Changes (anything but GET) must also
 * carry the X-EP-Admin header, which other websites can't add, so they can't act as you.
 */
export const requireRole =
  (...roles: Role[]): MiddlewareHandler =>
  async (c, next) => {
    const user = currentUser(c);
    if (!user) bad('Please sign in again.', 401);
    if (!roles.includes(user.role)) bad('Your account can’t open this page.', 403);
    if (c.req.method !== 'GET' && c.req.header('x-ep-admin') !== '1') bad('Request blocked.', 403);
    c.set('user', user);
    await next();
  };
