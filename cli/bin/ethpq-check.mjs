#!/usr/bin/env node
// ethpq-check: one CLI, subcommands routed by name. A first word that is not a subcommand is a slug for `check`.
const HELP = `ethpq-check: ask GenLayer whether a planned ETHPQ pull request repeats one already submitted.

  ethpq-check <slug> "<what it proves>" --target <node id or file::function> [--repo verified-ethereum]
  ethpq-check ruling <slug> [--repo R]        the stored ruling for a slug, no transaction
  ethpq-check ruling --id <n>
  ethpq-check ruling --tx <hash>              only the ruling that one check transaction stored itself
  ethpq-check mcp                             run as an MCP server on stdio (tools check_claim, get_ruling)

  --json            machine output       --fresh            ask again even if a ruling is stored
  --max-age-days N  reuse a stored ruling up to N days old (default 14)

A stored ruling is read for free. A new one is a GenLayer transaction paid by the key in ETHPQ_CHECK_KEY;
without it nothing is sent and the call to make is printed. Exit: 0 NOVEL, 10 OVERLAPS, 11 DUPLICATE,
3 needs a signer, 4 nothing stored, 5 no ruling, 2 bad input.`;

const COMMANDS = {
  check: async (p, f) => (await import('../src/check_cmd.mjs')).check(p, f),
  ruling: async (p, f) => (await import('../src/check_cmd.mjs')).ruling(p, f),
  mcp: async () => (await import('../src/mcp.mjs')).serve(),
  // bounties: added by the Proof Bounty package.
};

function parse(argv) {
  const pos = [], flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const [k, v] = a.slice(2).split('=', 2);
    if (v !== undefined) flags[k] = v;
    else if (['json', 'fresh', 'help'].includes(k)) flags[k] = true;
    else flags[k] = argv[++i];
  }
  return { pos, flags };
}

const { pos, flags } = parse(process.argv.slice(2));
if (flags.help || pos[0] === 'help' || pos.length === 0) { console.log(HELP); process.exit(pos.length ? 0 : 2); }
const name = COMMANDS[pos[0]] ? pos.shift() : 'check';
try {
  const code = await COMMANDS[name](pos, flags);
  if (name !== 'mcp') process.exitCode = code ?? 0;
} catch (e) {
  if (flags.json) console.log(JSON.stringify({ status: 'ERROR', message: e.message }));
  else console.error(`ethpq-check: ${e.message}`);
  process.exitCode = 2;
}
