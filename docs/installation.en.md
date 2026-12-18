# Installation, switching and recovery

[中文](installation.md) | English

The routing plugin and main-session context integration are separate installation
surfaces. Install only the plugin if you only need delegation policy.

## Plugin

Use Codex's built-in plugin-creator to register `plugins/worker-routing` in your
own personal marketplace. Keep one canonical source and one discovery entry.
Check who owns an existing directory with the same name before changing it;
do not overwrite another plugin.

After updating source, inspect the marketplace and source directory through the current
host's `codex plugin marketplace list --json`. Check the source plugin version
(`0.4.5` for this update), then reinstall through
`codex plugin add worker-routing@MARKETPLACE --json`. If the host provides bundled
authoring helpers, they can verify the marketplace or update the cachebuster; do not
assume an old helper path still exists. Never edit an installed cache in place. Check
version/source parity and verify discovery in a new main session after installation.

Defaults and fallbacks require updated canonical ACP source and plugin instructions;
an existing session does not reload its instructions automatically. Existing
`routes.json` files and explicit `--route` remain usable. Once `routing.default` is configured, routine ACP channel changes
only edit that private file; do not copy the current route name into SessionStart.
See [ACP setup](acp-integration.en.md#defaults-and-fallbacks) for configuration and revocation.

## Plugin ZIP

From the repository root, build and read back the plugin with the Python 3 standard library.

```sh
python3 integrations/plugin/package_plugin.py
```

The command prints the SHA-256 of `.build/worker-routing-0.4.5-plugin.zip`. Its single
`worker-routing/` folder contains three skills with their references and interface metadata,
two manifests, two PNGs and the software license. Use this ZIP where a plugin archive is
requested. GitHub source archives also contain tests, the website, ACP, Dispatch and the
startup hook. External execution requires [separate ACP setup](acp-integration.en.md).
Native delegation depends on host tools and permissions. Ask for a plan only to preview a split.

Maintainers edit the version and listing in [plugin.json](../plugins/worker-routing/plugin.json),
then run `python3 integrations/plugin/package_plugin.py --sync` to update the
`.codex-plugin/plugin.json` used by older Codex clients. A normal build rejects a stale copy.
Update the package inventory when adding references. Only artwork regeneration requires
Node.js and a resolvable `sharp` module (0.35.5 for this export). Run
`node integrations/plugin/render-icons.cjs` to render the two PNGs from the folded-ear
cat vector, then rebuild. Directory submission, review and publication happen separately.

Codex 0.179.0 truncated the closing recovery instructions when explicitly invoking
a longer version of `acp-worker`. The repository tests budget 8 KiB for each full
UTF-8 `SKILL.md` file. [Batch commands](../plugins/worker-routing/skills/acp-worker/references/batch-commands.md)
load on demand. To check delivery, invoke each skill in an isolated profile and
verify that the model request contains its complete instruction body.

## Delivery and swarm upgrade

Version 0.4.2 closes the finite-batch consumption interface while keeping existing calls
compatible. `batch --start-handle FILE` writes this batch's identity (`batch_id` and index
location) after the initial index exists and before any child launches, so no caller scans
the private state directory for a batch id; a failed handle write aborts the batch before
launch. Plain `batch` and `collect` still return the complete legacy receipts and are not
subject to a budget. The new optional `batch --compact` and `collect --compact` give a
whole-response UTF-8 byte-bounded, cursor-paged read (default 32 KiB, minimum 8 KiB, maximum
256 KiB; item limit default 8, maximum 32); only optional detail is reduced and named, while
minimal detail retains provenance and criterion/check counts. When results remain, a
successful page includes a locatable item or explicitly rejects an insufficient budget. `collect --job JOB_ID` expands one full result from the index and
`delivery --session/--request` expands the sidecar; the cursor is validated strictly for
shape, encoding, batch, range and revision and is not an authenticity tag. Existing
manifests, run/continue calls and historical receipts remain usable.

Version 0.4.1 aligns packaged swarm instructions and bilingual evidence claims:
worker declarations, trusted results and indexed recovery clues remain distinct;
freshness still needs separate checking. Tool calls and schemas remain compatible.

Version 0.4.0 adds `prepare` order assembly and incremental `collect` reads, and fixes
batch cancellation admission, error settlement, late handles and stream budgets.
Existing run/continue calls, batch manifests and historical receipts remain compatible;
no model pool or service is required. `collect` reads settled results without promising
per-item wakeups.

