# Changelog

All notable changes to HawkDoc will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Security
- `POST /api/auth/login` and `/register` are rate limited per client IP (20 requests per 15 minutes each by default; `AUTH_RATE_LIMIT_MAX` and `AUTH_RATE_LIMIT_WINDOW_SEC`). Over the limit the API answers 429 with a `Retry-After` header. The counter is in memory, per API process

### Changed
- Slash `/` menu: commands are also found by their other common names, such as `/ol`, `/hr`, `/text`, `/blockquote`, `/snippet` or `/title`, which used to find nothing. Commands whose own name matches still come first
- The table action menu works from the keyboard: Alt+F10 in a table cell moves to it, the arrow keys, Home and End move between its buttons, Enter or Space adds or deletes the row or column, and Esc goes back to the cell. It used to be reachable by mouse only. The shortcut is listed in the keyboard shortcuts dialog
- HTML export writes clean, semantic HTML built from the document instead of a copy of the live editor: no editor wrappers, classes or selection outlines. Underline and strikethrough now show in the exported file, page breaks start a new page when it is printed, and template variables keep their `{{name}}` text, also when copied as HTML
- Images survive copy and paste as HTML: copying an image out of the editor now puts an `<img>` with its URL and alt text on the clipboard (it used to be an empty `<div>`), and pasting HTML with `http(s)` or `/uploads/...` images inserts image blocks instead of dropping them. Base64 `data:` images (e.g. embedded in .docx files) and other schemes are still skipped, since images are stored by URL only
- Typing `---`, `***` or `___` followed by a space on an empty line now inserts a divider, as the slash menu's Divider shortcut promised (it used to stay as plain text). Markdown export and "Copy as Markdown" keep dividers as `***` instead of dropping them to a blank line
- The floating formatting menu over selected text works from the keyboard: Enter or Space on a focused button (Bold, Italic, Underline, Strikethrough, Inline code, Link) now applies the format or opens the link dialog, instead of doing nothing
- The main editor toolbar is announced as an "Editor toolbar", its icon-only buttons (undo/redo, formatting, alignment, image, focus mode) have accessible names, and the Bold/Italic/Underline/Strikethrough/Inline code/Link buttons report whether their format is on (`aria-pressed`)
- HTML export now includes a viewport meta tag and minimal inline styles (readable width, headings, lists, quotes, code, tables, images, template-variable chips, print), so the exported file reads well on its own and on phones
- The floating formatting menu that appears over selected text is announced as a "Text formatting" toolbar, each button has a name and reports whether its format is on (`aria-pressed`), and the Bold/Italic/Underline tooltips show their keyboard shortcut like the main toolbar
- The table action menu (add/delete row and column) follows dark mode instead of showing a white panel, and screen readers announce it as a "Table actions" toolbar with a full name for each button (e.g. "Delete column" instead of "Row"/"Col")
- The document title stays on one line: Enter moves the cursor into the document body instead of adding a line break, pasted line breaks become spaces, the field resizes to fit when switching to a document with a long title, and screen readers announce it as "Document title"
- API responses carry `X-Content-Type-Options: nosniff` and no longer send the `X-Powered-By: Express` header
- The API accepts the `Bearer` auth scheme in any letter case (`bearer <token>`), as RFC 7235 requires, instead of answering 401
- The code block "Copy" button now shows "Copy failed" when the clipboard is unavailable or the write is rejected (instead of silently doing nothing), keeps "Copied!" visible for the full 2 seconds after repeated clicks, and no longer updates state after the block is removed
- Closing or reloading the tab within a moment of typing now saves the pending edit instead of dropping it (auto-save flushes on `pagehide`)
- The input dialog (insert link, variable name, version name) follows dark mode like the confirm dialog, keeps Tab focus inside itself while open, returns focus to what was focused before it opened, and is announced as a modal dialog
- Slash `/` menu: arrow keys wrap around at the ends of the list, the selected command scrolls into view when it is below the menu's visible area, scrolling the menu itself no longer closes it, and arrow keys no longer move the editor caret while the menu is open
- The code block header (language label and Copy button bar) is styled with Tailwind classes instead of inline styles, as the project's style rules require; it looks the same
- The light/dark theme follows the operating system setting, including live changes, until you pick one with the theme toggle (previously the OS theme at first visit was saved and pinned forever). The editor no longer crashes on load when browser storage is blocked
- Dark mode is applied before the first paint (inline script in `index.html`), so dark-mode users no longer see a white flash while the app loads
- The input dialog has an accessible name: screen readers announce its title (and its explanatory message, when it has one) when it opens, instead of an unnamed "dialog"
- The sign-in / sign-up modal is announced as a modal dialog named by its heading, keeps Tab focus inside itself while open, returns focus to what was focused before it opened, and its close button has an accessible name

