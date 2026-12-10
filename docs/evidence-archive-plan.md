# Staged evidence archival

This branch is a **reviewable migration candidate, not a production replacement**. It omits 951 bulk evidence files (5,976,723,081 bytes) that are already absent from the curated Pages branch. All source files and existing Pages paths remain. Some research programs, verifiers and historical links may depend on the omitted evidence; do not merge until the evidence is independently backed up and those dependencies are resolved.

The full original snapshot is commit `833d60a8f472658a77231fe9ecdac8ff8ff6a1bb`. The machine-readable [manifest](./evidence-archive-manifest.json) records every original path, byte count and Git blob SHA-1. Before merging, copy every file to separate durable research storage and verify it against the manifest. Keep reproduction commands and archive URLs with the reports. A reference to the original Git commit alone is not a separate backup and does not reduce repository storage. After independent archival, an authorized maintainer can plan a history/ref cleanup. Do not rewrite or delete shared refs before verifying the backup.

This staging branch does not change main, the deployed Pages site, or the repository's total Git object storage.
