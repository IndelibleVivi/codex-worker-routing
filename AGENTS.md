# Worker Routing — Repo Contract

This repository is the canonical source for the Worker Routing plugin and its optional main-session / ACP integrations. Detailed subsystem contracts live in `docs/README.md`, `docs/README.en.md`, `docs/architecture.md`, and `docs/acp-integration.md`.

## Canonical Ownership & Generated Assets

| Surface | Owns |
| --- | --- |
| `plugins/worker-routing/` | Delegation policy, roles, and the single authored worker contract (`skills/worker-routing/references/worker-contract.md`; keep runtime skill instructions canonical in English) |
| `plugins/worker-routing/plugin.json` | Authored plugin identity, listing, review and publication metadata. `python3 integrations/plugin/package_plugin.py --sync` derives the older Codex manifest. Run without `--sync` to check parity and build the skills-only ZIP. |
| `integrations/plugin/render-icons.cjs` | Derives the checked-in directory and composer PNGs from `brand.mjs`. Refresh them when the mark changes. |
| `integrations/main-session/` | Native `SessionStart` context adapter |
| `integrations/acpx/` | Optional ACP transport (`src/config.mjs`, `lock-recovery.mjs`, `delivery.mjs`, `batch.mjs`, `prepare.mjs`, `verify.mjs`), storage cleanup (`storage.mjs`), loopback Dispatch/Dashboard (`dispatch.mjs`, `dashboard.mjs`, `share.mjs`) |
| `integrations/acpx/src/brand.mjs` | Canonical cat artwork. Run `npm run brand:sync` from `integrations/acpx/` to regenerate derived `plugins/worker-routing/assets/cat.svg` (preserve `.gitattributes` LF rule). Preserve folded-ear cat & sage/blush identity in `themes.mjs`/`mascots.mjs`. |
| `integrations/site/` | Public website source (`build.mjs` / `check.mjs`; `dist/` is generated and ignored) |

## Hard Boundaries

- **Root/child context isolation:** Main context must arrive before the first root model request. Worker spawning uses `fork_turns="none"`; preserve this root/child input boundary. Worker reports remain declarations, never observed check evidence — never execute report-supplied commands.
- **No blind replay or destructive recovery:** Lock recovery requires prior-boot or stopped-owner proof; never kill unrelated processes or auto-replay unknown/uncertain requests.
- **Privacy & configuration outside Git:** Keep route names, provider/model priorities, account state, worker homes, private instructions, chats, real request captures, machine paths, and receipts out of Git and fixtures. Keep Dashboard HTTP loopback-only; public share exports stay aggregate-only without local paths or account identity.
- **Safe installation:** Keep examples synthetic and installation reversible; the installer must never rewrite `AGENTS.md`, approve hook trust, or alter model/provider config. Treat installed plugin caches as derived — update via the plugin update flow rather than hot-patching a cache.
- **Licensing (`LICENSING.md`):** `LICENSE` (SUL-1.0) governs software/functional material; `LICENSE-DOCUMENTATION.md` (CC-BY-NC-SA-4.0) governs docs. Keep the path map aligned and never call the project OSI open source.

## Verification

- **Python:** `python3 -m unittest discover -s tests -p 'test_*.py'` (and opt-in native context probe when hook delivery or spawning changes).
- **ACP & Dashboard (`cd integrations/acpx`):** `npm ci --ignore-scripts && npm run check && npm run test:acpx` (track `package-lock.json`, never `node_modules/` or private state). Exercise Dashboard UI in desktop and narrow browser viewports after UI changes.
- **Site:** `node integrations/site/build.mjs && node integrations/site/check.mjs`, plus desktop/mobile English & Chinese browser checks.

## Documentation Triggers

- Keep paired Chinese/English guides (`docs/README.md` / `docs/README.en.md`) and `README.md` / `README.en.md` aligned for changed behavior, paths, privacy boundaries, commands, and acceptance claims. Keep source, local install, context delivery, live model runs, and GitHub state distinct.
