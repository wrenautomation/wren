# wren

New session: read in this order, stop when you have enough.

1. `docs/operations.md`: where everything runs (hosts table), how to reach prod, every loop's controls.
2. `README.md`: the CLI by area.
3. `map/CLAUDE.md` before editing code: what each table, type and loop is, and what a change hits.
4. `ARCHITECTURE.md`: why it is built this way, one line per question, each linking a card in `decisions/`. A new hard-to-change choice gets a card in the same commit (skill `canon:architecture-record`); `git push` names stale cards.
5. `designs/` for the full reasoning (dated, with decision logs). `deploy/README.md` to rebuild infra.

Prod: `node scripts/prod-sql.mjs "<sql>"` (read only), `node scripts/ingress.mjs <Service/key/handler> [json]`,
`node scripts/prod-wren.mjs <cmd>`. Never print `deploy/prod.env`, the database URL or tokens; never source an env file.
Secrets: `node scripts/secrets.mjs keys <file|/ssm/name>` (names only) or `run <source> -- <cmd>` (output masked).

Shipping:
- Check: `peers check` (it runs `scripts/gates.sh changed` in place on your files and their packages only; args pass through: `peers check ui`). Never run `gates.sh` in this shared checkout: another session's unfinished work fails it. Turbo keeps one cache (`~/Library/Caches/wren_automation/turbo/wren`), so a package that passed once is a hit.
- Commit with `git commit -- <paths>`: other sessions stage files here.
- Push with `scripts/push.sh <commit>`. It merges origin/main if it moved, pushes, waits for CI's gates and the deploy, then syncs the folder copy. CI is the judge: no local rerun.
- CI deploys `main` once lint (biome, types, guards), unit, schema and the 8 integration shards pass (WA-1397, 11-16). Unit covers every package but portal and ui. A red test holds the deploy: fix the code, or rewrite the test if the code changed on purpose. `unit-ui` (portal, ui) and story tests report only during the redesign (WA-917).
- Env change: diff SSM first, then `deploy/scripts/push-secrets.sh` (it overwrites the whole parameter), then `gh workflow run deploy.yml --ref main`.

Hard rules: repo is public (no lead data, amounts, client names, secrets; tests use synthetic data).
Never `tofu apply -target` the Lambda. Never call `LeadVerify/default/resolve` by hand; queue it.
Money and spend are William's call.
