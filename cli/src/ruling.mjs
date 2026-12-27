// Duplicate Check: look a ruling up with free view calls, and ask for a new one only when none fits.
import { reader, signer, EXPLORER } from './net.mjs';
import { ownRuling } from './own.mjs';

export const CONTRACT = process.env.ETHPQ_CHECK_CONTRACT || '0xdbD26D7f83043cfD2b7c92d9Ed7e21140bF3078d';
export const PAGE = process.env.ETHPQ_CHECK_PAGE || 'https://jspiiv.github.io/duplicate-check/';
export const REPOS = ['verified-ethereum', 'keccak-proving', 'pq-evm-blueprints', 'post-quantum-signatures', 'pq-ratchets'];
export const KEY_ENV = 'ETHPQ_CHECK_KEY';
const SLUG = /^[a-z0-9][a-z0-9-]{2,79}$/;
const TARGET = /^[A-Za-z0-9][A-Za-z0-9 ._:/#()-]{2,99}$/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function normalise({ repo = 'verified-ethereum', slug, target, summary }) {
  repo = String(repo || '').trim().replace(/^MuncleUscles\//i, '');
  slug = String(slug || '').trim().toLowerCase();
  target = target == null ? '' : String(target).trim();
  summary = summary == null ? '' : String(summary).trim().replace(/\s+/g, ' ');
  if (!REPOS.includes(repo)) throw new Error(`repo must be one of: ${REPOS.join(', ')}`);
  if (!SLUG.test(slug)) throw new Error('slug: 3 to 80 characters of a-z, 0-9 and -');
  if (target && !TARGET.test(target)) throw new Error('target: 3 to 100 characters, a node id or file::function, no quotes');
  return { repo, slug, target, summary };
}

const view = async (fn, args) => JSON.parse(await reader().readContract({ address: CONTRACT, functionName: fn, args }));

export async function getRuling({ repo = 'verified-ethereum', slug, id }) {
  let rec;
  if (id != null) rec = await view('get_check', [Number(id)]);
  else { const r = normalise({ repo, slug }); rec = await view('latest_for', [r.repo, r.slug]); }
  return rec && rec.exists !== false ? rec : null;
}

// Wait for one transaction and return the ruling it stored itself, read from its own round output and get_check(id).
// Never falls back to latest_for: another check of the same slug may land while this one is still being watched.
export async function settle(hash, log = () => {}) {
  let name = '';
  for (let i = 0; i < 120; i++) {
    await sleep(6000);
    let tx = null;
    try { tx = await reader().getTransaction({ hash }); } catch {}
    name = String(tx?.statusName || '');
    if (['ACCEPTED', 'FINALIZED'].includes(name)) break;
    if (['UNDETERMINED', 'CANCELED', 'LEADER_TIMEOUT', 'VALIDATORS_TIMEOUT'].includes(name)) return { none: `the validators did not agree (${name})` };
    if (i % 5 === 4) log(`validators are reading GitHub ... ${name || 'waiting'}`);
  }
  if (!['ACCEPTED', 'FINALIZED'].includes(name)) return { none: 'no answer from the network yet', final: true, tx: hash };
  const receipt = await reader().request({ method: 'gen_getTransactionReceipt', params: [{ txID: hash }] });
  return ownRuling(receipt, (id) => view('get_check', [id]));
}

// The ruling a given transaction stored (for example one sent by the page's relay), or NONE with the reason.
export async function rulingOfTx(hash) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(String(hash))) throw new Error('tx: a 0x transaction hash');
  const receipt = await reader().request({ method: 'gen_getTransactionReceipt', params: [{ txID: hash }] });
  const out = await ownRuling(receipt, (id) => view('get_check', [id]));
  return out.ruling ? { ...brief(out.ruling, 'stored'), tx: hash } : { status: 'NONE', tx: hash, message: `no ruling stored by this transaction: ${out.none}` };
}

export function brief(rec, source) {
  return {
    status: rec.verdict, source, id: rec.id, repo: rec.repo, slug: rec.slug, target: rec.target,
    matched: rec.matched.map((m) => ({ n: m.n, label: m.label, state: m.state, title: m.title, url: `https://github.com/MuncleUscles/${rec.repo}/pull/${m.n}` })),
    compared: rec.candidates.length, cutoff: rec.cutoff, checked_at: rec.checked_at, submitter: rec.submitter,
    ruling_url: `${EXPLORER}/address/${CONTRACT}`,
  };
}

function pageLink(req) {
  const q = new URLSearchParams({ repo: req.repo, slug: req.slug, target: req.target, summary: req.summary });
  return `${PAGE}?${q}#check`;
}

// The whole flow. A stored ruling for this slug (and this target, when one is given) that is younger than maxAgeDays
// is returned with no transaction. Otherwise a new check is asked, paid by the key in ETHPQ_CHECK_KEY; with no key,
// nothing is sent and the transaction the user must send is returned instead.
export async function checkClaim({ repo, slug, target, summary, maxAgeDays = 14, fresh = false, key = process.env[KEY_ENV], retries = 2, log = () => {} }) {
  const req = normalise({ repo, slug, target, summary });
  if (!fresh) {
    const rec = await getRuling(req);
    const young = rec && Date.now() / 1000 - rec.checked_at <= maxAgeDays * 86400;
    if (rec && young && (!req.target || rec.target === req.target)) return brief(rec, 'stored');
    if (rec) log(rec.target !== req.target && req.target ? `stored ruling #${rec.id} is about target "${rec.target}", not "${req.target}"` : `stored ruling #${rec.id} is older than ${maxAgeDays} days`);
  }
  if (!req.target) throw new Error('no stored ruling fits; a new check needs --target (a node id or file::function)');
  if (req.summary.length < 40 || req.summary.length > 1200) throw new Error('summary: 40 to 1200 characters for a new check');
  const args = [req.repo, req.slug, req.target, req.summary];
  if (!key) {
    return { status: 'NEEDS_SIGNER', source: 'none', message: `No stored ruling fits and no key in ${KEY_ENV}, so nothing was sent. Open the link and press Check with any wallet on GenLayer Bradbury, or set ${KEY_ENV} and run again.`,
      page: pageLink(req), call: { network: 'GenLayer Bradbury (chain id 4221)', contract: CONTRACT, function: 'check', args } };
  }
  const { client, address } = signer(key);
  for (let attempt = 1; attempt <= retries + 1; attempt++) {
    const q = await client.estimateTransactionFees();
    const hash = await client.writeContract({ address: CONTRACT, functionName: 'check', args, value: 0n, fees: { distribution: q.distribution, feeValue: q.feeValue } });
    log(`asked: ${EXPLORER}/tx/${hash}`);
    const out = await settle(hash, log);
    if (out.ruling) return { ...brief(out.ruling, 'new'), tx: hash };
    log(`nothing stored by ${hash}: ${out.none}`);
    if (out.final) break;
  }
  return { status: 'NOT_STORED', source: 'none', message: 'Every attempt ended with nothing stored. A target named by more than 60 pull requests is refused as too broad, and NOVEL is never ruled when the slug matches more than can be read whole: use a more distinctive slug. Otherwise ask again later.' };
}
