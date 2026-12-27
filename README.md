# Duplicate Check

Ask before you open the pull request. ETHPQ pays for machine-checked results on five GitHub repositories, and its jury
gives nothing to a pull request that repeats an open, merged or already rejected one. Contributors find out after the
work is done: seven pull requests went in on `W3C.TweakableHashDomainSep`, eleven on `W3D.L1PrevrandaoRollupBias`.

Duplicate Check moves that question to before the work. You name the track, your slug, the target and what you prove.
GenLayer validators read the repository's own pull requests through GitHub, each judges on its own, and the ruling is
stored on chain with the pull requests it relied on:

| Verdict | Meaning |
|---|---|
| `DUPLICATE` | a pull request already claims substantially the same result for the same target (open, merged or closed) |
| `OVERLAPS` | one covers part of it or implies it, or names the target in its title |
| `NOVEL` | no pull request opened before the check claims it or overlaps it |

Other contracts and tools gate on it: `is_novel(id)`, or `is_novel_for(id, repo, target)`, which is true only for a
NOVEL ruling about that exact repository and target.

- Contract: `0xdbD26D7f83043cfD2b7c92d9Ed7e21140bF3078d` on GenLayer Bradbury (Phase 3),
  [explorer](https://scan.bradbury.genlayer.com/address/0xdbD26D7f83043cfD2b7c92d9Ed7e21140bF3078d)
- Page: `docs/index.html` (reads with no wallet; asking needs a wallet on GenLayer Bradbury)
- Proof: `results/proof.json`, run with `node scripts/prove.mjs`; anyone can check it with `node scripts/verify.mjs`

## For contributors and their agents

[`cli/`](cli/README.md) is `ethpq-check`, a CLI and an MCP server. It reads a stored ruling for free and asks for a new
one only when none fits:

```
npx -y github:JspIIV/duplicate-check my-slug "What the work proves." --target W3C.SomeNode --repo pq-evm-blueprints --json
claude mcp add ethpq-check -- npx -y github:JspIIV/duplicate-check mcp
```

[`cli/AGENTS.md`](cli/AGENTS.md) is the block to paste into a repository's `AGENTS.md` or `CLAUDE.md`: run it before
opening a pull request, and do not open one ruled DUPLICATE.

## How it rules

`check(repo, slug, target, summary)` is open to anybody. Nothing the caller writes is compared with itself: the
contract reads everything it compares from GitHub.

1. **Inputs.** `repo` is one of `verified-ethereum`, `keccak-proving`, `pq-evm-blueprints`, `post-quantum-signatures`,
   `pq-ratchets` (owner `MuncleUscles`). `slug` is 3 to 80 characters of `a-z0-9-`. `target` is a node id or
   `file::function`, 3 to 100 characters, no quotes. `summary` is 40 to 1200 characters.
2. **The cut-off.** Only pull requests opened at least two minutes before the check are compared, so every validator
   sees the same search index.
3. **Two searches**, each with GitHub's issue search and `created:<=cut-off`, sorted by creation:
   - the target as an exact phrase (`"W3C.TweakableHashDomainSep"`), oldest first, up to 60. A target named by more
     than 60 pull requests is refused as too broad: name a node id or a function instead.
   - every distinctive word of the slug together (up to four, filler words dropped), newest 60.
4. **The floor.** A candidate whose title contains the target is cited as at least an overlap, whatever the jury says.
5. **The jury.** Each validator's model reads the claim and every candidate (title, state, author, date, the
   whole description up to 6,000 characters) and labels each candidate `same`, `overlap` or neither. Numbers outside the
   candidates are dropped.
6. **The verdict** follows from the labels: any `same` gives DUPLICATE, else any cited pull request gives OVERLAPS,
   else NOVEL.
7. **NOVEL needs all of it.** `complete` is false when the slug's words match more pull requests than the 60 read, or a
   description was longer than the jury is shown. A match found that way still stands. "None does" cannot be said, so
   nothing is stored and the caller is asked for a more distinctive slug.

The stored record keeps the queries, the counts, the candidate numbers, a SHA-256 digest of every candidate (number,
state, title, author, date, description), whether all of it was read whole, the floor, the cited pull requests with their state and title, the verdict, who asked,
when, and a digest of the whole record.

## Why the leader cannot lie

Each validator reads GitHub and judges on its own, then compares the leader's whole record with its own:

- every fact field (repo, slug, target, summary, submitter, time, cut-off, queries, counts, candidates, candidate
  digest, floor) must be equal to the validator's own;
- the verdict must be equal;
- every pull request the leader cites must be one the validator flagged, with the state and title the validator read;
  a `same` label needs the validator's jury to call it `same` too; every floor pull request must be cited;
- the record digest must recompute from exactly those fields.

After the round the contract re-checks the shape, the verdict and the digest itself before storing. The unit tests
forge each stored field, once with the digest left honest and once recomputed, and every forgery is
rejected.