Update canonical ACP source and reinstall the plugin together. Version 0.3.0 adds the
packaged shared worker contract and on-demand recovery/Dispatch/swarm methods. Native
handoffs deliver that same contract; ACP assembles it in the actual order. Existing
0.2.0 run/continue/control calls and historical receipts remain usable.

Ordinary work needs no new settings or report block. Optional --deliver collection and
finite batch manifests remain outside Git and do not alter runtime acceptance. Unknown
shared-HOME concurrency is serialized within a batch; an actual route capability needs
its own scoped validation. Do not copy credentials or change defaults to activate swarm.
See [worker delivery](worker-delivery.en.md) for the optional interfaces and boundaries.

## Live ACP status upgrade

Update the canonical `integrations/acpx/` source and run `npm ci --ignore-scripts`
there. New turns publish payload-free activity during execution; an already-running
process keeps its loaded code. Host integrations should read `status.phase` and
`active_request` for current execution and activity availability, leaving terminal
receipts as outcome evidence. The pinned runtime's `last_seq` and `event_log` are not
CWR live-status inputs. Historical bindings remain readable, with unavailable
activity reported explicitly. See [live activity](acp-integration.en.md#live-activity-and-host-status)
for the status contract and the Windows/OpenCode acceptance scope.

## Recovery upgrade compatibility

Update canonical ACP source, plugin instructions and operator-maintained command templates
together. Every `run` / `continue` now requires explicit `--permissions read|full`;
omission returns `PERMISSIONS_REQUIRED` without starting an adapter, submitting a prompt or
writing state. Investigation-to-implementation continuations need `full` under current
authority; category is not permission. This requires no changes to providers, default routes,
workspace authorization or private context isolation rules.

If active tasks consistently show `running_unverified` on a Mac with a non-English
locale, update the optional [ACP integration](acp-integration.en.md#crashes-and-failures)
to 0.4.5. The process identity fix ships in `integrations/acpx/`. The plugin ZIP
contains the skills and their supporting files.

New bindings use versioned execution identity with current cwd and permission checks.
Version 0.4.4 upgrades and pins the optional ACP integration from `acpx@0.15.1` to
`acpx@0.26.0` (adding child-env `agentProcessEnvAllow`, `EXEC_DISABLED` runtime code
recording, bounded per-turn `adapter_reported_turn_usage`, and payload-free
`compaction_count` tracking for completed compactions). When using a single-turn handle,
use `cancel --request` from the same version to target that turn. Run
`npm ci --ignore-scripts` inside `integrations/acpx/` to install the refreshed lockfile
and reinstall the plugin through the normal flow above.
Existing `routes.json` files, bindings, and historical receipts remain compatible.

Version 0.4.3 adds exact session/workspace lock inspection and recovery; update both
canonical source and plugin instructions. Mechanical recovery requires a prior boot on the
same verified host or complete failed-spawn evidence and a stopped owner. The agent owns
independent reconciliation of same-boot postlaunch/legacy state within existing authority.
`recover` inspection is read-only; `--attest-stopped --confirm TOKEN` records
operator_reconciled, leaves the old outcome unknown and never replays its order.
Installation does not migrate/delete existing locks. Exact partial records support
interrupted quarantine; see [ACP recovery boundaries](acp-integration.en.md#crashes-and-failures).
Legacy bindings migrate under the continuation lock only while the complete original
`routeFingerprint` still matches. If configuration changes have already invalidated it,
stop and retain status/cancel/close recovery; never blindly rewrite a hash or restore
revoked authority. Confirm the old writer stopped, retain its work and establish an
authorized session for the remainder. Historical receipts are not recalculated, and old
completed entries have not been revalidated. New timeout/cancellation rules apply only
to execution after the upgrade.

Installed-file parity, skill discovery in the next main session and real route execution
are separate acceptance layers. Installation does not replace instructions already loaded
in an existing chat; supply current invocation requirements before continuing there.
See [ACP integration](acp-integration.en.md) for identity, deadline and cleanup semantics.

## Local Dispatch dashboard

Dispatch ships with the optional ACP source, without an additional frontend
dependency or system service. Operators with the ACP runtime installed can use
the canonical CLI's `stats`, `pending` and `dashboard`; reading history does not
start an adapter or load the `acpx` runtime — these read-only commands validate the
same private `--config` file and use its `stateDir` for collaboration history. Storage
additionally reads the full route config and explicitly configured worker homes on demand.
A config skeleton lives at
[`integrations/acpx/examples/routes.example.json`](../integrations/acpx/examples/routes.example.json).
The `acp-worker` skill describes natural collaboration records.
Refresh its installed copy and the bundled cat icon through the plugin flow above:
source edits do not replace instructions already loaded in an existing session.

The dashboard initially uses the device timezone. Theme, language and timezone
are stored in `dashboard-preferences.json` under the private, Git-external
`stateDir`, and survive port changes. Collaboration receipts remain read-only. Storage
can save explicit plans and, after confirmation, clean eligible managed scratch; see
[storage management](storage-management.en.md). See the
[Dispatch guide](dispatch.en.md) for commands, data boundaries, exports and shutdown.

## Automatic main-session loading

The current hook reloads on `startup`, `resume`, `clear` and `compact`; root-thread
`fork` events are not covered. See [input boundaries](context.en.md) before relying
on private-context refresh in a forked conversation.

1. Prepare `main-session.md` outside Git with private instructions belonging only
   to the main coordinator. Preserve the original and a recovery copy; keep the
   existing AGENTS for now. The file must be nonempty UTF-8, at most 65536 bytes.
2. Preview, then install from the repository root:

   ```bash
   python3 integrations/main-session/install.py \
     --instructions "$HOME/.codex/private-instructions/main-session.md"

   python3 integrations/main-session/install.py \
     --instructions "$HOME/.codex/private-instructions/main-session.md" --apply
   ```

   The default target is `CODEX_HOME`, or `~/.codex` when unset. The installer
   copies the script to `worker-routing/main_session.py`, merges one SessionStart
   handler, and backs up the previous `hooks.json` and any existing script under
   `worker-routing/backups/`. It does not alter AGENTS, model/provider config,
   other hooks or native hook trust.

   It first normalizes `$CODEX_HOME` to a lexical absolute path, then canonicalizes
   its parent/ancestors while leaving the final component unfollowed. Ancestor
   symlinks therefore retain the existing canonical command path, and invoking
   through an alias does not add a duplicate handler. A symlink at `$CODEX_HOME`
   itself, including a dangling one, is rejected by the checks below.

   Before reading or writing any managed output, non-following `lstat` checks
   require `$CODEX_HOME` to be absent or a real directory; `hooks.json` and
   `worker-routing/main_session.py` must be absent or single-link regular files;
   `worker-routing/` and `worker-routing/backups/` must be absent or real directories.
   Symlinks, hardlinks, FIFOs, sockets/devices and mismatched types fail with zero
   mutations in both dry-run and `--apply`. Errors name only the managed path and
   its type. Runtime and `hooks.json` are published using same-directory staging
   and atomic replacement.
3. In Codex `/hooks`, review and trust the exact **Loading main-session instructions**
   definition. It reads the selected file only for root SessionStart events
   `startup|resume|clear|compact`. `additionalContextLimit: 0`, together with the
   script's explicit byte limit, delivers the full text instead of allowing the
   default threshold to replace long input with an external file reference.
4. Confirm that a new root request receives the complete private instructions
   automatically before moving that material out of shared AGENTS. Shared AGENTS
   keeps engineering rules and worker boundaries. Do not remove existing
   main-session input prematurely.
5. Create a child with `fork_turns="none"` from a new main session and inspect the
   actual request or equivalent trusted evidence. Updating disk does not clear
   private AGENTS instructions already loaded by an older main session.

For a missing, blank, non-UTF-8 or oversized file, the hook reports an error and
returns `continue: false`. Verify the host's handling of cancellation for the
installed version. After disabling hooks, revoking trust or moving the file,
do not continue claiming automatic main-session loading works. The native
interface is documented in [Codex Hooks](https://learn.chatgpt.com/docs/hooks).
Use normal review in everyday operation, not the test-only hook-trust bypass.

## Recovery and removal

- Disabling or uninstalling the routing plugin affects future delegation;
  existing children still need to finish or be closed out.
- Restoring private instructions to shared AGENTS restores the previous exposure
  boundary. Stop new delegation, restore the original text and confirm the main
  session loads it, then remove this integration's SessionStart handler.
- Do not overwrite all of `hooks.json` with an old backup. Remove only the handler
  whose command points to `worker-routing/main_session.py`, retaining changes
  made by other sources since installation.
- Private files and backups remain under the user's control. The installer does
  not delete them; reinstalling the same path does not duplicate the handler.
  Review a changed definition again through the native trust flow.
