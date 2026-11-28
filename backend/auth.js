const { randomBytes, scryptSync, createHash, timingSafeEqual } = require('node:crypto');
const express = require('express');
const pool = require('./db');
const router = express.Router();

const digest = (value) => createHash('sha256').update(value).digest('hex');

function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}

function matches(password, stored) {
  return timingSafeEqual(Buffer.from(stored), Buffer.from(passwordHash(password, stored.split(':')[0])));
}

function validPassword(password) {
  return typeof password === 'string' && password.length >= 8 && password.length <= 128;
}

async function issueSession(database, userId, kind = 'regular') {
  const token = randomBytes(32).toString('hex');
  await database.execute('INSERT INTO sessions (token_hash, user_id, expires_at, kind) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL ? HOUR, ?)', [digest(token), userId, kind === 'biometric' ? 720 : 8, kind]);
  return token;
}

async function authenticate(request, response, next) {
  const token = /^Bearer ([a-f0-9]{64})$/.exec(request.get('authorization') || '')?.[1];
  if (!token) return response.status(401).json({ error: 'Sign in required.' });
  request.tokenHash = digest(token);
  const [[user]] = await pool.execute(
    'SELECT u.id, u.email, u.display_name, u.profile_photo_path, u.phone, u.share_phone, s.kind FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP()',
    [request.tokenHash],
  );
  if (!user) return response.status(401).json({ error: 'Session expired. Sign in again.' });
  const { kind, ...profile } = user;
  const unlock = request.method === 'POST' && request.path === '/biometric-unlock';
  const logout = request.method === 'POST' && request.path === '/logout';
  if (!logout && (unlock ? kind !== 'biometric' : kind !== 'regular')) {
    return response.status(401).json({ error: 'This session cannot be used for this action.' });
  }
  request.user = profile;
  next();
}

router.post('/register', async (request, response) => {
  const email = String(request.body?.email || '').trim().toLowerCase();
  const name = String(request.body?.display_name || '').trim();
  const password = request.body?.password;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !name || name.length > 100 || !validPassword(password)) {
    return response.status(400).json({ error: 'Enter a valid email, name and an 8 to 128 character password.' });
  }
  await pool.execute('INSERT INTO users (email, display_name, password_hash) VALUES (?, ?, ?)', [email, name, passwordHash(password)]);
  response.status(201).json({ status: 'registered' });
});

router.post('/login', async (request, response) => {
  const email = String(request.body?.email || '').trim().toLowerCase();
  const password = request.body?.password;
  const [[user]] = await pool.execute('SELECT id, password_hash FROM users WHERE email = ?', [email]);
  if (!validPassword(password) || !user || !matches(password, user.password_hash)) {
    return response.status(401).json({ error: 'Invalid email or password.' });
  }
  response.json({ token: await issueSession(pool, user.id) });
});

router.post('/biometric-session', authenticate, async (request, response) => {
  const password = request.body?.password;
  const [[user]] = await pool.execute('SELECT password_hash FROM users WHERE id = ?', [request.user.id]);
  if (!validPassword(password) || !matches(password, user.password_hash)) {
    return response.status(403).json({ error: 'Enter your current password to enable fingerprint sign-in.' });
  }
  response.json({ token: await issueSession(pool, request.user.id, 'biometric') });
});

router.post('/biometric-unlock', authenticate, async (request, response) => {
  response.json({ token: await issueSession(pool, request.user.id) });
});

router.post('/logout', authenticate, async (request, response) => {
  await pool.execute('DELETE FROM sessions WHERE token_hash = ?', [request.tokenHash]);
  response.sendStatus(204);
});

router.get('/profile', authenticate, (request, response) => response.json(request.user));

router.patch('/profile', authenticate, async (request, response) => {
  const name = String(request.body?.display_name || '').trim();
  if (!name || name.length > 100) return response.status(400).json({ error: 'Enter a name of up to 100 characters.' });
  const phone = request.body.phone === undefined ? request.user.phone : String(request.body.phone || '').trim();
  const share = request.body.share_phone === undefined ? !!request.user.share_phone : request.body.share_phone === true;
  if (phone && !/^\+?[0-9][0-9 ()-]{6,20}$/.test(phone)) return response.status(400).json({ error: 'Enter a valid phone number.' });
  if (share && !phone) return response.status(400).json({ error: 'Enter a phone number before sharing it.' });
  await pool.execute('UPDATE users SET display_name = ?, phone = ?, share_phone = ? WHERE id = ?', [name, phone || null, share, request.user.id]);
  response.json({ ...request.user, display_name: name, phone: phone || null, share_phone: share });
});

router.post('/password', authenticate, async (request, response) => {
  const { current_password, password } = request.body || {};
  if (!validPassword(password) || !validPassword(current_password)) {
    return response.status(400).json({ error: 'Enter passwords between 8 and 128 characters.' });
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[user]] = await connection.execute('SELECT password_hash FROM users WHERE id = ? FOR UPDATE', [request.user.id]);
    if (!matches(current_password, user.password_hash)) {
      await connection.rollback();
      return response.status(403).json({ error: 'Current password is incorrect.' });
    }
    await connection.execute('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash(password), request.user.id]);
    await connection.execute('DELETE FROM sessions WHERE user_id = ?', [request.user.id]);
    const token = await issueSession(connection, request.user.id);
    await connection.commit();
    response.json({ token });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
});

module.exports = { router, authenticate, digest };
