# ethpq-check

Ask before you open an ETHPQ pull request. `ethpq-check` reads the
[Duplicate Check](../README.md) contract on GenLayer Bradbury: GenLayer validators read the repository's own pull
requests and rule `DUPLICATE`, `OVERLAPS` or `NOVEL`, naming the ones they relied on.

It first looks for a stored ruling with free view calls. Only when none fits (none for the slug, another target, or
older than 14 days) does it ask for a new one.

## CLI

```
npx -y github:JspIIV/duplicate-check tweak-encoding-injective-xmss-sphincs --repo pq-evm-blueprints
npx -y github:JspIIV/duplicate-check my-slug "What the work proves, 40 to 1200 characters." --target W3C.SomeNode --repo pq-evm-blueprints --json
npx -y github:JspIIV/duplicate-check ruling my-slug --repo pq-evm-blueprints
npx -y github:JspIIV/duplicate-check ruling --id 0
npx -y github:JspIIV/duplicate-check ruling --tx 0x...   # only the ruling that transaction stored itself, or NONE
```

| Flag | Meaning |
|---|---|
| `--repo` | the track, default `verified-ethereum` |
| `--target` | node id or `file::function`; needed for a new check, and a stored ruling about another target is not reused |
| `--json` | machine output |
| `--fresh` | ask again even if a ruling is stored |
| `--max-age-days N` | reuse a stored ruling up to N days old (default 14) |

Exit codes: `0` NOVEL, `10` OVERLAPS, `11` DUPLICATE, `3` needs a signer, `4` nothing stored, `5` no ruling, `2` bad
input. Further subcommands plug into the router in `bin/ethpq-check.mjs`.

## MCP server

Tools: `check_claim {slug, summary, target, repo, fresh, max_age_days}` and `get_ruling {slug, repo} | {id}`.

Claude Code:
```
claude mcp add ethpq-check -- npx -y github:JspIIV/duplicate-check mcp
```

Codex (`~/.codex/config.toml`):
```toml
[mcp_servers.ethpq-check]
command = "npx"
args = ["-y", "github:JspIIV/duplicate-check", "mcp"]
```

Cursor (`.cursor/mcp.json`) and other JSON configs:
```json
{ "mcpServers": { "ethpq-check": { "command": "npx", "args": ["-y", "github:JspIIV/duplicate-check", "mcp"] } } }
```

To let the server pay for new checks, add `"env": { "ETHPQ_CHECK_KEY": "<private key>" }` to that entry (or `-e
ETHPQ_CHECK_KEY=...` with `claude mcp add`).

## Who pays for a new check

A stored ruling costs nothing to read. A new ruling is a GenLayer transaction with a fee in testnet GEN.

- With `ETHPQ_CHECK_KEY` set to a private key of a GenLayer Bradbury account that holds testnet GEN, the CLI sends it.
  Use a key made for this, never one that holds anything of value. The package contains no key.
- Without it, nothing is sent. The CLI returns `NEEDS_SIGNER` with a link to the page, filled in, where any wallet can
  ask; then run the CLI again to read the ruling.

## Agents

Paste [AGENTS.md](AGENTS.md) into a repository's `AGENTS.md` or `CLAUDE.md`.

## Settings

`ETHPQ_CHECK_CONTRACT`, `ETHPQ_CHECK_RPC` and `ETHPQ_CHECK_PAGE` override the contract, the read endpoint and the page.

MIT licensed. An open source GenLayer testnet project, not run by ETHPQ.
