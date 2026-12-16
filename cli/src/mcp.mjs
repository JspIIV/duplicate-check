// ethpq-check as an MCP server on stdio: newline separated JSON-RPC 2.0, no SDK. stdout carries protocol only.
import { createInterface } from 'node:readline';
import { checkClaim, getRuling, rulingOfTx, brief, REPOS, KEY_ENV } from './ruling.mjs';

const repo = { type: 'string', enum: REPOS, description: 'ETHPQ track (MuncleUscles/<repo>). Default verified-ethereum.' };
const TOOLS = [
  { name: 'check_claim',
    description: 'Before opening an ETHPQ pull request, ask whether it repeats one already submitted. Returns a stored ruling for the slug if one fits (free), else asks GenLayer for a new one (a transaction paid by the ' + KEY_ENV + ' key; without it, returns NEEDS_SIGNER and the call to make). status is DUPLICATE (do not open the pull request), OVERLAPS (read the cited ones and say what is new) or NOVEL, with the matched pull requests.',
    inputSchema: { type: 'object', required: ['slug'], properties: {
      slug: { type: 'string', description: 'The submission slug, as in research/submissions/<slug>.json' },
      summary: { type: 'string', description: 'What the work proves, 40 to 1200 characters. Needed for a new check.' },
      target: { type: 'string', description: 'Node id or file::function the work is about. Needed for a new check.' },
      repo, fresh: { type: 'boolean', description: 'Ask again even if a ruling is stored.' },
      max_age_days: { type: 'number', description: 'Reuse a stored ruling up to this many days old. Default 14.' } } } },
  { name: 'get_ruling',
    description: 'Read a stored Duplicate Check ruling by slug (the newest) or by id. Free, no transaction.',
    inputSchema: { type: 'object', properties: { slug: { type: 'string' }, repo, id: { type: 'number' }, tx: { type: 'string', description: 'a check transaction hash: returns only the ruling that transaction stored itself' } } } },
];

async function call(name, a = {}) {
  if (name === 'check_claim') return checkClaim({ repo: a.repo, slug: a.slug, target: a.target, summary: a.summary, fresh: !!a.fresh, maxAgeDays: a.max_age_days ?? 14, log: (s) => process.stderr.write(`${s}\n`) });
  if (name === 'get_ruling' && a.tx) return rulingOfTx(a.tx);
  if (name === 'get_ruling') { const rec = await getRuling({ repo: a.repo, slug: a.slug, id: a.id }); return rec ? brief(rec, 'stored') : { status: 'NONE', message: 'no ruling stored for that slug' }; }
  throw new Error(`unknown tool ${name}`);
}

export function serve() {
  const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');
  const rl = createInterface({ input: process.stdin });
  rl.on('line', async (line) => {
    let msg;
    try { msg = JSON.parse(line); } catch { return; }
    const { id, method, params } = msg;
    if (id === undefined) return; // a notification
    try {
      if (method === 'initialize') return send({ jsonrpc: '2.0', id, result: { protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'ethpq-check', version: '0.1.0' } } });
      if (method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
      if (method === 'tools/list') return send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      if (method === 'tools/call') {
        try {
          const out = await call(params.name, params.arguments);
          return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out } });
        } catch (e) {
          return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: e.message }], isError: true } });
        }
      }
      send({ jsonrpc: '2.0', id, error: { code: -32601, message: `method not found: ${method}` } });
    } catch (e) { send({ jsonrpc: '2.0', id, error: { code: -32603, message: e.message } }); }
  });
}
