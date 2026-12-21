// Overlapping checks: two checks of the same repository and slug with different targets, the second sent while the
// first was still in its round. latest_for(repo, slug) then names the second, so a client that showed "the latest
// ruling for the slug" displayed #7 for both transactions. Every client (CLI ruling --tx, MCP server, page) now reads
// the watched transaction's own round output; these tests hold that reader to it.
//
// fixtures/race_receipts.json holds the real Bradbury receipts of the race in results/race.json (contract 0x610Ca927,
// slug keccak-race-two-targets), the two stored rulings #6 and #7, and what latest_for returned afterwards.
// Run: node --test tests/overlap.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ownRuling, roundOutput } from '../cli/src/own.mjs';

const F = JSON.parse(fs.readFileSync(new URL('./fixtures/race_receipts.json', import.meta.url), 'utf8'));
const { first, second } = F.receipts;
const contract = async (id) => F.stored[String(id)] ?? { exists: false };

test('the race really overlapped: latest_for names the second check', () => {
  assert.equal(F.latest_for.id, '7');
  assert.equal(F.latest_for.target, 'KeccakChip.rho_rotation_offsets');
  assert.equal(F.stored['6'].slug, F.stored['7'].slug);
  assert.notEqual(F.stored['6'].target, F.stored['7'].target);
});

test('the first transaction is shown its own ruling #6, not the latest #7', async () => {
  const out = await ownRuling(first, contract);
  assert.equal(out.ruling?.id, '6');
  assert.equal(out.ruling?.target, 'KeccakChip.lane_xor_carry_free');
  assert.notEqual(out.ruling.id, F.latest_for.id); // what the old page showed
});

test('the second transaction is shown its own ruling #7', async () => {
  const out = await ownRuling(second, contract);
  assert.equal(out.ruling?.id, '7');
  assert.equal(out.ruling?.target, 'KeccakChip.rho_rotation_offsets');
});

test('reading order and reading both at once give the same answers', async () => {
  const [a1, b1] = await Promise.all([ownRuling(first, contract), ownRuling(second, contract)]);
  const [b2, a2] = await Promise.all([ownRuling(second, contract), ownRuling(first, contract)]);
  assert.deepEqual(a1, a2);
  assert.deepEqual(b1, b2);
  assert.notDeepEqual(a1.ruling, b1.ruling);
});

test('each transaction asks only for the id in its own round output', async () => {
  const asked = [];
  const spy = async (id) => { asked.push(String(id)); return contract(id); };
  await ownRuling(first, spy);
  await ownRuling(second, spy);
  assert.deepEqual(asked, ['6', '7']);
  assert.equal(roundOutput(first).record.id, '6');
});

test('if the id were later holding the other check, the transaction shows no ruling rather than the wrong one', async () => {
  const swapped = async (id) => (String(id) === '6' ? F.stored['7'] : contract(id));
  const out = await ownRuling(first, swapped);
  assert.equal(out.ruling, undefined);
  assert.match(out.none, /another transaction's record/);
});

test('a stored record differing in any bound field is refused', async () => {
  for (const k of ['digest', 'submitter', 'checked_at', 'repo', 'slug', 'target']) {
    const changed = { ...F.stored['6'], [k]: k === 'checked_at' ? 1 : k === 'submitter' ? '0x' + '1'.repeat(40) : 'x' + F.stored['6'][k] };
    const out = await ownRuling(first, async () => changed);
    assert.equal(out.ruling, undefined, `changed ${k} was accepted`);
  }
});

test('another sender, an error, or no round output is no ruling', async () => {
  assert.match((await ownRuling({ ...first, sender: '0x' + '2'.repeat(40) }, contract)).none, /another submitter/);
  assert.match((await ownRuling({ ...first, txExecutionResultName: 'FinishedWithError' }, contract)).none, /ended/);
  assert.ok((await ownRuling({ ...first, eqBlocksOutputs: '' }, contract)).none);
  assert.match((await ownRuling(null, contract)).none, /not found/);
});

test('no client reads latest_for to show a transaction result', () => {
  const ruling = fs.readFileSync(new URL('../cli/src/ruling.mjs', import.meta.url), 'utf8');
  const settle = ruling.slice(ruling.indexOf('export async function settle'), ruling.indexOf('export function brief'));
  assert.doesNotMatch(settle, /latest_for/);
  const page = fs.readFileSync(new URL('../docs/page_script.html', import.meta.url), 'utf8');
  assert.match(page, /eqBlocksOutputs/);
});

test('a round without a majority is no ruling, even when its receipt carries a finished output', async () => {
  assert.equal(first.result, 1);
  for (const result of [0, 2, 3, 5, undefined]) {
    const out = await ownRuling({ ...first, result }, contract);
    assert.equal(out.ruling, undefined);
    assert.match(out.none, /did not agree/);
  }
});
