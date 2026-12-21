// Which ruling did THIS transaction store? Never "the latest ruling for the slug": two checks of one slug can be
// stored while a client is still polling, and the latest one may belong to somebody else's transaction.
//
// The Bradbury node does not hand back a write's return value, but every transaction carries its own consensus
// output (eqBlocksOutputs): the record the round agreed on, including the ruling id the contract assigned inside
// that very transaction. ownRuling reads that id from the watched transaction alone, then reads get_check(id) and
// accepts the stored record only if it is the same record (digest, submitter, checked_at, repo, slug, target).
// Anything else (an error, a round that refused, an id later reused by another check) is "no ruling stored".
import { abi } from 'genlayer-js';

const hexBytes = (h) => {
  const s = String(h || '').replace(/^0x/, '');
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(2 * i, 2 * i + 2), 16);
  return out;
};
const plain = (v) => v instanceof Map ? Object.fromEntries([...v].map(([k, x]) => [k, plain(x)]))
  : Array.isArray(v) ? v.map(plain) : typeof v === 'bigint' ? Number(v)
  : (v && typeof v === 'object' && !(v instanceof Uint8Array)) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)])) : v;

// The record the transaction's own round agreed on, or {none: reason}. Pure: takes the gen_getTransactionReceipt result.
export function roundOutput(receipt) {
  if (!receipt) return { none: 'the transaction was not found' };
  // A round that timed out or found no majority keeps its leader's output in the receipt, and may later read as
  // FINALIZED, but the contract stored nothing. Only result 1 (the majority agreed) is a ruling.
  if (Number(receipt.result) !== 1) return { none: `the validators did not agree in this transaction (${{ 2: 'they disagreed', 3: 'they ran out of time', 5: 'no majority' }[receipt.result] || 'no completed vote'})` };
  const result = String(receipt.txExecutionResultName || '');
  if (result && result !== 'FinishedWithReturn') return { none: `the transaction ended ${result}` };
  if (!receipt.eqBlocksOutputs) return { none: 'the transaction ran no round' };
  let outs;
  try { outs = plain(abi.calldata.decode(hexBytes(receipt.eqBlocksOutputs))).nd_outs; } catch { return { none: 'the round output could not be read' }; }
  const first = Array.isArray(outs) ? outs[0] : null;
  if (!(first instanceof Uint8Array) || first.length < 2) return { none: 'the round output could not be read' };
  if (first[0] !== 0) return { none: 'the round did not return a record' };
  let rec;
  try { rec = plain(abi.calldata.decode(first.subarray(1))); } catch { return { none: 'the round output could not be read' }; }
  if (!rec || typeof rec !== 'object') return { none: 'the round output could not be read' };
  if (rec.status === 'ORDERS') return { none: 'the summary tells its judges how to rule; say only what the submission proves' };
  if (rec.status) return { none: `the round refused (${rec.status})` };
  if (rec.id == null || !rec.digest) return { none: 'the round output carries no ruling id' };
  return { record: rec };
}

const SAME = ['id', 'digest', 'submitter', 'checked_at', 'repo', 'slug', 'target'];

// The stored ruling this transaction created, or {none: reason}. getCheck(id) returns the parsed get_check view.
export async function ownRuling(receipt, getCheck) {
  const out = roundOutput(receipt);
  if (out.none) return out;
  const r = out.record;
  if (receipt.sender && String(r.submitter).toLowerCase() !== String(receipt.sender).toLowerCase()) return { none: 'the round output names another submitter' };
  const stored = await getCheck(String(r.id));
  if (!stored || stored.exists === false) return { none: 'the contract stored no ruling for this transaction', id: String(r.id) };
  for (const k of SAME) if (String(stored[k]).toLowerCase() !== String(r[k]).toLowerCase()) return { none: `ruling #${r.id} is another transaction's record`, id: String(r.id) };
  return { ruling: stored };
}