### Fixed
- Slash `/` menu: choosing a command with Enter no longer adds a stray new line (lists were not created at all, and text typed after choosing a heading landed below it) or leaves `/table` above a new table. Commands keep the rest of the line: text after the cursor is no longer deleted, and headings, quotes, code blocks and paragraphs convert the current block with its text instead of emptying it, or replacing the whole list or table around it. Template Variable now opens its name dialog (it only removed the typed command)
- Word (.docx) export: each numbered list counts on its own from its own start number. A second list used to continue the first one (3, 4, ...) and a list starting at 5 began at 1
- Word export keeps line breaks: Shift+Enter breaks in paragraphs, headings, lists, quotes and table cells used to turn into a space in Word, and separate paragraphs or list items in one table cell ran together with nothing between them; each now starts on its own line
- Page breaks survive Word import: a page break exported to .docx (or one made in Word with Ctrl+Enter) used to be dropped when the file was imported again; it now comes back as a page break, splitting the paragraph it sat in. Page breaks also copy and paste as page breaks instead of vanishing
- PDF export no longer drops code blocks (they now print in a monospaced box) or loses line breaks: Shift+Enter breaks in paragraphs, lists, quotes and table cells, and the lines of a code block, are kept instead of being run together
- Typing `{{name}}` turns the placeholder you just typed into a variable chip, with the cursor after it. Before, when the same raw `{{name}}` also appeared later in the paragraph (pasted or imported text), that later one was removed instead and the chip was dropped at the cursor beside the typed text, which stayed as plain text
- Markdown export and Copy as Markdown no longer drop images and page breaks: images are written as `![alt](url)` and page breaks as `<div style="page-break-after: always;"></div>`
- HTML export escapes the document title: a title containing `&`, `<` or `</title>` no longer produces a broken file or injects markup into the exported page
- Template variables no longer vanish from Markdown export, Copy as Markdown, plain-text copies and the word count: `TemplateVariableNode` now reports `{{name}}` as its text content
- Renaming a document in the sidebar no longer applies a cancelled rename, or sends the same rename twice, when the input loses focus right after Escape or Enter
- PDF, Markdown and HTML exports no longer risk being cancelled in Firefox and Safari: the download link's object URL was revoked immediately after the click. All four exports (PDF, Word, Markdown, HTML) now share one download helper that keeps the URL alive briefly, and a blank title exports as `document.<ext>` instead of `   .<ext>`
- Titles saved with line breaks before the title field became single-line now load as one line (line breaks become spaces) in the title field, sidebar and exports, offline and signed in
- Pressing Escape while renaming a document in the sidebar cancels only the rename. Before, the same press also closed the sidebar drawer on small screens
- Find and replace: pressing Escape to cancel an IME composition (Japanese, Chinese, Korean input) in the Find or Replace field no longer closes the panel. The panel's document-level Escape listener runs before the fields' own handlers, so their composition check never took effect
- Pressing Escape in the sign-in dialog (including the "session expired" prompt) closes only the dialog. Before, the same press also closed the version history panel or sidebar drawer underneath, or left focus mode
- Pressing Escape in a confirm or input dialog closes only the dialog. Before, the same press also closed the panel it opened over (version history, the sidebar drawer) and left focus mode
- The floating formatting menu that appears over selected text now follows the selection when the page scrolls or the window resizes, instead of staying where it first appeared and covering other text
- Typing in Japanese, Chinese or Korean (IME) no longer submits or closes a field on the Enter/Escape that confirms or cancels the composition: InputDialog (links, variables, version names), sidebar rename, and Find/Replace now ignore keys while composing
- Typing a slash followed by text that matches no command (for example `/usr`) no longer leaves an invisible slash menu that swallows the arrow keys and Escape; they move the cursor in the editor again
- Naming a version (`POST`/`PATCH /api/documents/:id/versions`) now trims the label before checking its length, so a label that fits once its surrounding spaces are dropped is no longer rejected with 400
- `POST /api/auth/register` now trims the name and rejects one made only of spaces (400) instead of storing a blank display name
- `GET /api/documents/:id` now returns the Redis-buffered content when there is one, so it matches what duplicate and version saving use instead of lagging up to 30 seconds behind the author's latest edits
- A malformed JSON body or an oversized request body now gets a 400/413 response instead of a 500 "Internal server error" that was also logged as a server fault
- Creating or renaming a document with a whitespace-only title is rejected with 400 instead of storing a blank title; surrounding spaces in titles are trimmed
- The 30-second Redis flush no longer bumps a document's `updated_at` when the buffered state is already stored
- Opening a document and closing it without editing no longer bumps its `updated_at`, so it stops jumping to the top of the document list
- `POST /api/auth/login` takes as long to reject an unknown email as a wrong password, so response time no longer reveals which addresses have accounts

