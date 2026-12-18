# ACP batch commands

Use the swarm skill's batch reference for admission, scheduling and recovery.
Start with one coordinator-authored order spec. Bind each dependency to the
exact predecessor reports or artifacts the successor needs. Use the commands
below separately, with the manifest from `prepare` and the ID from the batch
handle.

```sh
node "$ENTRY" prepare --config "$CONFIG" --spec "$SPEC" --out "$DIR"
node "$ENTRY" batch --config "$CONFIG" --manifest "$MANIFEST" --start-handle "$BATCH_HANDLE" --compact
node "$ENTRY" collect --config "$CONFIG" --batch "$BATCH_ID" --compact
node "$ENTRY" collect --config "$CONFIG" --batch "$BATCH_ID" --compact --cursor "$CURSOR"
node "$ENTRY" collect --config "$CONFIG" --batch "$BATCH_ID" --job "$JOB_ID"
node "$ENTRY" collect --config "$CONFIG" --batch "$BATCH_ID" --impacts "$JOB_ID"
```

`prepare` writes one order file per item and a batch manifest. The output
directory (`--out`) is optional. Preparation launches nothing. Batch admission
checks each generated job again.

Give `batch --start-handle` a fresh private path. The runner writes the batch ID
and index location after creating the initial index and before launching any
child. A failed handle write aborts the batch before launch. The handle
identifies the batch and carries no progress notifications.

Launch a successor only from validated, complete reports and selected present
artifacts. Failed, missing, mismatched or unconfirmed predecessors block it.
Keep waiting and blocked jobs distinct from missing or never-started work.
Never pass a clipped excerpt to a successor.

`batch --compact` returns a bounded page of terminal results. Use the read-only
`collect --compact` to page through results as jobs settle. Set `--limit` and
`--max-bytes` as needed and pass the returned cursor to `collect --compact --cursor`.
The byte budget covers the whole page, including metadata. Use `collect --job`
for one complete settled result or `collect --impacts` for its bounded decision
impacts. Plain `batch` and `collect` retain their full legacy responses.
