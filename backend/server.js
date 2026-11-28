const express = require('express');
const pool = require('./db');

const app = express();
const path = require('node:path');
const allowedOrigins = new Set((process.env.CLIENT_ORIGINS || 'https://localhost,http://localhost:8100').split(',').map((origin) => origin.trim()));

app.use('/api', (request, response, next) => {
  const origin = request.get('origin');
  if (origin && allowedOrigins.has(origin)) {
    response.set('Access-Control-Allow-Origin', origin);
    response.vary('Origin');
    response.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    response.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  }
  if (request.method === 'OPTIONS') return response.sendStatus(204);
  response.set('Cache-Control', 'no-store');
  next();
});
app.use(express.json({ limit: '64kb' }));
app.use('/api', require('./auth').router);
const lanMode = process.argv.includes('--lan');
const interfaces = Object.entries(require('node:os').networkInterfaces());
const physical = interfaces.filter(([name]) => /wi.?fi|wlan|ethernet/i.test(name) && !/virtual|vpn|vethernet/i.test(name));
physical.sort(([name]) => /wi.?fi|wlan/i.test(name) ? -1 : 1);
const lanAddress = physical.flatMap(([, addresses]) => addresses).find(({ family, internal, address }) =>
  family === 'IPv4' && !internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address),
)?.address;
if (lanMode && !lanAddress) throw new Error('No private Wi-Fi or Ethernet address found. Set HOST and DISCOVERY in backend/.env.');
const host = lanMode ? lanAddress : process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);

app.get('/api/health', async (_request, response) => {
  try {
    const [[server]] = await pool.query({ sql: 'SELECT identity FROM server_identity WHERE id = 1', timeout: 5000 });
    response.json({ status: 'ok', database: 'connected', service: 'BorrowDesk', server_id: server.identity });
  } catch (error) {
    console.error('Database health check failed:', error.code || error.name);
    response.status(503).json({ status: 'unavailable', database: 'unavailable' });
  }
});

app.use('/api', require('./equipment'));
app.use('/api', (_request, response) => response.status(404).json({ error: 'API route not found.' }));
const web = path.join(__dirname, '..', 'www');
app.use(express.static(web));
app.get('/{*path}', (_request, response) => response.sendFile(path.join(web, 'index.html')));

app.use((error, _request, response, _next) => {
  if (error.code === 'ER_DUP_ENTRY') return response.status(409).json({ error: 'That record already exists.' });
  if (error.status >= 400 && error.status < 500) return response.status(error.status).json({ error: error.publicMessage || 'Invalid request.' });
  console.error(error.code || error.name);
  response.status(500).json({ error: 'Server error.' });
});

const tlsName = process.env.TLS_HOSTNAME || '';
const tlsConfigured = !!(tlsName && process.env.TLS_CERT_FILE && process.env.TLS_KEY_FILE);
const listen = (address, ready) => {
  if (!tlsConfigured) return app.listen(port, address, ready);
  const { readFileSync } = require('node:fs');
  const options = { cert: readFileSync(process.env.TLS_CERT_FILE), key: readFileSync(process.env.TLS_KEY_FILE) };
  return require('node:https').createServer(options, app).listen(port, address, ready);
};

listen(host, () => {
  if ((lanMode || process.env.DISCOVERY === 'true') && !['localhost', '127.0.0.1', '::1'].includes(host)) {
    const { Bonjour } = require('bonjour-service');
    const bonjour = new Bonjour({}, (error) => console.error('BorrowDesk discovery:', error.code || error.message));
    const address = require('node:net').isIPv4(host) && host !== '0.0.0.0' ? host : '';
    const service = bonjour.publish({ name: 'BorrowDesk', type: 'borrowdesk', port, disableIPv6: true, txt: { address, tlsName: tlsConfigured ? tlsName : '' } });
    service.on('error', (error) => console.error('BorrowDesk discovery:', error.code || error.message));
  }
  console.log(`BorrowDesk API listening at ${tlsConfigured ? 'https' : 'http'}://${host}:${port}`);
});

if (lanMode) {
  app.listen(port, '127.0.0.1', () => console.log(`BorrowDesk browser at http://127.0.0.1:${port}`));
}