### Changed
- The browser tab title now shows the open document's title ("Notes — HawkDoc") instead of always the generic app name, so multiple HawkDoc tabs are tellable apart
- Uploaded images are served with `Cache-Control: public, max-age=31536000, immutable`. Their names are random and never reused, so browsers stop re-requesting every image on each document open
- Collaborative edits are written to the Redis auto-save buffer at most every 500 ms per document (2 s under continuous typing) instead of once per change, cutting the encode and Redis write work per keystroke. Edits are still flushed on disconnect and shutdown
- The API logs a startup warning when `ALLOWED_ORIGINS` is set but empty, since CORS would then silently block every browser request
- `apps/api/.env.example` now lists `ALLOWED_ORIGINS` (comma-separated CORS origins, default `http://localhost:5173`), so deployments know to set it for their web origin
- The sign-up form warns as you type when a password exceeds the API's 72-byte limit (multi-byte characters count extra) and blocks submitting it, instead of failing after the request
- The login/register rate limiter now sends `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset` (seconds) on every response, not only `Retry-After` on a 429, so clients can back off before they are blocked
- Creating a document that fails (for example the server is down) now shows "Couldn’t create a new document." in the existing action-error banner instead of failing silently, and no longer leaves an unhandled promise rejection

### Fixed
- `POST /api/auth/register` accepted passwords longer than 72 bytes, which bcrypt silently truncates, so characters past that point were never checked at sign-in. It now answers 400 for them
- An internal editor (Lexical) error, for example in a node transform or update listener, only went to the console, so the last edit could silently fail to apply. It now also shows a dismissible error banner under the toolbar
- A saved version whose content the editor cannot render (for example an empty document state) crashed the version history preview with an uncaught error. The panel now shows "This version could not be displayed" and disables Restore for it, and the rest of the app keeps working
- A failed document action in the sidebar (star, duplicate, rename, move to trash, restore, delete forever, empty trash) rolled back or did nothing without saying so: the error only went to the console. The app now shows a dismissible error banner under the header
- A failed "Copy as Markdown" (clipboard permission denied, or an insecure page with no clipboard API) did nothing visible: the error only went to the console. The toolbar now shows a dismissible error message
- A failed PDF or Word export did nothing visible: the error only went to the console. The editor now shows the same dismissible error banner it uses for import failures
- A failed image upload (signed out, too large, wrong type, server down) did nothing visible: the error only went to the console. The toolbar now shows the reason next to the upload button until it is dismissed or the next upload starts
- Recording several versions of one document at the same moment could trim the version history below its cap: each call counted the versions before taking its turn, so a late one deleted a version the limit did not require. Pruning now counts and trims under a per-document lock
- Behind a reverse proxy every client shared the proxy's IP, so the login/register rate limiter counted them together and one busy address could lock everyone out. Set `TRUST_PROXY` to the number of proxies in front of the API (default `0`, unchanged) and the limiter keys on the real client IP

### Added
- Duplicate a document, from the sidebar row or `POST /api/documents/:id/duplicate`. The copy takes the content the author last saw — the Redis buffer when there is one, which can be half a minute ahead of PostgreSQL — and its history starts with what it was made from
- The document list is paged and searched on the server: `GET /api/documents` takes `q`, `limit` and `cursor` and answers with one page plus a `Link` header, the sidebar loads 50 at a time with "Show more", and its search box now finds documents that were never downloaded. Pagination is keyset, so a document edited mid-scroll cannot make a row repeat or vanish
- Version history comparison: the History panel's Changes tab shows what changed in a version — compared with the version before it, or with the document as it stands, which is what restoring would undo. Edits are marked word by word inside the paragraph that changed, rather than reported as one paragraph deleted and another written; untouched stretches fold away
- Version history: a document's past states are kept as it is edited — one every few minutes and one at the end of each editing session — and the toolbar's History panel lists them by day, previews any of them and restores it. Restoring is an ordinary edit, so collaborators see it, it becomes a version of its own and it can be undone. Versions are stored as Yjs deltas, so a long history costs about what the document does; each document keeps its fifty most recent. Signed out, the same panel reads snapshots kept in the browser
- Word documents: `Export as Word (.docx)` keeps headings, bold/italic/underline/strikethrough, inline code, links, nested lists, quotes, code blocks, page breaks, images and tables; `Import Word (.docx)` reads a Word file into the editor. Both load on demand, so neither adds to the initial bundle
- Test suites: Vitest in both workspaces — API integration tests against PostgreSQL (trash lifecycle, access control, validation) and jsdom tests for the offline document store, title sync and session expiry. Run them with `npm test` in each workspace; CI does not run them yet
- Trash for documents: deleting moves a document to the trash instead of destroying it, and it can be restored from the sidebar's Trash view. Permanently deleting one document or emptying the trash asks for confirmation first. Works signed in (PostgreSQL) and signed out (localStorage)
- Lexical-based editor with H1, H2, H3, paragraph, bullet list, ordered list, code block, quote, divider
- Slash `/` command menu with keyboard navigation
- Formatting toolbar: Bold, Italic, Underline, Strikethrough, inline code, link
- Auto-save with 800ms debounce to localStorage
- Template variable injection — `{{variable_name}}` rendered as styled chips
- PDF export with watermark (client-side Web Worker)
- Editable document title
- Node.js + Express REST API
- Hocuspocus real-time collaboration server
- PostgreSQL document storage with Yjs binary state
- Redis auto-save buffer
- JWT authentication

