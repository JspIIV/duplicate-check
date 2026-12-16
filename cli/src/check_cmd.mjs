// ethpq-check check <slug> "<summary>" [--target T] [--repo R] [--json] [--fresh] [--max-age-days N]
// ethpq-check ruling <slug> [--repo R] | --id N [--json]
import { checkClaim, getRuling, rulingOfTx, brief, KEY_ENV } from './ruling.mjs';

// Exit codes an agent can branch on without parsing: 0 NOVEL, 10 OVERLAPS, 11 DUPLICATE, 3 needs a signer,
// 4 nothing stored, 5 no ruling found, 2 bad input.
export const EXIT = { NOVEL: 0, OVERLAPS: 10, DUPLICATE: 11, NEEDS_SIGNER: 3, NOT_STORED: 4, NONE: 5 };

function show(out, json) {
  if (json) { console.log(JSON.stringify(out, null, 2)); return; }
  if (out.status === 'NEEDS_SIGNER' || out.status === 'NOT_STORED' || out.status === 'NONE') {
    console.log(`${out.status}: ${out.message}`);
    if (out.page) console.log(`  page: ${out.page}`);
    if (out.call) console.log(`  call: ${out.call.function}(${out.call.args.map((a) => JSON.stringify(a)).join(', ')}) on ${out.call.contract}, ${out.call.network}`);
    return;
  }
  console.log(`${out.status}  (ruling #${out.id}, ${out.source === 'stored' ? 'stored ruling, no transaction' : 'new ruling'})`);
  console.log(`  ${out.repo} | slug ${out.slug} | target ${out.target} | compared with ${out.compared} pull requests opened before ${out.cutoff}`);
  for (const m of out.matched) console.log(`  #${m.n}  ${m.label.padEnd(7)} ${m.state.padEnd(6)} ${m.title}\n        ${m.url}`);
  if (out.status === 'DUPLICATE') console.log('  Do not open this pull request: it repeats one already submitted.');
  if (out.status === 'OVERLAPS') console.log('  Read the cited pull requests first and say in yours what is new.');
}

export async function check(pos, flags) {
  const [slug, summary] = pos;
  if (!slug) throw new Error('usage: ethpq-check <slug> "<what it proves>" --target <node id or file::function> [--repo verified-ethereum] [--json]');
  const log = flags.json ? () => {} : (s) => console.error(`  ${s}`);
  const out = await checkClaim({ repo: flags.repo, slug, target: flags.target, summary, fresh: !!flags.fresh,
    maxAgeDays: flags['max-age-days'] != null ? Number(flags['max-age-days']) : 14, key: process.env[KEY_ENV], log });
  show(out, flags.json);
  return EXIT[out.status] ?? 4;
}

export async function ruling(pos, flags) {
  if (flags.tx) { const out = await rulingOfTx(flags.tx); show(out, flags.json); return EXIT[out.status] ?? 4; }
  const rec = await getRuling({ repo: flags.repo, slug: pos[0], id: flags.id });
  const out = rec ? brief(rec, 'stored') : { status: 'NONE', message: 'no ruling stored for that slug' };
  show(out, flags.json);
  return EXIT[out.status] ?? 4;
}
