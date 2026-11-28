import {readFile, writeFile, mkdir, chmod, rename} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {OAuth2Client} from 'google-auth-library';

export const directory = fileURLToPath(new URL('../../.local/search-console/', import.meta.url));
export const scope = 'https://www.googleapis.com/auth/webmasters.readonly';
export const site = 'sc-domain:maskarad-teatr.ru';
export async function savePrivate(name, value) {
  await mkdir(directory, {recursive:true, mode:0o700});
  await chmod(directory, 0o700);
  const path = `${directory}${name}`;
  await writeFile(`${path}.tmp`, JSON.stringify(value), {mode:0o600});
  await chmod(`${path}.tmp`, 0o600);
  await rename(`${path}.tmp`, path);
}
export async function makeClient(redirectUri) {
  const config = JSON.parse(await readFile(`${directory}client.json`, 'utf8'));
  const c = config.installed;
  if (!c?.client_id || !c?.client_secret) throw new Error('Desktop OAuth client.json required');
  return new OAuth2Client({clientId:c.client_id, clientSecret:c.client_secret, redirectUri});
}
export async function authenticatedClient() {
  const client = await makeClient();
  client.setCredentials(JSON.parse(await readFile(`${directory}tokens.json`, 'utf8')));
  // Persist refreshed credentials without emitting secrets in stdout/stderr.
  client.on('tokens', tokens => {
    const next = {...client.credentials, ...tokens};
    savePrivate('tokens.json', next).catch(() => {});
  });
  return client;
}
export async function readApi(path, data) {
  const client = await authenticatedClient();
  const url = path === 'inspect'
    ? 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect'
    : `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}${path}`;
  const response = await client.request({url, method:data ? 'POST' : 'GET', data, timeout:30000});
  return response.data;
}
export function validateInspectionUrl(value) {
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
      !(url.hostname === 'maskarad-teatr.ru' || url.hostname.endsWith('.maskarad-teatr.ru'))) {
    throw new Error('Only maskarad-teatr.ru URLs are allowed');
  }
  return url.href;
}
