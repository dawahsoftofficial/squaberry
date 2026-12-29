import { driveKeyUser } from '@/lib/drive-keys';
import { callTool, INSTRUCTIONS, TOOLS } from '@/lib/drive-mcp';
import { linkBusy } from '@/lib/task-links';

// POST /api/drive/mcp: Claude's read-only connection to the drive, a small MCP server over HTTP with the
// person's own key as a bearer token (lib/drive-keys.ts). No sessions and no streams. It speaks both kinds
// of MCP: the 2026-07-28 revision, where every request stands alone and names its version, and the earlier
// ones, which open with `initialize`.

const MODERN = '2026-07-28';
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26'];
const server = { name: 'squaberry-drive', title: 'Squaberry Drive', version: '1.0.0' };
const meta = 'io.modelcontextprotocol/';

type Message = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: Record<string, unknown> };

const reply = (body: unknown, status = 200, extra: Record<string, string> = {}) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...extra } });
const error = (id: unknown, status: number, code: number, message: string, data?: unknown) =>
  reply({ jsonrpc: '2.0', ...(id === undefined ? {} : { id }), error: { code, message, ...(data ? { data } : {}) } }, status);
const notAllowed = () => new Response(null, { status: 405, headers: { Allow: 'POST' } });

export const GET = notAllowed;
export const DELETE = notAllowed;

export async function POST(request: Request) {
  // Claude Code sends no Origin; a web page would, and has no business here.
  const origin = request.headers.get('origin');
  if (origin) return error(undefined, 403, -32600, 'Requests from web pages aren’t accepted.');
  const key = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1] ?? '';
  const userId = await driveKeyUser(key);
  if (userId === null) return reply({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'This drive key isn’t valid any more. Make a new one in the admin: Drive, Connect Claude.' } }, 401, { 'WWW-Authenticate': 'Bearer' });
  if (linkBusy(`drive-key:${userId}`, 2000)) return error(undefined, 429, -32000, 'That’s a lot of requests this hour. Try again a little later.');

  const text = await request.text();
  let message: Message;
  try {
    message = text.length <= 100_000 ? JSON.parse(text) : null;
  } catch {
    return error(null, 400, -32700, 'That isn’t JSON.');
  }
  if (!message || typeof message !== 'object' || Array.isArray(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') return error(null, 400, -32600, 'Send one JSON-RPC request at a time.');
  const { id, method } = message;
  const params = message.params && typeof message.params === 'object' ? message.params : {};
  if (id === undefined) return new Response(null, { status: 202 }); // a notification needs no answer
  if (typeof id !== 'string' && typeof id !== 'number') return error(null, 400, -32600, 'The id must be text or a number.');

  const inBody = (params._meta as Record<string, unknown> | undefined)?.[`${meta}protocolVersion`];
  const version = request.headers.get('mcp-protocol-version') ?? inBody;
  if (version !== undefined && version !== MODERN && !LEGACY.includes(String(version)) && method !== 'initialize') {
    return error(id, 400, -32022, 'Unsupported protocol version', { supported: [MODERN, ...LEGACY], requested: version });
  }
  const modern = version === MODERN && method !== 'initialize';
  if (modern) {
    const wrong = inBody !== MODERN || request.headers.get('mcp-protocol-version') !== MODERN ? 'MCP-Protocol-Version'
      : request.headers.get('mcp-method') !== method ? 'Mcp-Method'
      : method === 'tools/call' && request.headers.get('mcp-name') !== params.name ? 'Mcp-Name' : null;
    if (wrong) return error(id, 400, -32020, `Header mismatch: ${wrong} doesn’t match the request.`);
  }
  const done = (result: Record<string, unknown>) => reply({ jsonrpc: '2.0', id, result: modern ? { resultType: 'complete', ...result } : result });
  const cache = modern ? { ttlMs: 300_000, cacheScope: 'private' } : {};

  switch (method) {
    case 'initialize': {
      const wanted = String(params.protocolVersion ?? '');
      return done({ protocolVersion: LEGACY.includes(wanted) ? wanted : LEGACY[0], capabilities: { tools: {} }, serverInfo: server, instructions: INSTRUCTIONS });
    }
    case 'server/discover':
      return done({ supportedVersions: [MODERN, ...LEGACY], capabilities: { tools: {} }, instructions: INSTRUCTIONS, ...cache, _meta: { [`${meta}serverInfo`]: server } });
    case 'ping':
      return done({});
    case 'tools/list':
      return done({ tools: TOOLS, ...cache });
    case 'tools/call': {
      try {
        const args = params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments) ? params.arguments as Record<string, unknown> : {};
        const result = await callTool(String(params.name ?? ''), args, userId);
        return result ? done(result) : error(id, modern ? 400 : 200, -32602, `Unknown tool: ${String(params.name ?? '').slice(0, 60)}`);
      } catch (problem) {
        console.error('Drive tool failed:', problem instanceof Error ? problem.message : problem);
        return done({ content: [{ type: 'text', text: 'The drive couldn’t be read just now. Try again in a moment.' }], isError: true });
      }
    }
    default:
      return error(id, modern ? 404 : 200, -32601, 'Method not found');
  }
}
