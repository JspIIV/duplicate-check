---
name: duplicate-check-ethpq
description: Before opening an ETHPQ research pull request, ask GenLayer whether it repeats one already submitted. Duplicate Check reads the target repository's own open, merged and closed pull requests through GitHub, GenLayer validators judge the claim against them, and the ruling (DUPLICATE, OVERLAPS or NOVEL, with the pull requests it relied on) is stored on chain. Use when planning a submission to verified-ethereum, keccak-proving, pq-evm-blueprints, post-quantum-signatures or pq-ratchets, or when a bounty or review gate must refuse work that is not new.
---

# Duplicate Check

## Deployed

| What | Value |
|---|---|
| Contract | `0x66A5A05973254144230aB4d95387000186aea525` |
| Network | GenLayer Bradbury, Phase 3 |
| Reads | `https://rpc.bradbury.genlayer.com` |
| Sends | `https://rpc.testnet-chain.genlayer.com` |
| Explorer | `https://scan.bradbury.genlayer.com` |

## Workflow

1. **Ask** (anybody, a few testnet GEN in fees):
   ```js
   import { createClient } from 'genlayer-js';
   import { testnetBradbury } from 'genlayer-js/chains';
   const c = createClient({ chain: testnetBradbury, endpoint: 'https://rpc.bradbury.genlayer.com', account });
   const q = await c.estimateTransactionFees();
   const hash = await c.writeContract({ address: DC, functionName: 'check',
     args: ['pq-evm-blueprints', 'my-claim-slug', 'W3C.TweakableHashDomainSep', 'What the submission proves, 40 to 1200 characters.'],
     value: 0n, fees: { distribution: q.distribution, feeValue: q.feeValue } });
   ```
   Sends must go to the chain endpoint; the Phase 3 RPC answers reads only.
2. **Wait** for `ACCEPTED` (one to three minutes); `FINALIZED` follows about 30 minutes later.
3. **Read your own ruling**: `npx -y github:JspIIV/duplicate-check ruling --tx <hash>`, or the MCP tool `get_ruling` with `tx`. It takes the
   ruling id from that transaction's own round output and shows `get_check(id)`. Do not use `latest_for(repo, slug)` for
   this: another check for the same slug may have landed after yours. If the transaction stored nothing, GitHub did not
   answer in full, the target was too broad, a possible NOVEL could not be read whole, or the summary told its judges how
   to rule. Ask again, name a narrower target or a more distinctive slug, or say only what the submission proves.

## From a terminal or an agent

```
npx -y github:JspIIV/duplicate-check <slug> "<what it proves>" --target <node id or file::function> --repo <repo> --json
```
Exit 0 NOVEL, 10 OVERLAPS, 11 DUPLICATE, 3 needs a signer (set `ETHPQ_CHECK_KEY`, or open the printed page link).
As an MCP server: `npx -y github:JspIIV/duplicate-check mcp`, tools `check_claim` and `get_ruling`. Do not open a pull request ruled
DUPLICATE.

## Inputs

- `repo`: one of the five ETHPQ tracks, with or without `MuncleUscles/`.
- `slug`: `a-z0-9-`, 3 to 80 characters, as in `research/submissions/<slug>.json`. Its distinctive words are searched.
- `target`: a blueprint node id or `file::function`, 3 to 100 characters, no quotes. Searched as an exact phrase.
- `summary`: 40 to 1200 characters, the theorem, bound or finding.

## Reading a record

| Field | Meaning |
|---|---|
| `verdict` | DUPLICATE, OVERLAPS or NOVEL |
| `matched` | `[{n, state, title, label}]`, label `same` or `overlap`, state `open`, `merged` or `closed` |
| `candidates` | every pull request number compared |
| `named` | candidates whose title contains the target (always cited) |
| `queries`, `cutoff`, `found` | the two GitHub searches, the creation cut-off, the hit counts |
| `source` | SHA-256 of the candidates (number, state, title, author, date) |
| `digest` | SHA-256 of the whole record |
| `submitter`, `checked_at` | who asked and when (unix seconds) |

## Gating

From another GenLayer contract:
```python
dc = gl.get_contract_at(gl.Address(DC))
ok = dc.view().is_novel_for(check_id, "pq-evm-blueprints", "W3C.TweakableHashDomainSep")
```
`is_novel_for` is true only for a NOVEL ruling on that repository and that target. Also require a recent
`checked_at`: a pull request opened after the check is not covered.

## Do not

- Do not trust `is_novel(id)` alone in a gate: the caller chose the target. Fix the target with `is_novel_for`.
- Do not read a missing record as NOVEL. A failure stores nothing.
- Do not treat the ruling as ETHPQ's decision. It is a pre-check; ETHPQ's own jury decides credit.
