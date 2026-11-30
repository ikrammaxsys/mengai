# Instructions for coding agents

These instructions apply to the entire repository. Follow any more specific instructions found in a subdirectory.

## Working safely

- Read the relevant code and documentation before changing behavior. Check the current worktree first and preserve unrelated user changes.
- Keep edits surgical and within the requested scope. Do not reformat or regenerate unrelated files.
- Never include secrets, local environment files, private cookies, runtime data, or credentials in changes or output.
- Do not commit generated output (`dist/`) or runtime content from `cache/`, `logs/`, or `server/data/`.
- Do not add a dependency unless the task needs it; do not claim validation succeeded unless you ran it.

## Project structure and design

- `client/` contains the browser application, Three.js rendering, UI, and client-side input.
- `server/` contains the Node.js WebSocket/API server and authoritative multiplayer/gameplay logic.
- `shared/` contains contracts, configuration, and logic used by both client and server.
- `scripts/` contains TypeScript checks and integration/smoke tests invoked by the npm scripts.
- Follow the existing TypeScript style and strict compiler settings. Prefer explicit types and existing helpers over casts or duplicate logic.
- Treat all client messages and state as untrusted. Enforce multiplayer rules and validate inputs on the server; update the client and server together when changing a protocol contract.
- Preserve existing keyboard, touch, reconnect, and multiplayer behavior unless the task explicitly changes it. Consider both desktop and touch flows for relevant UI/input changes.
- Update directly affected documentation and tests with behavior changes. Keep protocol and configuration documentation aligned with the implementation.

## Validation

Use the repository's existing commands:

```sh
npm run build
npm test
```

Run the smallest applicable check during development, then run the relevant final checks. `npm run build` performs `tsc --noEmit` followed by a Vite build. `npm test` runs the configured test scripts, including the WebSocket smoke test. There is no configured lint script.

For changes that affect real-time interactions, manually exercise the affected path in the running app when practical. Multiplayer flows should be checked with multiple clients; input and layout changes should be checked on touch devices or emulation when relevant.

## Reporting results

Summarize what changed and list the exact checks run. Clearly report failures, skipped checks, and any remaining limitations. Do not describe an unrun manual check as verified.
