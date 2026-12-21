// The client shows only the ruling its own transaction stored. Uses two real Bradbury check transactions:
// A stored ruling #1 itself; B's round assigned id 2 but stored nothing, and #2 was later stored by another check.
// Run: node tests/own_ruling.test.mjs
import { readFileSync } from 'node:fs';
import { ownRuling, roundOutput } from '../cli/src/own.mjs';

const F = JSON.parse(readFileSync(new URL('./fixtures/own_tx.json', import.meta.url), 'utf8'));
const A = F.receipts['0xb6bbf72b2882090b12621664672bbba191fa57fba864a34df2e5c1ab9a9259d9'];
const B = F.receipts['0x8ef6849a178198c3aa436dfeb6a5f93337ad74bacba3866ef5cf34912a4b8884'];
const store = (m) => async (id) => m[id] ?? { exists: false };
let failed = 0;
const ok = (label, cond) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`); if (!cond) failed++; };

const a = await ownRuling(A, store(F.stored));
ok('a transaction that stored ruling #1 is shown ruling #1', a.ruling?.id === '1');

const b = await ownRuling(B, store(F.stored));
ok('a round with no majority shows NO ruling', !b.ruling && /did not agree/.test(b.none));
const b1 = await ownRuling({ ...B, result: 1 }, store(F.stored));
ok('a transaction whose id was later taken by another check shows NO ruling, not the other one', !b1.ruling && /another transaction/.test(b1.none));

const raced = { ...F.stored, 1: { ...F.stored['1'], digest: 'f'.repeat(64), submitter: '0x' + '1'.repeat(40) } };
const c = await ownRuling(A, store(raced));
ok('another submitter\'s record under the same id is never shown as this transaction\'s', !c.ruling);

ok('nothing stored at that id is NO ruling', !(await ownRuling(A, store({}))).ruling);
ok('a transaction that ended in error is NO ruling', !!(await ownRuling({ ...A, txExecutionResultName: 'FinishedWithError' }, store(F.stored))).none);
ok('a transaction with no round output is NO ruling', !!roundOutput({ ...A, eqBlocksOutputs: '' }).none);
ok('a receipt naming another sender is NO ruling', !(await ownRuling({ ...A, sender: '0x' + '2'.repeat(40) }, store(F.stored))).ruling);

console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
