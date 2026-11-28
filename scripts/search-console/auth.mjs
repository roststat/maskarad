import http from 'node:http';
import {randomBytes, timingSafeEqual} from 'node:crypto';
import {makeClient, savePrivate, scope, directory} from './client.mjs';

const state = randomBytes(32).toString('hex');
let client, verifier, finished = false;
const server = http.createServer(async (req,res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname !== '/callback') {res.writeHead(404).end(); return;}
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type','text/plain; charset=utf-8');
  const received = Buffer.from(url.searchParams.get('state') || '');
  const expected = Buffer.from(state);
  if (finished || received.length !== expected.length || !timingSafeEqual(received, expected)) {
    res.writeHead(400).end('Invalid OAuth state'); return;
  }
  if (url.searchParams.has('error')) {
    res.writeHead(400).end('Google authorization declined');
    server.close(); clearTimeout(timer); return;
  }
  const code = url.searchParams.get('code');
  if (!code) {res.writeHead(400).end('Missing authorization code');return;}
  finished = true;
  try {
    const {tokens} = await client.getToken({code, codeVerifier:verifier});
    if (!tokens.access_token || !tokens.refresh_token) throw new Error('Refresh token required');
    const info = await client.getTokenInfo(tokens.access_token);
    if (info.scopes.length !== 1 || info.scopes[0] !== scope) throw new Error('Unexpected scopes');
    await savePrivate('tokens.json', tokens);
    res.end('Search Console connected. You may close this tab.');
    console.log('AUTH_OK: read-only Google Search Console authorization saved locally.');
  } catch {
    res.writeHead(500).end('Authorization failed. Restart local auth and try again.');
    console.error('AUTH_FAILED: credentials were not printed.');
    process.exitCode = 1;
  } finally {server.close(); clearTimeout(timer);}
});
server.listen(0, '127.0.0.1', async () => {
  try {
    const redirect = `http://127.0.0.1:${server.address().port}/callback`;
    client = await makeClient(redirect);
    const pkce = await client.generateCodeVerifierAsync(); verifier = pkce.codeVerifier;
    const authUrl = client.generateAuthUrl({scope:[scope], access_type:'offline', prompt:'consent',
      state, code_challenge:pkce.codeChallenge, code_challenge_method:'S256',
      include_granted_scopes:false});
    await savePrivate('auth-url.json', {url:authUrl});
    console.log(`AUTH_READY: ${directory}auth-url.json (expires in 10 minutes)`);
  } catch {
    console.error('AUTH_SETUP_FAILED: check private client.json.');
    server.close(); clearTimeout(timer); process.exitCode = 1;
  }
});
const timer = setTimeout(() => {server.close(); console.error('AUTH_TIMEOUT');}, 600000);
