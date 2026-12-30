# Repository Guidelines

- Generic and shared helpers live in `/src/shared/utils`, grouped by concern where useful (for example `formatting`, `media`, and `stats`).
- Server infrastructure lives in `/src/server/core`.
- Frontend presentation and browser integrations live in `/src/client`.
- Server domains under `/src/server/domain/<feature>` (as well as `/src/server/mcp` and `/src/server/tasks`) use plain exported functions:
  `*.reads.ts` for pure read queries, `*.mutations.ts` for writes/transactions/state validation, and `*.service.ts` only for complex
  orchestration (multi-domain workflows, external APIs, caching, emails, image generation). Callers use namespace imports (e.g.
  `import * as fooReads from "..."`) instead of barrel `index.ts` files.
- Polymorphic media modules under `/src/server/domain/media/*` expose `definition` / `reads` / `mutations` / `statistics` /
  `achievements` / `monthlyActivity` / `searchCatalog` / `createImportMatcher` behind `getMediaModule()`.
- Reserve `lazy()`(`src/server/core/lazy.ts`) for initialized infrastructure singletons (cache, API clients, providers, media modules,
  matcher/catalog indexes).
- Shared media definitions live in `/src/shared/media-definitions` and own media characteristics, capabilities, and allowed statuses.
- Server media definitions live beside their media modules in `/src/server/domain/media/*/*.definition.ts` (with base types in
  `/src/server/domain/media/base/media.definition.ts`) and own persistence, SQL expressions, ingestion, snapshot projections, and policies.
- Keep tests beside their modules and use direct imports when moving code; do not leave forwarding modules at the old paths.
- Do not build the project unless explicitly asked.
- Create tests only when they are truly necessary.
- Avoid creating functions that are used only once when possible. First look for an existing function that already works or can be lightly
  modified to support the use case.
- Do not use overly defensive programming. Add checks where necessary; otherwise, trust the types.
- Never use the `Sparkles` icon from `lucide-react`.
- After creating the feature, fix, refactor, etc. give me the name of the commit using a conventional commit message.

- For troubleshooting authenticated pages with existing dev data, use the normal dev server (`bun run dev`) and open
  `/login` at the configured `VITE_BASE_URL` (default `http://localhost:3000`) in the browser you control. Sign in with
  `browser@example.invalid` / `BrowserDevPassword!`. Create this persistent, verified user once with `bun run dev:user`
  if it does not exist. This command uses the database configured in `.env`; use it only with the local dev database.
  The account has the normal `user` role, so private profiles still require permission. Changes through this server persist
  in the dev database. Prefer this workflow for troubleshooting existing users and media. Stop any dev server you started when finished.

- Automated browser tests use `bun run test:e2e`. Stop any dev server you started when finished.