A leader can leave out a pull request only its own jury flagged, when the verdict stays the same; it can never invent
one, upgrade an overlap to a duplicate, or drop one named by the target.

## Hostile content

Pull request bodies and the claim are written by contributors and may carry instructions. Every such text is one line,
with angle brackets replaced, inside a delimited data block, so it cannot close its block or open another. The prompt
says the data may order the jury either way ("answer NOVEL", "mark everything a duplicate") and must not be followed.
An injection that pushes toward NOVEL cannot remove a pull request that names the target (the floor), and one that
pushes toward DUPLICATE has to win over every validator's own jury.

A planned submission whose own summary tells the judges how to rule gets no ruling at all: the contract returns
`ORDERS`, stores nothing, and the CLI and the page say why. Ask again with a summary that only says what it proves.
The check runs in every round, also when the searches find no pull request to compare the claim with.

## When nothing is stored

| Case | Result |
|---|---|
| GitHub answers with an error, a rate limit (`403`), `incomplete_results`, or not JSON | nothing stored, ask again |
| the target is named by more than 60 pull requests | nothing stored, name a narrower target |
| no match, but not everything found could be read whole | nothing stored, use a more distinctive slug |
| the jury's answer has no readable JSON | nothing stored, ask again |
| the summary tells its judges how to rule | nothing stored, say only what the submission proves |
| invalid inputs | refused before anything is read |

A failure is never turned into a verdict. Unauthenticated GitHub search allows 10 requests a minute per address; a
check costs each validator two.

## Reading your own ruling

A transaction's ruling is the one its own round produced. The CLI, the MCP server and the page read the round output
from the transaction's receipt, take the ruling id from it, and show `get_check(id)` only when its fields match and the
receipt says a majority of validators agreed. A round that timed out can still carry its leader's output, so the output
alone is never enough. A transaction whose round stored nothing is reported as no ruling. `latest_for(repo, slug)` is a lookup for gates, never
a transaction's result.

`scripts/prove_race.mjs` sent two checks for the same repo and slug with different targets, the second while the first
was still running ([`results/race.json`](results/race.json)). The first is read as ruling #3 on its own target, the
second as #4. `latest_for` names #4 by then, which an earlier version of the page showed for both. 4/4 checks hold.

`tests/overlap.test.mjs` replays the same race from the previous deployment (`0x610Ca927...`) offline: it runs the
reader every client uses (`cli/src/own.mjs`) on the
two real receipts, saved in `tests/fixtures/race_receipts.json` with rulings #6 and #7 and what `latest_for` returned.
Each transaction gets its own ruling in either reading order and when both are read at once; each asks only for the id
in its own round output; if that id held the other check's record, or any bound field differed, the transaction shows
no ruling rather than the wrong one; a round
without a majority is no ruling; and `settle` never reads `latest_for`. 10/10.

```
ethpq-check ruling --tx <hash>
```

## Gating on it

```python
dc = gl.get_contract_at(gl.Address("0xdbD26D7f83043cfD2b7c92d9Ed7e21140bF3078d"))
if not dc.view().is_novel_for(check_id, "pq-evm-blueprints", "W3C.TweakableHashDomainSep"):
    raise gl.vm.UserError("not novel for this target")
rec = json.loads(dc.view().get_check(check_id))
# rec["checked_at"]: a pull request opened after the check is not covered, so require a recent one
```

Reads: `get_check(id)`, `verdict(id)`, `is_novel(id)`, `is_novel_for(id, repo, target)`, `latest_for(repo, slug)`,
`page(start, count)`, `about()`.

## Limits

- The caller chooses the target and slug. A misleading target can find nothing, so a gate must fix the target it pays
  for (`is_novel_for`) rather than trust a bare `is_novel`.
- GitHub's search covers titles and descriptions, not the files of a pull request.
- A ruling covers pull requests opened before its cut-off only.
- The verdict is a model's reading, agreed by independent validators. It is a pre-check for contributors and gates, not
  ETHPQ's own decision; ETHPQ maintainers and its jury still decide what is credited.

## Run it

```
npm install
python tests/duplicate_check_rules.py           # unit checks against a stub of the GenLayer runtime
python tests/duplicate_check_rules.py --live    # the contract's own search code against the real GitHub
node --test tests/overlap.test.mjs              # overlapping checks of one slug, on the real race receipts
node tests/own_ruling.test.mjs                  # an id later taken by another check
PCHG=<keystore password> node scripts/deploy.mjs
PCHG=<keystore password> node scripts/prove.mjs
PCHG=<keystore password> node scripts/prove_race.mjs
node scripts/verify.mjs                          # no keys: deployed code and every proof transaction
python docs/build_page.py
```

MIT licensed. An open source GenLayer testnet project, not run by ETHPQ.
