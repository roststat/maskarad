import assert from 'node:assert/strict';
import {writeFile,stat} from 'node:fs/promises';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {fileURLToPath} from 'node:url';
import {authenticatedClient, directory, scope, validateInspectionUrl} from './client.mjs';

async function main() {
for (const url of ['https://evil.com/','https://maskarad-teatr.ru.evil.com/',
  'https://evilmaskarad-teatr.ru/','file:///etc/passwd','https://user:password@maskarad-teatr.ru/']) {
  assert.throws(() => validateInspectionUrl(url));
}
const auth = await authenticatedClient();
const {token} = await auth.getAccessToken();
const tokenInfo = await auth.getTokenInfo(token);
assert.deepEqual(tokenInfo.scopes,[scope]);
for (const name of ['client.json','tokens.json']) assert.equal((await stat(`${directory}${name}`)).mode & 0o777,0o600);
assert.equal((await stat(directory)).mode & 0o777,0o700);
const client = new Client({name:'maskarad-api-verification',version:'1.0.0'});
try {
  await client.connect(new StdioClientTransport({command:process.execPath,
    args:[fileURLToPath(new URL('./server.mjs',import.meta.url))]}));
  const {tools} = await client.listTools();
  assert.equal(tools.length,4);
  assert.ok(tools.every(t=>t.annotations.readOnlyHint));
  async function call(name,args={}) {
    const result = await client.callTool({name,arguments:args});
    assert.ok(!result.isError, `${name}: ${result.content?.[0]?.text}`);
    return JSON.parse(result.content[0].text);
  }
  const site = await call('get_site');
  assert.equal(site.siteUrl,'sc-domain:maskarad-teatr.ru');
  const sitemaps = await call('list_sitemaps');
  const analytics = await call('query_analytics', {startDate:'2026-10-13',endDate:'2026-10-30',rowLimit:1});
  const inspection = await call('inspect_url',{url:'https://maskarad-teatr.ru/'});
  const report = {checkedAt:new Date().toISOString(),site,scope:tokenInfo.scopes,
    mcpTools:tools.map(t=>t.name),privatePermissions:'0700 directory / 0600 credentials',domainValidation:'passed',
    analytics:{startDate:'2026-10-13',endDate:'2026-10-30',result:analytics},
    sitemaps,inspection};
  const reportPath = process.argv[2]
    ? new URL(process.argv[2], `file://${process.cwd()}/`)
    : new URL('../../development-docs/reports/083-search-console-api-verification.json',import.meta.url);
  await writeFile(reportPath,JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
} finally {await client.close();}
}
main().catch(() => {
  console.error('VERIFY_FAILED: check local authorization, Google API settings and connection. Credentials were not logged.');
  process.exitCode = 1;
});
