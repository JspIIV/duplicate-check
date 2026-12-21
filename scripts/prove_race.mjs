// Prove the steward's case on Bradbury: two checks for the same repo and slug but different targets, the second sent
// while the first is still in flight. Each transaction must be read as the ruling IT stored (its own round output ->
// id -> get_check), never as latest_for(repo, slug), which by then names the other one.
//   PCHG=<keystore password> node scripts/prove_race.mjs
import { Wallet } from 'ethers';
import fs from 'fs'; import os from 'os'; import path from 'path'; import url from 'url';
import { client, reader, fees } from './net.mjs';

const ROOT = path.join(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const AT = JSON.parse(fs.readFileSync(path.join(ROOT, 'deployment.json'), 'utf8')).address;
process.env.ETHPQ_CHECK_CONTRACT = AT;
const { rulingOfTx } = await import('../cli/src/ruling.mjs');
const w = await Wallet.fromEncryptedJson(fs.readFileSync(path.join(os.homedir(), '.genlayer', 'keystores', (process.env.SIGNER || 'pchg') + '.json'), 'utf8'), process.env.SIGNER_PASSWORD || process.env.PCHG);
const gl = client(w.privateKey), anybody = reader();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const read = async (fn, args) => JSON.parse(await anybody.readContract({ address: AT, functionName: fn, args }));
const lines = [], checks = [];
const say = (l) => { console.log(l); lines.push(l); };
const check = (label, ok, detail = '') => { checks.push({ label, ok: !!ok, detail }); say(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' | ' + detail : ''}`); };

const REPO = 'keccak-proving', SLUG = 'keccak-race-two-targets';
const A = { target: 'KeccakChip.lane_xor_carry_free', summary: 'Proves that the KeccakChip computes the XOR of two 64-bit lanes bit by bit with no carry column, so the lane XOR needs no range check.' };
const B = { target: 'KeccakChip.rho_rotation_offsets', summary: 'Proves that the rho step of the KeccakChip rotates each of the 25 lanes by exactly the offset in the Keccak specification table.' };
async function send(x) {
  const hash = await gl.writeContract({ address: AT, functionName: 'check', args: [REPO, SLUG, x.target, x.summary], value: 0n, fees: await fees(gl) });
  say(`sent ${x.target}: ${hash}`);
  return hash;
}
async function settle(hash) {
  for (let i = 0; i < 120; i++) { await sleep(10000); const t = await anybody.getTransaction({ hash }); if (['ACCEPTED', 'FINALIZED', 'UNDETERMINED', 'CANCELED', 'LEADER_TIMEOUT', 'VALIDATORS_TIMEOUT'].includes(t.statusName)) return t.statusName; }
  return 'TIMEOUT';
}
say(`contract ${AT} | ${REPO} / ${SLUG} | asked by ${w.address.toLowerCase()}`);
const ha = await send(A);
await sleep(15000);
const hb = await send(B);
const [sa, sb] = await Promise.all([settle(ha), settle(hb)]);
say(`first ${sa}, second ${sb}`);
const ra = await rulingOfTx(ha), rb = await rulingOfTx(hb);
say('first  ' + JSON.stringify({ id: ra.id, status: ra.status, target: ra.target, verdict: ra.verdict, message: ra.message }));
say('second ' + JSON.stringify({ id: rb.id, status: rb.status, target: rb.target, verdict: rb.verdict, message: rb.message }));
const latest = await read('latest_for', [REPO, SLUG]);
check('the first transaction is read as its own ruling, on its own target, or as no ruling', ra.status === 'NONE' || ra.target === A.target, ra.target || ra.message);
check('the second transaction is read as its own ruling, on its own target, or as no ruling', rb.status === 'NONE' || rb.target === B.target, rb.target || rb.message);
check('the two transactions never show the same ruling', ra.status === 'NONE' || rb.status === 'NONE' || String(ra.id) !== String(rb.id), `${ra.id} / ${rb.id}`);
check('latest_for(repo, slug) now names the second target: the old read would have shown it for the first transaction (the steward\'s bug, reproduced)', latest.target === B.target, `latest_for -> #${latest.id} ${latest.target}`);
fs.writeFileSync(path.join(ROOT, 'results', 'race.json'), JSON.stringify({ contract: AT, repo: REPO, slug: SLUG, first: { tx: ha, status: sa, ruling: ra }, second: { tx: hb, status: sb, ruling: rb }, latest_for: latest, checks, transcript: lines }, null, 2));
say(`\n${checks.filter((c) => c.ok).length}/${checks.length} checks passed`);
process.exit(0);
