// Ask for a Duplicate Check without a wallet. This Vercel function holds one testnet key (RELAY_KEY) and sends
// the same check(repo, slug, target, summary) a wallet would, paying the fee itself. It decides nothing: the
// GenLayer round reads GitHub and rules exactly as it does for anyone. The answer is the transaction hash.
//
//   POST /api/check  {repo, slug, target, summary}   (text/plain, so the browser sends no preflight)
//   GET  /api/check                                  the relay's address and how many checks its balance still pays for
import { formatEther } from 'ethers';
import { client, fees, reader } from '../scripts/net.mjs';
import DEP from '../deployment.json' with { type: 'json' };

const REPOS = ['verified-ethereum', 'pq-evm-blueprints', 'keccak-proving', 'post-quantum-signatures', 'pq-ratchets'];
const PER_IP = 4, WINDOW = 3600e3, FLOOR = 50_000_000_000_000_000n; // 4 an hour from one address; stop below 0.05 GEN
const seen = new Map();
const gl = process.env.RELAY_KEY ? client(process.env.RELAY_KEY) : null;

function invalid(b) {
  if (!b || typeof b !== 'object') return 'send JSON';
  if (!REPOS.includes(b.repo)) return 'repo: one of ' + REPOS.join(', ');
  if (!/^[a-z0-9][a-z0-9-]{2,79}$/.test(String(b.slug || ''))) return 'slug: 3 to 80 characters of a-z, 0-9 and -';
  if (!/^[A-Za-z0-9][A-Za-z0-9 ._:/#()-]{2,99}$/.test(String(b.target || ''))) return 'target: 3 to 100 characters, a node id or file::function';
  const s = String(b.summary || '').trim().replace(/\s+/g, ' ');
  if (s.length < 40 || s.length > 1200) return 'summary: 40 to 1200 characters';
  return null;
}
function allowed(ip) {
  const now = Date.now(), hits = (seen.get(ip) || []).filter((t) => now - t < WINDOW);
  if (hits.length >= PER_IP) return false;
  hits.push(now); seen.set(ip, hits); return true;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!gl) return res.status(503).json({ error: 'the relay has no key' });
  const bal = await gl.getBalance({ address: gl.account.address });
  if (req.method === 'GET') return res.json({ relay: gl.account.address, balance: formatEther(bal), contract: DEP.address });
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST or GET' });
  let b = req.body;
  try { if (typeof b === 'string') b = JSON.parse(b); } catch { b = null; }
  const bad = invalid(b);
  if (bad) return res.status(400).json({ error: bad });
  if (bal < FLOOR) return res.status(503).json({ error: 'the free relay is out of test GEN for now; ask with your own wallet' });
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (!allowed(ip)) return res.status(429).json({ error: 'four free checks an hour from one address; ask with your own wallet, or wait' });
  try {
    const args = [b.repo, String(b.slug), String(b.target).trim(), String(b.summary).trim()];
    const hash = await gl.writeContract({ address: DEP.address, functionName: 'check', args, value: 0n, fees: await fees(gl) });
    return res.json({ hash, relay: gl.account.address });
  } catch (e) {
    return res.status(502).json({ error: String(e?.shortMessage || e?.message || e).slice(0, 200) });
  }
}
