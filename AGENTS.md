# Shared plugin repository

Each directory under packages/ is an independently installable World API 6 package. Keep package names and versions independent. The repository root is private and must never be published to npm.

Keep deployment data, credentials, personal figure media, conversation exports, absolute machine-specific paths, caches and runtime binaries out of Git and published archives. Use isolated temporary fixtures. The owner-authorized Lulu profile and its approved preview stills and Coo Home activity screenshots are public examples; keep other personal media outside the repository. Do not change a person's running Coopanion to test repository changes.

Read package-specific AGENTS.md files before editing those packages. Preserve each package's license. Shared documentation must explain that one repository does not make the plugins depend on each other.

Before release run npm run describe, npm run check, npm test and npm run pack:check. Inspect the exact archives and staged diff. Stage explicit paths. Publishing and market synchronization require the person's instructions; a repository move must not silently publish npm versions, archive old repositories, or change existing installations.

The owner has granted standing authorization to publish verified updates to publicly maintained plugins on GitHub Releases and npm, and request official market synchronization. Once the change is confirmed effective and the required checks pass, complete these release steps without asking for separate confirmation. Keep release versions, assets and tags specific to each affected plugin.

This standing preference applies to cortico-world-wardrobe-studio, cortico-world-lulu and cortico-world-coo-home. When an update is ready, finish its verified release channels rather than stopping after a Git push. The owner completes npm login and any required browser authentication personally; initiate the normal npm web login flow and hand it to them, then resume publication after verifying the signed-in account. Never request passwords or tokens in chat or store them in this repository. Check registry versions and published archive integrity, skip already-published identical versions, and report any channel still pending separately.

For the owner's authorized live installations of publicly released plugins, install the verified published npm version rather than a local link or working checkout. Publish and verify first, then install that exact version through the host installer and verify the loaded version and archive contents. Keep source checkouts for isolated development only; preserve existing profiles, figures and settings during migration.

## Engineering & Code Quality Principles

Write readable, idiomatic multi-line JavaScript (2-space indentation, one statement per line, clear control flow instead of deeply nested ternaries). Never hand-minify source files or inline large base64 blobs into hand-maintained UI logic.

Apply strict fail-closed validation at external untrusted boundaries (LLM tool arguments, network responses, file imports), not against the plugin's own persisted local saves. Save loaders must sanitize and self-heal non-critical drift (for example, snapping an unwalkable saved coordinate back to `spawn`, dropping an obsolete routine step or removed catalog item from in-flight tasks, and trusting settled historical transaction amounts) rather than bricking the user's save when gameplay numbers, prices, yields or colliders evolve.

Keep persistence and idempotency proportional to a local single-user desktop companion: avoid redundant multi-file stores, hardware `fsync` on routine ticks, high-frequency disk polling, and large persisted RPC receipt tables when bounded in-memory deduplication suffices. Write tests against behavioral contracts rather than locking down exact item counts or balance tables.
