## ETHPQ: check for duplicates before opening a pull request

Before opening a pull request on any ETHPQ repository (MuncleUscles/verified-ethereum, keccak-proving,
pq-evm-blueprints, post-quantum-signatures, pq-ratchets), run:

```
npx -y github:JspIIV/duplicate-check <slug> "<what the work proves>" --target <node id or file::function> --repo <repo> --json
```

or call the `check_claim` tool of the `ethpq-check` MCP server with the same fields.

- `DUPLICATE` (exit 11): do not open the pull request. It repeats one already submitted; cite it and stop.
- `OVERLAPS` (exit 10): read every pull request in `matched` first, and say in the pull request what is new over each.
- `NOVEL` (exit 0): go ahead.
- `NEEDS_SIGNER` (exit 3): no ruling is stored yet and no key is set. Show the user the `page` link so they can ask
  with their wallet, then run again.
- `NOT_STORED` (exit 4): GitHub did not answer in full or the target is too broad (more than 60 pull requests name it), or no match was found but not everything could be read whole (use a more distinctive slug).
  Use a narrower target, or try again later. Never read this as NOVEL.

A ruling covers pull requests opened before its `cutoff`. It is a pre-check, not ETHPQ's own decision.
