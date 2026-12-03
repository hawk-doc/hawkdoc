import { Router } from 'express';
import { z } from 'zod';
import query from '../db.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { hocuspocusServer } from '../hocuspocus.js';
import { redis, docBufferKey } from '../redis.js';
import {
  listVersions,
  reconstructVersion,
  tryRecordVersion,
  recordVersion,
  nameVersion,
  MAX_LABEL_LENGTH,
  type VersionSummary,
} from '../versions.js';
import type { Request, Response as ExpressResponse } from 'express';

/**
 * Disconnect anyone still editing a document whose state just changed.
 * onLoadDocument refuses trashed documents, so clients can't reconnect; the
 * disconnect itself persists each session's final state, which is what a
 * later restore should bring back.
 */
function endCollabSessions(docId: string): void {
  hocuspocusServer.closeConnections(docId);
}

/** Drop a destroyed document's buffered Yjs state so nothing is left behind */
async function discardBufferedState(docId: string): Promise<void> {
  try {
    await redis.del(docBufferKey(docId));
  } catch (err) {
    // A stale buffer can't recreate a deleted row; the flush scheduler clears it
    console.error(`Failed to clear buffered state for ${docId}:`, err);
  }
}

export const documentsRouter = Router();

documentsRouter.use(requireAuth);

/** Also enforced in the editor, so a long title fails before it is typed */
const MAX_TITLE_LENGTH = 500;

// A title is a single line: the editor turns line breaks into spaces, and so
// does the API, so a client that sends "a\nb" can't store a title the sidebar
// and tab title can't show. Trimmed after that, so a title of only spaces or
// line breaks is rejected as empty rather than stored as a blank document.
const TitleSchema = z
  .string()
  .transform((title) => title.replace(/\r\n|[\r\n]/g, ' ').trim())
  .pipe(z.string().min(1).max(MAX_TITLE_LENGTH));

const CreateDocSchema = z.object({
  title: TitleSchema.default('Untitled'),
});

const UpdateDocSchema = z
  .object({
    title: TitleSchema.optional(),
    starred: z.boolean().optional(),
  })
  // An update that changes nothing must not bump updated_at and reorder the list
  .refine((body) => body.title !== undefined || body.starred !== undefined, {
    message: 'Provide at least one field to update',
  });

/** How many documents a page holds when the caller doesn't say */
const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

// ?trash=true lists the trash instead of the active documents;
// ?starred=true narrows the active documents to the starred ones
const ListQuerySchema = z.object({
  trash: z.enum(['true', 'false']).optional(),
  starred: z.enum(['true', 'false']).optional(),
  /** Title search; matched anywhere in the title, case-insensitively */
  q: z.string().trim().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  /** Opaque: where the previous page stopped, from the Link header */
  cursor: z.string().max(200).optional(),
});

interface Cursor {
  /** The sort timestamp of the last row on the previous page */
  at: string;
  id: string;
}

function encodeCursor(cursor: Cursor): string {
  return Buffer.from(`${cursor.at}|${cursor.id}`, 'utf8').toString('base64url');
}

/** Rejects anything we didn't issue rather than letting it reach PostgreSQL */
function decodeCursor(raw: string): Cursor {
  const [at, id] = Buffer.from(raw, 'base64url').toString('utf8').split('|');
  if (!at || !id || Number.isNaN(Date.parse(at)) || !z.string().uuid().safeParse(id).success) {
    throw new z.ZodError([{
      code: z.ZodIssueCode.custom,
      path: ['cursor'],
      message: 'Invalid cursor',
    }]);
  }
  return { at, id };
}

/**
 * `%` and `_` are wildcards to LIKE, so a title search for "100%" would match
 * far more than the user asked for. The query itself is parameterised; this is
 * about what the pattern means, not about injection.
 */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

// Document ids are UUIDs; without this an id like "abc" reaches PostgreSQL
// and comes back as a 500 instead of a validation error.
const DocIdSchema = z.object({
  id: z.string().uuid(),
});

const VersionParamsSchema = DocIdSchema.extend({
  versionId: z.string().uuid(),
});

/**
 * Version history hangs off a document, so it answers 404 under exactly the
 * same conditions the document itself does: not yours, or in the trash.
 */
