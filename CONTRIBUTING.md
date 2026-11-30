# Contributing to Mengai

Thanks for helping improve Mengai! Contributions of bug fixes, gameplay features, documentation, and tests are welcome.

## Before you start

- For a large change or new feature, open an issue or discussion first so we can agree on the approach. For a small, clear bug fix, you can go straight to a pull request.
- Check existing issues and code before starting work to avoid duplicating effort.
- Keep changes focused. Explain any behavior or protocol changes and update relevant documentation.
- Be respectful and constructive in issues and code review. Give feedback about the work, not the person.

## Set up the project

Requirements: Node.js 20 or newer and npm.

```sh
npm install
npm run dev
```

See the [README](README.md) for local setup, configuration, and gameplay details. The project runs a Vite client and a Node.js WebSocket server; the development command starts both.

## Make and verify your change

1. Create a branch for your change.
2. Follow the existing TypeScript and project patterns. Keep strict typing; avoid adding dependencies unless they are needed.
3. Add or update a focused test when changing behavior.
4. Run the checks relevant to your change:

   ```sh
   npm run build
   npm test
   ```

   `npm run build` runs the TypeScript check and Vite production build. `npm test` runs the project test scripts and WebSocket smoke test.
5. For gameplay or UI changes, run the app and check the affected flow. For multiplayer behavior, verify with at least two browser tabs when practical; check touch behavior too when controls or layout are affected.
6. Review your diff before submitting. Do not include generated build output, local data, logs, caches, credentials, or unrelated changes.

## Pull requests

Open a pull request against the repository's default branch. Include:

- A short description of the problem and the solution.
- The relevant issue link, if one exists.
- Tests and manual checks you ran, including any that could not be run.
- Screenshots or a short recording for visible UI changes, when useful.
- Any configuration, migration, or compatibility notes.

Keep the pull request focused and update it in response to review. If your change affects a WebSocket message or shared gameplay rule, describe the compatibility impact and update both the client and server as needed.

## Project-specific guidance

- The server is authoritative for multiplayer state and validates client requests. Do not rely on client-side checks as a security or gameplay boundary.
- Shared types and gameplay rules belong in `shared/` where appropriate. Keep client/server protocol handling consistent.
- Keep secrets in local environment configuration, never in source, screenshots, logs, or pull requests. `.env.example` is the place for documenting required variable names with safe placeholder values.
- Runtime files and local data under `cache/`, `logs/`, and `server/data/` should not be submitted.

## License and contributions

There is no repository-level `LICENSE` file at the time of writing. Do not assume a license or grant additional rights on behalf of the project. The project maintainers should add a license and clarify contribution terms before accepting contributions under an open-source license.
