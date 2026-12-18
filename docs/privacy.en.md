# Worker Routing privacy policy

[中文](privacy.md) · [Support](support.en.md) · [Terms](terms.en.md)

Worker Routing is maintained by Faye & Cove. The plugin consists of instructions and assets. It has no publisher-operated backend, sign-in, telemetry or analytics. Installing it sends the maintainers no copy of your prompts, files or worker results. Your host and the providers you use process data separately.

## What a task can share

- **Main agent and native workers.** Your host processes your request, relevant workspace content, instructions and tool results to perform and check the work. An authorized worker can receive an assignment, file paths, constraints and evidence from earlier tasks. The host can also attach project rules, tools or context. A short handoff alone cannot isolate a workspace.
- **Optional external workers.** If you set up and authorize the [ACP integration](acp-integration.en.md), it sends the work order and worker instructions to your configured adapter. That agent and its provider can process project content, command output and follow-up messages. File paths, code and logs can contain personal information. Limit access with your host's permissions and sandbox. The ACP permission setting controls responses to permission requests, not all file or network access.
- **Optional startup hook.** A separately installed [main-session hook](context.en.md) can add the contents of a file you select to the main session. Your host processes that text as session context. Disable the hook separately to stop future loading.

You can ask for a plan only, say “work solo” to keep a task with the main agent, or disable the plugin for future work. For a running job, check its status and confirm that it has stopped. Remove provider access through the relevant account or configuration. Keep secrets and unrelated personal data out of tasks.

## What stays on your machine

The optional ACP integration stores work orders, session identifiers, timestamps, outcome and usage records, output excerpts and sometimes diagnostic files in its private state directory. Its runtime keeps conversation history. These records support continuation, troubleshooting and the local Dispatch view. They can persist until you remove them. Closing a session or uninstalling the plugin leaves that history in place.

[Storage management](storage-management.en.md) lets you inspect local storage and explicitly clean eligible temporary files on supported platforms. The default seven-day threshold controls eligibility only. History, orders and receipts require separate management. Check for active work before removing local files. For copies held by a host or provider, use that service's retention settings and deletion process.

[Dispatch](dispatch.en.md) runs on the local machine. A downloaded share card includes aggregate counts, period, timezone, coverage and any text or credit you enter. Individual work orders and paths stay out of the generated statistics. Review your own text before sharing. Files you save remain where you put them until you remove them.

## Website and support

The [website](https://indeliblevivi.github.io/codex-worker-routing/) uses synthetic examples and has no access to your local Dispatch. [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection) logs visitor IP addresses for security.

If you contact us through [support](support.en.md), your GitHub handle and issue content are visible to the public. Maintainers use those details to investigate and answer reports. Posts can remain public indefinitely, including after an issue closes. Share only a redacted example. Use GitHub's controls or contact GitHub about removing sensitive content. GitHub's processing and retention are described in its [privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).