### Changed
- `PATCH /api/documents/:id` with no fields to update now answers 400 instead of silently bumping `updated_at` and reordering the document list
- `docker compose up` now applies `schema.sql` when the database volume is first created
- Removed the unused `packages/shared` workspace
- Sign-in form and the header sign-in button now use the app's near-black primary instead of blue, matching the Export button (inverted in dark mode for contrast)
- The UI now works on phones and tablets: the document page fits the viewport instead of scrolling sideways, the toolbar stays on one row (secondary controls move into a "More options" panel below `lg`), and the sidebar becomes a drawer below `md`. Desktop is unchanged
- Initial JavaScript cut from 1,938 KB to 515 KB (gzip 626 KB → 159 KB). The PDF renderer loads on first export (preloaded when the pointer reaches Export), and the collaboration stack loads only for signed-in users
- Expired or rejected sign-ins now end the session and reopen the sign-in dialog with a notice, instead of silently showing an empty document list. Triggered by a 401 from any API call, the token's `exp` passing (also checked on load), or the collaboration server rejecting the token
- API shuts down gracefully on SIGTERM/SIGINT: flushes every Redis buffer to PostgreSQL, then closes HTTP, Redis and PostgreSQL connections
- Redis flush uses `SCAN` instead of the blocking `KEYS`, and never overlaps a still-running flush
- Document title edits sync to storage after an 800ms debounce instead of on every keystroke; the sidebar still updates instantly, and pending edits flush on document switch, delete-cancel, and tab close

### Fixed
- Sign-in no longer depends on how an email address is capitalised. Addresses are trimmed and lower-cased on register and login, preventing case-only duplicates among new registrations. Legacy mixed-case addresses are not rewritten, so a new case-only duplicate of a legacy account remains possible. Login succeeds only when exactly one matching account accepts the password. A duplicate address is now detected by PostgreSQL's error code rather than by its message text
- `POST /api/uploads` now requires a signed-in user (it was open to anyone who could reach the API); the editor sends the session token with image uploads and, signed out, reports that signing in is needed
- Documents containing a `{{template_variable}}` could not be serialized: `editorState.toJSON()` threw, which broke offline auto-save and the PDF and Word exports for exactly the documents the feature exists for
- `@lexical/yjs` resolved to a version that bundled its own copy of Lexical, so any runtime use of the collaboration binding threw "Unable to find an active editor state"
- `/healthz` reported OK even when PostgreSQL or Redis was unreachable; it now checks both, bounds each probe, and answers 503 when either is down
- The document title could exceed the 500-character limit the API enforces, so the save failed silently
- Text typed in collaborative (signed-in) documents was never synced or saved — it didn't reach the server or other tabs and was lost on reload
- The editor had no accessible name for screen readers (`aria-label` wasn't forwarded by Lexical's `ContentEditable`)
- Out-of-order title `PATCH` requests could leave a stale title on the server; title writes now run serially
- Redis flush could delete an edit buffered while it was writing to PostgreSQL; buffers are now only deleted if unchanged
- Rejected upload types returned a 500; they now return 415

### Security
- Image uploads are limited to PNG, JPEG, GIF and WebP, verified by file signature; SVG (which can carry scripts) is rejected. The stored extension comes from the verified type, not the client's filename
- `/uploads` responses send `X-Content-Type-Options: nosniff` and a sandboxing `Content-Security-Policy`, which also neutralizes SVGs uploaded before this change

---

## How to Update This File

When making changes, add entries under `[Unreleased]` in the appropriate section:

- **Added** — new features
- **Changed** — changes to existing features
- **Deprecated** — features to be removed soon
- **Removed** — removed features
- **Fixed** — bug fixes
- **Security** — security fixes

When releasing, rename `[Unreleased]` to the version number and date, then add a new empty `[Unreleased]` section at the top.