async function ownsActiveDocument(docId: string, userId: string): Promise<boolean> {
  const result = await query<{ id: string }>(
    'SELECT id FROM documents WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL',
    [docId, userId],
  );
  return result.rows.length > 0;
}

/**
 * List documents for the authenticated user, newest first, a page at a time.
 *
 * Paginated on (sort column, id) rather than OFFSET: documents are reordered
 * by every save, and an offset would let a row the reader already saw reappear
 * on the next page while another slips past unseen. The cursor travels in a
 * Link header, so the response stays the array it has always been.
 */
interface DocumentPageRow {
  id: string;
  title: string;
  starred: boolean;
  updated_at: string;
  created_at: string;
  deleted_at: string | null;
  /** The sort timestamp at full precision, for the next page's cursor */
  cursor_at: string;
}

documentsRouter.get('/', async (req: Request, res) => {
  try {
    const { userId } = (req as AuthenticatedRequest).auth;
    const { trash, starred, q, limit, cursor } = ListQuerySchema.parse(req.query);
    const trashed = trash === 'true';
    // The trash is ordered by when things were thrown away, not last edited
    const sortColumn = trashed ? 'deleted_at' : 'updated_at';
    const position = cursor ? decodeCursor(cursor) : null;
    const search = q ? `%${escapeLike(q)}%` : null;

    // What the count and the page agree on; the cursor narrows the page only
    const matching = [
      'owner_id = $1',
      `deleted_at IS ${trashed ? 'NOT NULL' : 'NULL'}`,
      `($2::text IS NULL OR title ILIKE $2 ESCAPE '\\')`,
    ];
    // Only the active list can be narrowed to starred documents: the trash is
    // ordered by when things were thrown away, and a starred document in it is
    // still in the trash.
    if (starred === 'true' && !trashed) matching.push('starred');
    const filters = [...matching];
    const params: unknown[] = [userId, search];

    if (position) {
      params.push(position.at, position.id);
      filters.push(`(${sortColumn}, id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`);
    }

    // One row more than asked for: its presence is what says there is a next
    // page, without a second query to find out.
    params.push(limit + 1);

    // The count doesn't depend on the page, so the two go to PostgreSQL
    // together instead of one after the other. Promise.all subscribes to both
    // at once, so a failure in either is handled rather than turning up later
    // as an unhandled rejection.
    const [result, counted] = await Promise.all([
      query<DocumentPageRow>(
        // cursor_at is the sort timestamp as PostgreSQL holds it, to the
        // microsecond. Reading it back through a JavaScript Date would round it
        // to the millisecond, and a page boundary inside a group of documents
        // saved in the same instant would then exclude the rest of that group —
        // paging would stop early and quietly lose them.
        `SELECT id, title, starred, updated_at, created_at, deleted_at,
                to_char(${sortColumn} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_at
         FROM documents
         WHERE ${filters.join(' AND ')}
         ORDER BY ${sortColumn} DESC, id DESC
         LIMIT $${params.length}`,
        params,
      ),
      // Only on the first page: counting every match costs as much as the scan
      // the pagination exists to avoid, and the total doesn't change as you page.
      position
        ? null
        : query<{ count: string }>(
          `SELECT COUNT(*) AS count FROM documents WHERE ${matching.join(' AND ')}`,
          [userId, search],
        ),
    ]);

    const page = result.rows.slice(0, limit);
    const last = page[page.length - 1];
    if (result.rows.length > limit && last) {
      const next = new URL(req.originalUrl, `${req.protocol}://${req.get('host') ?? 'localhost'}`);
      next.searchParams.set('cursor', encodeCursor({ at: last.cursor_at, id: last.id }));
      res.setHeader('Link', `<${next.pathname}${next.search}>; rel="next"`);
    }

    if (counted) res.setHeader('X-Total-Count', counted.rows[0]?.count ?? '0');

    // cursor_at is bookkeeping for the Link header, not part of a document
    res.json(page.map(({ cursor_at: _cursor, ...doc }) => doc));
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.flatten() });
    } else {
      console.error(err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

// Get a single document
documentsRouter.get('/:id', async (req: Request, res) => {
  try {
    const { userId } = (req as AuthenticatedRequest).auth;
    const { id } = DocIdSchema.parse(req.params);
    const result = await query<{
      id: string;
      title: string;
      starred: boolean;
      yjs_state: Buffer | null;
      updated_at: string;
    }>(
      `SELECT id, title, starred, yjs_state, updated_at
       FROM documents
       WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
      [id, userId],
    );

    const doc = result.rows[0];
    if (!doc) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    // Edits sit in the Redis buffer for up to a flush interval, so the column
    // can be behind what the author last saw; prefer the buffer, as duplicate
    // and version saving do.
    let state = doc.yjs_state;
    try {
      state = (await redis.getBuffer(docBufferKey(id))) ?? state;
    } catch (err) {
      // The saved state beats failing the request outright
      console.error(`Failed to read buffered state for ${id}:`, err);
    }

    res.json({
      id: doc.id,
      title: doc.title,
      starred: doc.starred,
      yjsState: state ? state.toString('base64') : null,
      updatedAt: doc.updated_at,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.flatten() });
    } else {
      console.error(err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

/** Serialize version metadata for API responses, including its ISO timestamp. */
function asVersionResponse(version: VersionSummary) {
  return {
    id: version.id,
    createdAt: version.createdAt.toISOString(),
    sizeBytes: version.sizeBytes,
    label: version.label,
  };
}

/**
 * Why a version couldn't be saved. Both refusals are a 409, and a caller that
 * has to tell them apart — saving a recovery point before a destructive
 * action, where an empty document is fine and a full one is not — should not
 * have to read the prose to do it.
 */
type RefusalCode = 'nothing-to-save' | 'too-many-names';

const REFUSALS: Record<RefusalCode, string> = {
  'nothing-to-save': 'There is nothing to save yet',
  'too-many-names': 'This document has as many named versions as it can hold',
};

function refuseVersion(res: ExpressResponse, code: RefusalCode): void {
  res.status(409).json({ error: REFUSALS[code], code });
}

/** A name for a version. Blank clears it, so the client needs no second verb. */
const VersionLabelSchema = z.object({
  label: z.string().trim().max(MAX_LABEL_LENGTH).nullish(),
});

/**
 * The document's current state, preferring the Redis buffer over the column:
 * that is what the author last saw, and PostgreSQL can be up to a flush
 * interval behind it.
 */
async function currentState(docId: string): Promise<Buffer | null> {
  try {
    const buffered = await redis.getBuffer(docBufferKey(docId));
    if (buffered) return buffered;
  } catch (err) {
    // The saved state is still worth versioning if Redis is unreachable
    console.error(`Failed to read buffered state for ${docId}:`, err);
  }
  const saved = await query<{ yjs_state: Buffer | null }>(
    'SELECT yjs_state FROM documents WHERE id = $1',
    [docId],
  );
  return saved.rows[0]?.yjs_state ?? null;
}

// A document's version history, newest first. Only metadata — each version's
// content is a separate request, since rebuilding one is not free.
documentsRouter.get('/:id/versions', async (req: Request, res) => {
  try {
    const { userId } = (req as AuthenticatedRequest).auth;
    const { id } = DocIdSchema.parse(req.params);

    if (!(await ownsActiveDocument(id, userId))) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    const versions = await listVersions(id);
    res.json(versions.map(asVersionResponse));
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.flatten() });
    } else {
      console.error(err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

/**
 * Save a version of the document now, optionally under a name.
 *
 * The throttle that keeps automatic versions sparse doesn't apply: the reader
 * asked for this one. If the document hasn't changed since the newest version,
 * the name goes on that version rather than writing an identical one — what
 * the reader wants is a named point they can come back to, and it already
 * exists.
 */
documentsRouter.post('/:id/versions', async (req: Request, res) => {
  try {
    const { userId } = (req as AuthenticatedRequest).auth;
    const { id } = DocIdSchema.parse(req.params);
    const { label } = VersionLabelSchema.parse(req.body ?? {});
    const name = label ?? '';

    if (!(await ownsActiveDocument(id, userId))) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    const state = await currentState(id);
    if (!state) {
      refuseVersion(res, 'nothing-to-save');
      return;
    }

    const outcome = await recordVersion(id, state, { force: true, label: name });

    if (outcome === 'too-many-names') {
      refuseVersion(res, 'too-many-names');
      return;
    }
    if (outcome === 'no-document') {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    const newest = (await listVersions(id))[0];
    if (!newest) {
      refuseVersion(res, 'nothing-to-save');
      return;
    }

    if (outcome === 'unchanged') {
      // Nothing new to record, so name what is already there
      if (name.length === 0) {
        res.json(asVersionResponse(newest));
        return;
      }
      const named = await nameVersion(id, newest.id, name);
      if (named === 'too-many-names') {
        refuseVersion(res, 'too-many-names');
        return;
      }
      if (named === 'not-found') {
        res.status(404).json({ error: 'Version not found' });
        return;
      }
      res.json(asVersionResponse(named));
      return;
    }

    res.status(201).json(asVersionResponse(newest));
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.flatten() });
    } else {
      console.error(err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

// Name a version, or clear its name with a blank one. Naming it keeps it out
// of the pruning, so this is also how a version is held on to.
documentsRouter.patch('/:id/versions/:versionId', async (req: Request, res) => {
  try {
    const { userId } = (req as AuthenticatedRequest).auth;
    const { id, versionId } = VersionParamsSchema.parse(req.params);
    const { label } = VersionLabelSchema.parse(req.body ?? {});

    if (!(await ownsActiveDocument(id, userId))) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    const named = await nameVersion(id, versionId, label ?? null);
    if (named === 'not-found') {
      res.status(404).json({ error: 'Version not found' });
      return;
    }
    if (named === 'too-many-names') {
      refuseVersion(res, 'too-many-names');
      return;
    }

    res.json(asVersionResponse(named));
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.flatten() });
    } else {
      console.error(err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

// The document's full state as of one version, for the client to show and
// restore from. Base64 like GET /:id, so both speak the same currency.
documentsRouter.get('/:id/versions/:versionId', async (req: Request, res) => {
  try {
    const { userId } = (req as AuthenticatedRequest).auth;
    const { id, versionId } = VersionParamsSchema.parse(req.params);

    if (!(await ownsActiveDocument(id, userId))) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    const state = await reconstructVersion(id, versionId);
    if (!state) {
      res.status(404).json({ error: 'Version not found' });
      return;
    }

    res.json({ id: versionId, yjsState: state.toString('base64') });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.flatten() });
    } else {
      console.error(err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

// Create a document
documentsRouter.post('/', async (req: Request, res) => {
  try {
    const { userId } = (req as AuthenticatedRequest).auth;
    const body = CreateDocSchema.parse(req.body);

    const result = await query<{
      id: string; title: string; starred: boolean; created_at: string;
    }>(
      `INSERT INTO documents (title, owner_id)
       VALUES ($1, $2)
       RETURNING id, title, starred, created_at`,
      [body.title, userId],
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.flatten() });
    } else {
      console.error(err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

/** Fits a copy's title inside the column, trimming the original, not the mark */
function copyTitle(title: string): string {
  const prefix = 'Copy of ';
  return `${prefix}${title}`.slice(0, MAX_TITLE_LENGTH);
}

/**
 * Duplicate a document, content and all.
 *
 * The copy is a document in its own right: its own id, its own history from
 * this moment on. The content comes from the Redis buffer when one is there,
 * because that is what the author last saw — PostgreSQL may be up to thirty
 * seconds behind it.
 */
documentsRouter.post('/:id/duplicate', async (req: Request, res) => {
  try {
    const { userId } = (req as AuthenticatedRequest).auth;
    const { id } = DocIdSchema.parse(req.params);

    const source = await query<{ title: string; yjs_state: Buffer | null }>(
      `SELECT title, yjs_state FROM documents
       WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
      [id, userId],
    );
    const original = source.rows[0];
    if (!original) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    let state = original.yjs_state;
    try {
      state = (await redis.getBuffer(docBufferKey(id))) ?? state;
    } catch (err) {
      // A copy of the saved state beats failing the request outright
      console.error(`Failed to read buffered state for ${id}:`, err);
    }

    const created = await query<{
      id: string; title: string; starred: boolean; created_at: string;
    }>(
      // The copy starts unstarred: a star marks what the reader is working on,
      // and that is the original, not a copy of it.
      `INSERT INTO documents (owner_id, title, yjs_state)
       VALUES ($1, $2, $3)
       RETURNING id, title, starred, created_at`,
      [userId, copyTitle(original.title), state],
    );

    const copy = created.rows[0]!;
    // So the copy's history holds what it was created from, not just what
    // happens to it afterwards
    if (state) await tryRecordVersion(copy.id, state, { force: true });

    res.status(201).json(copy);
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.flatten() });
    } else {
      console.error(err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

// Update document title
documentsRouter.patch('/:id', async (req: Request, res) => {
  try {
    const { userId } = (req as AuthenticatedRequest).auth;
    const { id } = DocIdSchema.parse(req.params);
    const body = UpdateDocSchema.parse(req.body);

    const result = await query<{
      id: string; title: string; starred: boolean; updated_at: string;
    }>(
      // Starring is not an edit, so it leaves updated_at alone. Bumping it
      // would move the document to the top of a list ordered by last edited —
      // the reader starred it, they didn't change it.
      `UPDATE documents
       SET title = COALESCE($1, title),
           starred = COALESCE($2, starred),
           updated_at = CASE WHEN $1::text IS NULL THEN updated_at ELSE NOW() END
       WHERE id = $3 AND owner_id = $4 AND deleted_at IS NULL
       RETURNING id, title, starred, updated_at`,
      [body.title ?? null, body.starred ?? null, id, userId],
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    res.json(result.rows[0]);
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.flatten() });
    } else {
      console.error(err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

// Move a document to the trash. The Yjs state is kept, so a restore brings
// the document back exactly as it was.
documentsRouter.delete('/:id', async (req: Request, res) => {
  try {
    const { userId } = (req as AuthenticatedRequest).auth;
    const { id } = DocIdSchema.parse(req.params);
    const result = await query(
      `UPDATE documents SET deleted_at = NOW()
       WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL
       RETURNING id`,
      [id, userId],
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    // Nobody should keep editing a document that's left the sidebar
    endCollabSessions(id);

    res.status(204).send();
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.flatten() });
    } else {
      console.error(err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

// Permanently delete a trashed document. Only reachable for documents that
// are already in the trash, so a single click can never destroy live work.
documentsRouter.delete('/:id/permanent', async (req: Request, res) => {
  try {
    const { userId } = (req as AuthenticatedRequest).auth;
    const { id } = DocIdSchema.parse(req.params);
    const result = await query(
      `DELETE FROM documents
       WHERE id = $1 AND owner_id = $2 AND deleted_at IS NOT NULL
       RETURNING id`,
      [id, userId],
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Document not found in trash' });
      return;
    }

    endCollabSessions(id);
    await discardBufferedState(id);

    res.status(204).send();
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.flatten() });
    } else {
      console.error(err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

// Empty the trash
documentsRouter.delete('/', async (req: Request, res) => {
  try {
    const { userId } = (req as AuthenticatedRequest).auth;
    const result = await query<{ id: string }>(
      'DELETE FROM documents WHERE owner_id = $1 AND deleted_at IS NOT NULL RETURNING id',
      [userId],
    );

    for (const row of result.rows) {
      endCollabSessions(row.id);
      await discardBufferedState(row.id);
    }

    res.json({ deleted: result.rows.length });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.flatten() });
    } else {
      console.error(err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

// Restore a trashed document
documentsRouter.post('/:id/restore', async (req: Request, res) => {
  try {
    const { userId } = (req as AuthenticatedRequest).auth;
    const { id } = DocIdSchema.parse(req.params);
    const result = await query<{
      id: string; title: string; starred: boolean; updated_at: string;
    }>(
      // A restored document keeps whatever star it had when it was trashed
      `UPDATE documents SET deleted_at = NULL
       WHERE id = $1 AND owner_id = $2 AND deleted_at IS NOT NULL
       RETURNING id, title, starred, updated_at`,
      [id, userId],
    );

    const doc = result.rows[0];
    if (!doc) {
      res.status(404).json({ error: 'Document not found in trash' });
      return;
    }

    res.json(doc);
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.flatten() });
    } else {
      console.error(err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});
