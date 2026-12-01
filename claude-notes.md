# HawkDoc — Claude daily-PR notes

## Codebase map
- Stack: npm workspaces monorepo. `apps/web` React18+TS+Tailwind+Lexical+Vite (vitest); `apps/api` Node20+Express+Hocuspocus+Yjs, PostgreSQL (`pg`), Redis, JWT, Zod, vitest+supertest; `packages/shared`.
- API entry: `apps/api/src/index.ts`, app in `app.ts`, routes in `routes/{auth,documents,uploads}.ts`, `versions.ts` (Yjs delta history), `hocuspocus.ts`, `redis.ts`, schema `schema.sql`.
- Web: `apps/web/src` (components, hooks, lib/{docx,versions}, context/AuthContext).
- Branches: PR to `dev`, never `main`. Prefixes `enhancement/`, `bug/`, `feature/`. PR template at `.github/PULL_REQUEST_TEMPLATE.md`; update `CHANGELOG.md` [Unreleased] (### Fixed / ### Added).
- Commands (repo root): `npm ci` | `npm run lint` | `npm run typecheck` | `npm run build` | `npm test --workspaces --if-present` (pipe to `tail`; web = 251 tests, api = 131).
- API tests are integration tests and need PostgreSQL + Redis. In the cloud sandbox (root, no docker) this works:
  `service postgresql start; su postgres -c "psql -c \"CREATE USER hawkdoc PASSWORD 'password' SUPERUSER\" -c 'CREATE DATABASE hawkdoc OWNER hawkdoc'"; PGPASSWORD=password psql -h 127.0.0.1 -U hawkdoc hawkdoc -f apps/api/src/schema.sql; redis-server --daemonize yes`
- Commit hook (husky + lint-staged) runs typecheck + eslint; commits are slow-ish but fine.
- `gh` CLI is unavailable; use the GitHub MCP tools (`mcp__github__*`, load via ToolSearch). Local `origin` only has main + the session branch until you `git fetch origin dev`.
- CronCreate in a cloud session is session-only (dies with the session, 7-day expiry) and has no email/push or timezone options; the local tz is UTC (9:00 IST = `30 3 * * *`).

## Backlog
- [ ] (bug/hardening) Add unique index on `LOWER(email)` in schema.sql once safe (see PR #27 risks). Caveat: auth.email.test.ts inserts legacy case-only duplicates directly, so the index would break those tests; needs a guarded DO block + test rework.
- [ ] (enhancement) Web: no toast system exists; PR #35 added an inline alert in EditorToolbar for upload errors. Consider a shared toast for other silent `console.error` paths.
- [ ] (enhancement) Consider a Redis-backed rate limiter for multi-instance deployments (`TRUST_PROXY` env now exists, PR #32).
- [ ] (enhancement, blocked on PR #84) Sidebar document list: arrow-key (roving tabindex) navigation so Tab doesn't stop on every document (follow-up to PR #84).
- [ ] (bug, verify) Sidebar rename: if a browser fires blur when the input unmounts after Escape, the stale onBlur→commitEdit may still commit the cancelled rename. Not reproducible in jsdom.

- [ ] (bug, verify) Existing titles containing newlines (saved before PR #86) are shown as-is; consider normalising on load.

## History
- 2026-09-30 | bug | bug/case-insensitive-email | https://github.com/hawk-doc/hawkdoc/pull/27 | open, awaiting owner review (first run with memory; recent history: #23 enhancement/tests, #24-26 features)
- 2026-10-01 | enhancement | enhancement/reject-empty-document-update | https://github.com/hawk-doc/hawkdoc/pull/28 | open, awaiting owner review (empty PATCH now 400)
- 2026-10-03 | bug | bug/require-auth-uploads | https://github.com/hawk-doc/hawkdoc/pull/30 | open, awaiting owner review (uploads require auth; test run of the schedule)
- 2026-10-04 | enhancement | enhancement/rate-limit-auth | https://github.com/hawk-doc/hawkdoc/pull/31 | open, awaiting owner review (in-memory per-IP limiter on login/register; test run of the schedule)
- 2026-10-05 | bug | bug/trust-proxy-rate-limit | https://github.com/hawk-doc/hawkdoc/pull/32 | open, awaiting owner review (TRUST_PROXY env; test run of the schedule)
- 2026-10-07 | enhancement | enhancement/guard-prune-versions | https://github.com/hawk-doc/hawkdoc/pull/34 | open, awaiting owner review (advisory lock in pruneVersions; test run of the schedule)
- 2026-10-08 | bug | bug/surface-image-upload-errors | https://github.com/hawk-doc/hawkdoc/pull/35 | open, awaiting owner review (upload errors shown in toolbar; test run of the schedule)
- 2026-10-09 | enhancement | enhancement/surface-export-errors | https://github.com/hawk-doc/hawkdoc/pull/36 | open, awaiting owner review (PDF/Word export errors shown in banner; test run of the schedule)
- 2026-10-13 | bug | bug/surface-copy-markdown-errors | https://github.com/hawk-doc/hawkdoc/pull/39 | open, awaiting owner review (Copy as Markdown failures shown in toolbar alert; test run of the schedule)
- 2026-10-14 | enhancement | enhancement/surface-version-preview-errors | https://github.com/hawk-doc/hawkdoc/pull/40 | open, awaiting owner review (document-store action failures shown in an App banner; slug is a misnomer; test run of the schedule)
- 2026-10-15 | bug | bug/surface-version-preview-parse-errors | https://github.com/hawk-doc/hawkdoc/pull/41 | open, awaiting owner review (PreviewBoundary around version preview; unrenderable version shows alert + Restore disabled; user asked why no PR, so run manually; slug is a misnomer)
- 2026-10-18 | enhancement | enhancement/surface-create-document-error | https://github.com/hawk-doc/hawkdoc/pull/45 | open, awaiting owner review (create-document failure shown in actionError banner; create() no longer rejects; test run of the schedule)
- 2026-10-20 | bug | bug/editor-lexical-onerror | https://github.com/hawk-doc/hawkdoc/pull/47 | open, awaiting owner review (Lexical onError now shows the actionError banner; test run of the schedule)
- 2026-10-21 | enhancement | enhancement/rate-limit-headers | https://github.com/hawk-doc/hawkdoc/pull/48 | open, awaiting owner review (RateLimit-* headers on auth limiter; test run of the schedule)
- 2026-10-23 | bug | bug/limit-password-length | https://github.com/hawk-doc/hawkdoc/pull/49 | open, awaiting owner review (register rejects passwords >72 bytes; test run of the schedule)
- 2026-10-24 | enhancement | enhancement/auth-password-length-hint | https://github.com/hawk-doc/hawkdoc/pull/50 | open, awaiting owner review (sign-up form warns/blocks passwords >72 bytes; test run of the schedule)
- 2026-10-26 | bug | bug/login-timing-unknown-email | https://github.com/hawk-doc/hawkdoc/pull/51 | open, awaiting owner review (dummy bcrypt compare for unknown email; test run of the schedule)
- 2026-10-27 | enhancement | enhancement/document-allowed-origins | https://github.com/hawk-doc/hawkdoc/pull/52 | open, awaiting owner review (ALLOWED_ORIGINS added to api .env.example + CHANGELOG; test run of the schedule)
- 2026-10-28 | bug | bug/disconnect-keeps-updated-at | https://github.com/hawk-doc/hawkdoc/pull/53 | open, awaiting owner review (persistOnDisconnect no longer bumps updated_at for unchanged state; test run of the schedule)
- 2026-10-29 | enhancement | enhancement/warn-empty-allowed-origins | https://github.com/hawk-doc/hawkdoc/pull/54 | open, awaiting owner review (createApp warns when ALLOWED_ORIGINS is empty; test run of the schedule)
- 2026-10-30 | bug | bug/trashed-doc-flush | https://github.com/hawk-doc/hawkdoc/pull/55 | open, awaiting owner review (periodic Redis flush no longer bumps updated_at for unchanged state; persistDocState moved to hocuspocus.ts; slug is a misnomer; test run of the schedule)
- 2026-10-31 | enhancement | enhancement/hocuspocus-onchange-delta | https://github.com/hawk-doc/hawkdoc/pull/56 | open, awaiting owner review (onChange -> debounced onStoreDocument + bufferDocState; slug is a misnomer; test run of the schedule)
- 2026-11-01 | bug | bug/reject-blank-document-title | https://github.com/hawk-doc/hawkdoc/pull/57 | open, awaiting owner review (API rejects whitespace-only titles, trims; test run of the schedule)
- 2026-11-02 | enhancement | enhancement/cache-uploads | https://github.com/hawk-doc/hawkdoc/pull/58 | open, awaiting owner review (immutable Cache-Control on /uploads; test run of the schedule)
- 2026-11-03 | bug | bug/client-errors-not-500 | https://github.com/hawk-doc/hawkdoc/pull/59 | open, awaiting owner review (malformed/oversized body now 400/413, not 500; test run of the schedule)
- 2026-11-04 | enhancement | enhancement/tab-title-follows-document | https://github.com/hawk-doc/hawkdoc/pull/60 | open, awaiting owner review (useDocumentTitle hook: tab title = "<doc> — HawkDoc"; test run of the schedule)
- 2026-11-05 | bug | bug/get-document-buffered-state | https://github.com/hawk-doc/hawkdoc/pull/61 | open, awaiting owner review (GET /documents/:id prefers Redis buffer over stale column; test run of the schedule)
- 2026-11-06 | enhancement | enhancement/autosave-flush-on-pagehide | https://github.com/hawk-doc/hawkdoc/pull/62 | open, awaiting owner review (useAutoSave flushes on pagehide; test run of the schedule)
- 2026-11-07 | bug | bug/trim-register-name | https://github.com/hawk-doc/hawkdoc/pull/63 | open, awaiting owner review (register trims name, blank name -> 400; test run of the schedule)
- 2026-11-08 | enhancement | enhancement/case-insensitive-bearer-scheme | https://github.com/hawk-doc/hawkdoc/pull/64 | open, awaiting owner review (Bearer scheme matched case-insensitively; test run of the schedule)
- 2026-11-09 | bug | bug/trim-version-label | https://github.com/hawk-doc/hawkdoc/pull/65 | open, awaiting owner review (version label trimmed before max-length check; test run of the schedule)
- 2026-11-10 | enhancement | enhancement/api-security-headers | https://github.com/hawk-doc/hawkdoc/pull/66 | open, awaiting owner review (nosniff on all API responses, X-Powered-By disabled; test run of the schedule)
- 2026-11-11 | bug | bug/find-replace-advance | https://github.com/hawk-doc/hawkdoc/pull/67 | open, awaiting owner review (Replace advances past replaced hit; listener skips selection-only updates instead of NAVIGATE_TAG; test run of the schedule)
- 2026-11-12 | enhancement | enhancement/code-block-copy-feedback | https://github.com/hawk-doc/hawkdoc/pull/68 | open, awaiting owner review (code block Copy shows 'Copy failed', single restartable timer, cleanup on unmount; test run of the schedule)
- 2026-11-13 | bug | bug/bubble-menu-scroll | https://github.com/hawk-doc/hawkdoc/pull/69 | open, awaiting owner review (BubbleMenu repositions on scroll/resize via rAF; first BubbleMenu tests; test run of the schedule)
- 2026-11-14 | enhancement | enhancement/code-header-tailwind | https://github.com/hawk-doc/hawkdoc/pull/70 | open, awaiting owner review (CodeHeader inline styles -> Tailwind arbitrary classes; CodeHeader tests; test run of the schedule)
- 2026-11-15 | bug | bug/slash-menu-swallows-keys | https://github.com/hawk-doc/hawkdoc/pull/71 | open, awaiting owner review (key handlers registered only while commands match; first SlashCommandMenu tests; test run of the schedule)
- 2026-11-16 | enhancement | enhancement/slash-menu-scroll-wrap | https://github.com/hawk-doc/hawkdoc/pull/72 | open, awaiting owner review (slash menu: selection scrolls into view, arrows wrap, menu's own scroll no longer closes it, arrows preventDefault; #71 merged; test run of the schedule)
- 2026-11-17 | bug | bug/ime-enter-submits | https://github.com/hawk-doc/hawkdoc/pull/73 | open, awaiting owner review (Enter/Escape ignored during IME composition in InputDialog, Sidebar rename, Find/Replace; lib/keyboard.ts isComposingKey; #72 merged; test run of the schedule)
- 2026-11-18 | enhancement | enhancement/theme-storage-os-sync | https://github.com/hawk-doc/hawkdoc/pull/74 | open, awaiting owner review (useTheme follows OS until toggled, saves only on toggle, storage guarded; test run of the schedule)
- 2026-11-20 | bug | bug/image-delete-node-selection | https://github.com/hawk-doc/hawkdoc/pull/75 | open, awaiting owner review (useDeleteOnSelection checks NodeSelection, removes all selected nodes, preventDefault; no 11-19 run found; test run of the schedule)
- 2026-11-21 | enhancement | enhancement/prepaint-theme | https://github.com/hawk-doc/hawkdoc/pull/76 | open, awaiting owner review (inline pre-paint theme script in index.html mirrors useTheme; test runs the script; test run of the schedule)
- 2026-11-22 | bug | bug/image-error-state | https://github.com/hawk-doc/hawkdoc/pull/77 | open, awaiting owner review (ImageNode broken state via React state + Tailwind, clears on load; first ImageNode tests; test run of the schedule)
- 2026-11-23 | enhancement | enhancement/input-dialog-dark-mode | https://github.com/hawk-doc/hawkdoc/pull/78 | open, awaiting owner review (InputDialog dark: classes, Tab trap, focus return, role=dialog; #76 merged; test run of the schedule)
- 2026-11-24 | bug | bug/escape-closes-dialog-only | https://github.com/hawk-doc/hawkdoc/pull/79 | open, awaiting owner review (Escape in ConfirmDialog/InputDialog no longer also closes VersionHistoryPanel/Sidebar/focus mode; first ConfirmDialog tests; test run of the schedule)
- 2026-11-25 | enhancement | enhancement/input-dialog-accessible-name | https://github.com/hawk-doc/hawkdoc/pull/80 | merged (dialog aria-labelledby title + aria-describedby message via useId; #78/#79 merged; test run of the schedule)
- 2026-11-26 | bug | bug/auth-modal-escape | https://github.com/hawk-doc/hawkdoc/pull/81 | merged (AuthModal Escape via window capture + stopImmediatePropagation; test run of the schedule)
- 2026-11-27 | enhancement | enhancement/auth-modal-dialog-a11y | https://github.com/hawk-doc/hawkdoc/pull/82 | merged (AuthModal role=dialog + aria-labelledby, Tab trap, focus return, close aria-label; test run of the schedule)
- 2026-11-28 | bug | bug/find-replace-ime-escape | https://github.com/hawk-doc/hawkdoc/pull/83 | open, awaiting owner review (find panel capture-phase listener skips IME composing keys; isComposingKey accepts native events; first FindReplacePlugin tests; #82 merged; test run of the schedule)
- 2026-11-29 | enhancement | enhancement/sidebar-keyboard-access | https://github.com/hawk-doc/hawkdoc/pull/84 | open, awaiting owner review (doc names are buttons: Enter opens, F2 renames, focus returns after rename, aria-current, delete aria-label; #83 merged; test run of the schedule)
- 2026-11-30 | bug | bug/sidebar-rename-escape | https://github.com/hawk-doc/hawkdoc/pull/85 | merged (rename input Escape stopPropagation so drawer stays open; durable routine creation not possible from cloud session, see map; test run of the schedule)

- 2026-12-01 | enhancement | enhancement/title-enter-to-body | https://github.com/hawk-doc/hawkdoc/pull/86 | open, awaiting owner review (DocumentTitle component: Enter focuses body, pasted newlines -> spaces, refit height on value change, aria-label; #85 merged; test run of the schedule)

## Lessons
- `git ls-remote --heads origin` first: the local clone only knows main; `dev` and all other branches must be fetched.
- Don't read the huge `list_pull_requests` output directly; it is persisted to a file — parse with python for number/head/title.
- After `cd` into subdirs the working directory persists; use absolute paths / `cd /home/user/hawkdoc`.
- Code on `dev` is already well hardened (zod everywhere, ownership checks); bugs are subtle — read `routes/auth.ts`, uploads, and web upload/auth code rather than running checks (all green at start).
- Scheduled-run sessions: CronCreate rejects `CRON_TZ=` prefixes (5 fields only); can't be named or given notifications, so the "HawkDoc daily PR" schedule must be set up by the owner in the routines UI.
- `listDocs` test helper returns titles only; use `GET /api/documents/:id` (`updatedAt`) for timestamps.
- The "HawkDoc daily PR" schedule was created via CronCreate (id 454aa911, `30 3 * * *`, session-only, no email/push); owner should still set up the real routine in the UI.
- (2026-10-04, `30 3 * * *`) again session-only; the owner must still create the real routine in the UI. Run `npm test --workspace=apps/api` separately: `--workspaces` output tails only the web results.
- Root `npm run lint/typecheck` only cover web; run `npm run typecheck --workspace=apps/api` too (api has no lint script; lint-staged covers it on commit). (2026-10-05) is again session-only.
- 2026-11-01: Whitespace-only title bug fixed (PR #57). Ideas left: unique LOWER(email) index; Redis-backed rate limiter.
- 2026-11-02: Static asset headers live in app.ts `express.static` options. Full api run ~2 min incl. pg/redis setup.
- 2026-11-03: Global error handler in app.ts now honors 4xx from body-parser. `npm ci` takes ~2 min: start it in background right away.
- 2026-11-04: `pgrep -f "npm ci"` matches its own shell; check the log file instead. Web-only run (~4 min) needs no DB. Ideas left: web tab title done; Redis rate limiter; unique LOWER(email) index.
- 2026-11-05: Bug source: inconsistency between routes (GET /:id ignored Redis buffer while duplicate/versions used it). Api suite 118 tests ~45s; `npm ci` ~3 min, start in background.
- 2026-11-06: Save path is localStorage (sync), so unload flush is safe. Ideas left: pagehide-like flush for other debounced writes; toast system.
- 2026-11-07: Bug source: schemas that validate before trimming (check other `z.string().min(1)` fields). `npm ci` (~3 min) finishes after `husky`; wait on node_modules/.bin/vitest, not pgrep. Ideas left: Bearer scheme match is case-sensitive in middleware/auth.ts.
- 2026-11-08: Unused imports in new test files fail api typecheck (TS6133): run it before committing. Ideas left: other `z.string().min(1)` fields validated before trim.
- 2026-11-09: Don't `git checkout -B` a placeholder branch name then rename: push only once, after naming. validate-before-trim sweep of api zod strings is now complete.
- 2026-11-10: Api run (npm ci + pg/redis + 131 tests) ~4 min. Ideas left: other hardening headers (helmet-like) are done except HSTS (belongs at the proxy).
- 2026-11-11: Web components with untested logic (FindReplacePlugin, SlashCommandMenu, BubbleMenu) are a good bug source. Component exports other than components fail lint (react-refresh): put helpers in `lib/`. Lexical merges tags of batched updates, so don't use tags to skip updates; jsdom needs `Element.prototype.scrollIntoView` stubbed.
- 2026-11-12: CodeBlockPlugin CopyButton now tested; jsdom has no jest-dom matchers — compare `textContent`. Ideas left: CodeHeader inline styles -> Tailwind; SlashCommandMenu/BubbleMenu untested.
- 2026-11-13: Lexical components can be tested with a bare `createEditor()` (no root element) + mocked `window.getSelection`; `{ discrete: true }` updates fire listeners synchronously. Verify new tests fail by `git stash push <file>`.
- 2026-11-14: Remaining non-Tailwind `style=` uses in web are dynamic (positions, CSS vars, font previews) or react-pdf: leave them. Verify Tailwind arbitrary classes by grepping `apps/web/dist/assets/*.css` after build. Web tests now 253.
- 2026-11-15: `editor.dispatchCommand` returns the handled boolean: an easy way to test Lexical key handlers. dev still shows 253 web tests (open PRs aren't merged).
- 2026-11-16: Web tsconfig lib < ES2022: no `Array.prototype.at` in tests. vitest `mock.contexts` gives `this` of each call. Web tests now 258 on this branch.
- 2026-11-17: fireEvent.keyDown accepts `isComposing`/`keyCode` in jsdom. Web tests now 260 on this branch.
- 2026-11-18: Test setup's matchMedia stub is static: override `window.matchMedia` per test and restore it. Web tests now 265 on this branch.
- 2026-11-20: Hooks using `useLexicalComposerContext` can be tested with `vi.mock('@lexical/react/LexicalComposerContext')` + `renderHook`; dispatch key commands inside `editor.update(..., {discrete:true})`. Web tests now 273 on this branch.
- 2026-11-21: index.html inline scripts can be tested by reading the file with node:fs and running the script via `new Function`. Web tests now 274 on this branch.
- 2026-11-22: DecoratorNode components test well via `editor.update(() => $createXNode().decorate(editor), {discrete:true})` + render, mocking `useLexicalNodeSelection`. Web tests now 276 on this branch.
- 2026-11-23: Focus-restore effects must be declared before autofocus effects (effects run in order). Close button precedes the input in tab order. Web tests now 278 on this branch.
- Setup prompt keeps firing daily: there is no durable routine tool here (CronCreate is session-only, no name/CRON_TZ/email/push), so don't create one; tell the owner to create/fix the real routine in the claude.ai UI.
- 2026-11-24: Document-level Escape listeners (VersionHistoryPanel, Sidebar, Editor focus mode) fire under modals; modals should use window capture + stopImmediatePropagation (ShortcutsDialog pattern). Ideas left: AuthModal Escape uses document bubble too. Web tests now 282 on this branch.
- 2026-11-25: getByLabelText matches every element labelled by an id (dialog + input) — use getByRole(role,{name}). Web-only change: lint+typecheck+build+web tests ~3 min after `npm ci` (~40s today). Web tests now 283 on this branch.
- 2026-11-26: AuthModal tests mock useAuth; Escape test copies ConfirmDialog's panelUnderneath helper. Web tests now 285 on this branch.
- 2026-11-27: All modals now have dialog a11y; next a11y candidates: Sidebar drawer / VersionHistoryPanel focus handling. Web tests now 288 on this branch.
- 2026-11-28: FindReplacePlugin's document capture listener stopPropagation()s Escape while open, so doc-bubble listeners never see it (no leak) but input handlers don't run either. Plugin tests: mock composer context with bare createEditor(); open via keyDown(document,{key:'f',ctrlKey:true}). Web tests now 291 on this branch.
- 2026-11-29: Backlog had a stale item (Sidebar/VersionHistoryPanel focus already on dev): grep before picking. jsdom has no `CSS.escape`; match `dataset` instead of building selectors. Rename the local branch before the first push. Web tests now 297 on this branch.
- 2026-11-30: React synthetic e.stopPropagation() stops native bubbling to document listeners (React 17+ root delegation), so it is enough for input-level Escape vs doc-level listeners. Web tests now 293 on dev+this branch.
- 2026-12-01: `gh api` (REST) works in this session (create PRs with `gh api repos/hawk-doc/hawkdoc/pulls -f ... -F body=@file`). Editor.tsx has no tests: extract small components (DocumentTitle) to test. Web tests now 300 on this branch. Again no durable routine tool: owner must create the routine in the UI.
