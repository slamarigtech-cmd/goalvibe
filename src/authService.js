'use strict';

const crypto = require('crypto');
const sharedCache = require('./sharedCache');

const USERS_KEY = 'goalvibe:auth:users:v1';
const TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

function base64url(value) {
  return Buffer.from(value).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function fromBase64url(value) {
  return Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.pbkdf2Sync(password, salt, 120000, 32, 'sha256').toString('hex');
  return `pbkdf2$${salt}$${hash}`;
}

function verifyPassword(password, encoded) {
  const [, salt, expected] = String(encoded || '').split('$');
  if (!salt || !expected) return false;
  const actual = crypto.pbkdf2Sync(password, salt, 120000, 32, 'sha256').toString('hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}

function createToken(payload, secret, expiresInSeconds = TOKEN_TTL_SECONDS) {
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64url(JSON.stringify({
    ...payload,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
  }));
  const signature = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

function verifyToken(token, secret) {
  const [header, body, signature] = String(token || '').split('.');
  if (!header || !body || !signature) throw new Error('Invalid API token.');
  const expected = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new Error('Invalid API token.');
  const payload = JSON.parse(fromBase64url(body).toString('utf8'));
  if (!payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) throw new Error('API token has expired.');
  return payload;
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function createAuthService({ secret, loadUsers, saveUsers } = {}) {
  const signingSecret = secret || process.env.AUTH_SECRET || crypto.randomBytes(48).toString('hex');
  const load = loadUsers || (() => sharedCache.get(USERS_KEY));
  const save = saveUsers || ((users) => sharedCache.set(USERS_KEY, users, 86400 * 365, 86400 * 365));

  async function getUsers() {
    const users = await load();
    return users && typeof users === 'object' ? users : {};
  }

  async function register({ email, password }) {
    const normalizedEmail = normalizeEmail(email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) throw Object.assign(new Error('A valid email is required.'), { code: 'INVALID_EMAIL' });
    if (typeof password !== 'string' || password.length < 8) throw Object.assign(new Error('Password must be at least 8 characters.'), { code: 'INVALID_PASSWORD' });
    const users = await getUsers();
    if (users[normalizedEmail]) throw Object.assign(new Error('An account with this email already exists.'), { code: 'USER_EXISTS' });
    const user = {
      id: crypto.randomUUID(),
      email: normalizedEmail,
      passwordHash: hashPassword(password),
      role: 'user',
      createdAt: new Date().toISOString(),
    };
    users[normalizedEmail] = user;
    await save(users);
    return { user: { id: user.id, email: user.email, role: user.role }, token: createToken({ sub: user.id, email: user.email, role: user.role, type: 'api' }, signingSecret) };
  }

  async function login({ email, password }) {
    const normalizedEmail = normalizeEmail(email);
    const user = (await getUsers())[normalizedEmail];
    if (!user || !verifyPassword(password, user.passwordHash)) throw Object.assign(new Error('Invalid email or password.'), { code: 'INVALID_CREDENTIALS' });
    return { user: { id: user.id, email: user.email, role: user.role }, token: createToken({ sub: user.id, email: user.email, role: user.role, type: 'api' }, signingSecret) };
  }

  function adminLogin({ email, password }) {
    const adminEmail = normalizeEmail(process.env.ADMIN_EMAIL);
    const configuredHash = process.env.ADMIN_PASSWORD_HASH;
    const configuredPassword = process.env.ADMIN_PASSWORD;
    if (!adminEmail || (!configuredHash && !configuredPassword)) throw Object.assign(new Error('Admin credentials are not configured.'), { code: 'ADMIN_NOT_CONFIGURED' });
    if (normalizeEmail(email) !== adminEmail) throw Object.assign(new Error('Invalid admin credentials.'), { code: 'INVALID_CREDENTIALS' });
    const valid = configuredHash ? verifyPassword(password, configuredHash) : password === configuredPassword;
    if (!valid) throw Object.assign(new Error('Invalid admin credentials.'), { code: 'INVALID_CREDENTIALS' });
    return { user: { email: adminEmail, role: 'admin' }, token: createToken({ sub: 'admin', email: adminEmail, role: 'admin', type: 'api' }, signingSecret) };
  }

  function authenticate(token) {
    const payload = verifyToken(token, signingSecret);
    if (payload.type !== 'api') throw new Error('Invalid API token.');
    return payload;
  }

  return { register, login, adminLogin, authenticate, createToken: (payload) => createToken(payload, signingSecret), verifyToken: (token) => verifyToken(token, signingSecret) };
}

module.exports = {
  createAuthService,
  hashPassword,
  verifyPassword,
  createToken,
  verifyToken,
};
