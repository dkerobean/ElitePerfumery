/**
 * Add a dashboard login, or reset someone's password.
 *
 *   pnpm admin:user --name "Ama Mensah" --phone 0241234567 --role owner --password "a long password"
 *
 * Roles: owner (everything), staff (orders, products, customers), rider (their deliveries only).
 * If the phone number already has an account, its password (and name/role, if given) are updated.
 */
import { parseArgs } from 'node:util';
import { hashPassword } from './auth';
import { get, run } from './db';
import { normalizePhone } from './util';

const { values } = parseArgs({
  options: { name: { type: 'string' }, phone: { type: 'string' }, role: { type: 'string' }, password: { type: 'string' } },
});

const phone = normalizePhone(values.phone ?? '');
const role = values.role ?? 'owner';
const password = values.password ?? '';
if (!phone) throw new Error('Give a valid Ghana phone number with --phone');
if (!['owner', 'staff', 'rider'].includes(role)) throw new Error('--role must be owner, staff or rider');
if (password.length < 8) throw new Error('--password must be at least 8 characters');

const existing = get<{ id: number }>(`SELECT id FROM users WHERE phone = ?`, phone);
if (existing) {
  run(`UPDATE users SET password_hash = ?, active = 1 WHERE id = ?`, hashPassword(password), existing.id);
  if (values.name) run(`UPDATE users SET name = ? WHERE id = ?`, values.name, existing.id);
  if (values.role) run(`UPDATE users SET role = ? WHERE id = ?`, role, existing.id);
  run(`DELETE FROM sessions WHERE user_id = ?`, existing.id);
  console.log(`Updated the login for ${phone}.`);
} else {
  if (!values.name) throw new Error('Give their name with --name');
  run(`INSERT INTO users (name, phone, role, password_hash) VALUES (?, ?, ?, ?)`, values.name, phone, role, hashPassword(password));
  console.log(`Created a ${role} login for ${values.name} (${phone}).`);
}
