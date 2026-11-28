import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {z} from 'zod';
import {readApi, site, validateInspectionUrl} from './client.mjs';

const server = new McpServer({name:'maskarad-search-console', version:'1.0.0'});
const annotations = {readOnlyHint:true, destructiveHint:false, idempotentHint:true, openWorldHint:true};
const result = data => ({content:[{type:'text',text:JSON.stringify(data)}]});
function tool(name, description, inputSchema, action) {
  server.registerTool(name, {description, inputSchema, annotations}, async args => {
    try {return result(await action(args));}
    catch (error) {
      const status = error.response?.status;
      const oauthError = error.response?.data?.error;
      if (oauthError === 'invalid_grant') {
        return {isError:true, content:[{type:'text', text:
          'Search Console authorization expired or was revoked (invalid_grant). Run node scripts/search-console/auth.mjs to renew the existing read-only connection. No credentials were logged.'}]};
      }
      return {isError:true, content:[{type:'text',text:status
        ? `Google Search Console API error ${status}; check authorization and API configuration.`
        : 'Request failed. Check input, connection and local authorization. No credentials were logged.'}]};
    }
  });
}
tool('get_site', 'Read access to sc-domain:maskarad-teatr.ru only.', {}, () => readApi(''));
tool('list_sitemaps', 'Read submitted sitemaps for maskarad-teatr.ru.', {}, () => readApi('/sitemaps'));
tool('query_analytics', 'Read search analytics. Dates use Search Console Pacific time; anonymized queries may be omitted.', {
  startDate:z.string().date(), endDate:z.string().date(),
  dimensions:z.array(z.enum(['date','query','page','country','device','searchAppearance'])).max(6).default([]),
  type:z.enum(['web','image','video','news','discover','googleNews']).default('web'),
  rowLimit:z.number().int().min(1).max(25000).default(1000),
  startRow:z.number().int().min(0).default(0)
}, args => {
  if (args.startDate > args.endDate) throw new Error('Invalid date range');
  return readApi('/searchAnalytics/query', args);
});
tool('inspect_url', 'Read Google indexed URL status for maskarad-teatr.ru. Does not request indexing or run a live test.', {
  url:z.string().url()
}, ({url}) => readApi('inspect', {inspectionUrl:validateInspectionUrl(url),siteUrl:site,languageCode:'ru-RU'}));
await server.connect(new StdioServerTransport());
