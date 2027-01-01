import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement, type ReactNode } from 'react';
import { $getRoot, $createParagraphNode, $createTextNode, type SerializedEditorState } from 'lexical';
import { VersionHistoryPanel } from './VersionHistoryPanel';
import { recordLocalVersion, LOCAL_VERSION_INTERVAL_MS } from '../lib/versions/localVersions';
import { versionDay } from '../lib/versions/format';
import { yjsUpdateFor } from '../test/collab';

const DOC = '11111111-1111-1111-1111-111111111111';
const TOKEN = 'signed-in-token';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** The Yjs state the API would return for a version containing `text` */
function versionState(text: string): string {
  return bytesToBase64(
    yjsUpdateFor(() => {
      const paragraph = $createParagraphNode();
      paragraph.append($createTextNode(text));
      $getRoot().append(paragraph);
    }),
  );
}

// A day in the past, so the heading is a date rather than "Today"
const DAY = new Date(Date.now() - 7 * 24 * 60 * 60_000);
const at = (hour: number) =>
  new Date(Date.UTC(DAY.getUTCFullYear(), DAY.getUTCMonth(), DAY.getUTCDate(), hour, 0)).toISOString();
const AT_10 = at(10);
const AT_11 = at(11);
// The heading the panel should print for that day. It includes the year in early
// January, when a week ago is last year (format.test.ts covers the wording).
const DAY_HEADING = versionDay(new Date(AT_10).getTime());

/** Stands in for a version whose content the API refuses to return */
const FAILS = '__fails__';

interface ServerHistory {
  versions: { id: string; createdAt: string; sizeBytes: number; label?: string | null }[];
  content: Record<string, string>;
  /** Answers every save and rename with the cap refusal */
  refuseNames?: boolean;
}

function mockApi(history: ServerHistory | { error: number }) {
  globalThis.fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
    if ('error' in history) {
      return { ok: false, status: history.error, json: async () => ({}), text: async () => '' } as Response;
    }
    const method = init.method ?? 'GET';

    // Saving a version, and naming one already in the list
    if (method === 'POST' || method === 'PATCH') {
      if (history.refuseNames) {
        return {
          ok: false, status: 409,
          json: async () => ({ error: 'This document has as many named versions as it can hold' }),
          text: async () => '',
        } as Response;
      }
      const { label } = JSON.parse(String(init.body ?? '{}')) as { label: string | null };
      if (method === 'PATCH') {
        const id = /\/versions\/([^/?]+)$/.exec(url)?.[1] ?? '';
        const target = history.versions.find((version) => version.id === id);
        if (target) target.label = label;
      } else {
        const saved = { id: `v${history.versions.length + 1}`, createdAt: AT_11, sizeBytes: 10, label };
        history.versions.unshift(saved);
        history.content[saved.id] = versionState('saved by hand');
      }
      return { ok: true, status: 200, json: async () => ({}), text: async () => '' } as Response;
    }

    const match = /\/versions\/(.+)$/.exec(url);
    if (match && history.content[match[1]!] === FAILS) {
      return { ok: false, status: 500, json: async () => ({}), text: async () => '' } as Response;
    }
    const body = match
      ? { id: match[1], yjsState: history.content[match[1]!] }
      : history.versions;
    return { ok: true, status: 200, json: async () => body, text: async () => '' } as Response;
  }) as unknown as typeof fetch;
}

/** A serialised editor state holding one paragraph, as the editor would report */
function currentDocument(text: string): SerializedEditorState {
  return {
    root: {
      type: 'root', version: 1, direction: null, format: '', indent: 0,
      children: [{
        type: 'paragraph', version: 1, direction: null, format: '', indent: 0,
        children: [{ type: 'text', version: 1, text, detail: 0, format: 0, mode: 'normal', style: '' }],
      }],
    },
  } as unknown as SerializedEditorState;
}

const TWO_VERSIONS = {
  versions: [
    { id: 'v2', createdAt: AT_11, sizeBytes: 30 },
    { id: 'v1', createdAt: AT_10, sizeBytes: 800 },
  ],
  content: { v1: versionState('the older text'), v2: versionState('the newest text') },
};

const changesTab = () => screen.getByRole('tab', { name: 'Changes' });
/** Which versions the panel has asked the server to rebuild */
const reads = (versionId: string) =>
  (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls
    .map(([url]) => String(url))
    .filter((url) => url.endsWith(`/versions/${versionId}`));
const insertions = () => [...document.querySelectorAll('ins')].map((node) => node.textContent?.trim());
const deletions = () => [...document.querySelectorAll('del')].map((node) => node.textContent?.trim());

function renderPanel(
  token: string | null,
  onRestore = vi.fn(),
  getCurrentState?: () => SerializedEditorState | null,
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children);
  const view = render(
    createElement(VersionHistoryPanel, {
      docId: DOC,
      token,
      open: true,
      onClose: vi.fn(),
      onRestore,
      ...(getCurrentState ? { getCurrentState } : {}),
    }),
    { wrapper },
  );
  return { ...view, onRestore };
}

function versionButtons(): HTMLElement[] {
  return screen
    .getAllByRole('button')
    .filter((button) => /^\d{1,2}[:.]\d{2}/.test(button.textContent ?? ''));
}

beforeEach(() => { localStorage.clear(); });

describe('version history panel', () => {
  it('lists versions under day headings and previews the newest', async () => {
    mockApi({
      versions: [
        { id: 'v2', createdAt: AT_11, sizeBytes: 30 },
        { id: 'v1', createdAt: AT_10, sizeBytes: 800 },
      ],
      content: { v1: versionState('the older text'), v2: versionState('the newest text') },
    });

    renderPanel(TOKEN);

    await waitFor(() => expect(versionButtons()).toHaveLength(2));
    expect(screen.getByText(DAY_HEADING)).toBeTruthy();
    expect(versionButtons()[0]!.textContent).toContain('latest');

    // The newest version is previewed without being asked for
    await waitFor(() => expect(screen.getByLabelText('Version preview').textContent)
      .toContain('the newest text'));
  });

  it('previews another version when it is picked', async () => {
    mockApi({
      versions: [
        { id: 'v2', createdAt: AT_11, sizeBytes: 30 },
        { id: 'v1', createdAt: AT_10, sizeBytes: 800 },
      ],
      content: { v1: versionState('the older text'), v2: versionState('the newest text') },
    });

    renderPanel(TOKEN);
    await waitFor(() => expect(versionButtons()).toHaveLength(2));

    fireEvent.click(versionButtons()[1]!);

    await waitFor(() => expect(screen.getByLabelText('Version preview').textContent)
      .toContain('the older text'));
  });

  it('does not read the earlier version until a comparison asks for it', async () => {
    mockApi(TWO_VERSIONS);
    renderPanel(TOKEN);

    await waitFor(() => expect(screen.getByLabelText('Version preview').textContent)
      .toContain('the newest text'));

    // Reading a version costs a Yjs chain rebuild on the server, so the one
    // before it is left alone while the Document tab is showing.
    expect(reads('v2')).toHaveLength(1);
    expect(reads('v1')).toHaveLength(0);

    fireEvent.click(changesTab());

    await waitFor(() => expect(reads('v1')).toHaveLength(1));
    expect(reads('v2')).toHaveLength(1);
  });

  it('confirms before restoring, then hands back that version', async () => {
    const onRestore = vi.fn();
    mockApi({
      versions: [
        { id: 'v2', createdAt: AT_11, sizeBytes: 30 },
        { id: 'v1', createdAt: AT_10, sizeBytes: 800 },
      ],
      content: { v1: versionState('the older text'), v2: versionState('the newest text') },
    });

    renderPanel(TOKEN, onRestore);
    await waitFor(() => expect(versionButtons()).toHaveLength(2));
    fireEvent.click(versionButtons()[1]!);
    await waitFor(() => expect(screen.getByLabelText('Version preview').textContent)
      .toContain('the older text'));

    fireEvent.click(screen.getByRole('button', { name: /restore this version/i }));

    // Nothing is applied until the dialog is accepted
    const dialog = screen.getByRole('alertdialog');
    expect(onRestore).not.toHaveBeenCalled();
    expect(within(dialog).getByText(/can undo/i)).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Restore' }));

    expect(onRestore).toHaveBeenCalledTimes(1);
    const state = onRestore.mock.calls[0]![0] as SerializedEditorState;
    expect(JSON.stringify(state)).toContain('the older text');
  });

  it('keeps the document when the restore dialog is dismissed', async () => {
    const onRestore = vi.fn();
    mockApi({
      versions: [{ id: 'v1', createdAt: AT_10, sizeBytes: 800 }],
      content: { v1: versionState('older') },
    });

    renderPanel(TOKEN, onRestore);
    await waitFor(() => expect(versionButtons()).toHaveLength(1));
    // Restoring is disabled until the version has been read
    await waitFor(() => expect(screen.getByLabelText('Version preview').textContent).toContain('older'));

    fireEvent.click(screen.getByRole('button', { name: /restore this version/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onRestore).not.toHaveBeenCalled();
  });

  it('explains an empty history instead of showing nothing', async () => {
    mockApi({ versions: [], content: {} });
    renderPanel(TOKEN);

    await waitFor(() => expect(screen.getByText(/No versions yet/)).toBeTruthy());
    expect(screen.queryByRole('button', { name: /restore this version/i })).toBeNull();
  });

  it('reports a failure to load the history', async () => {
    mockApi({ error: 500 });
    renderPanel(TOKEN);

    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/version history/i));
  });

  it('reads offline snapshots without touching the network', async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const start = Date.now();
    recordLocalVersion(DOC, JSON.stringify({
      root: {
        children: [{
          children: [{ detail: 0, format: 0, mode: 'normal', style: '', text: 'saved offline', type: 'text', version: 1 }],
          direction: null, format: '', indent: 0, type: 'paragraph', version: 1,
        }],
        direction: null, format: '', indent: 0, type: 'root', version: 1,
      },
    }), start - LOCAL_VERSION_INTERVAL_MS);

    renderPanel(null);

    await waitFor(() => expect(versionButtons()).toHaveLength(1));
    await waitFor(() => expect(screen.getByLabelText('Version preview').textContent)
      .toContain('saved offline'));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('version history diff', () => {
  it('shows what changed in the selected version, word by word', async () => {
    mockApi(TWO_VERSIONS);
    renderPanel(TOKEN);
    await waitFor(() => expect(versionButtons()).toHaveLength(2));

    fireEvent.click(changesTab());

    // v2 is selected by default, so this compares it with v1
    await waitFor(() => expect(insertions()).toContain('newest'));
    expect(deletions()).toContain('older');
    expect(screen.getByText(/1 edited/)).toBeTruthy();
  });

  it('compares the version with the document as it stands', async () => {
    mockApi(TWO_VERSIONS);
    renderPanel(TOKEN, vi.fn(), () => currentDocument('the newest text with an ending'));
    await waitFor(() => expect(versionButtons()).toHaveLength(2));

    fireEvent.click(changesTab());
    await waitFor(() => expect(insertions().length).toBeGreaterThan(0));

    fireEvent.click(screen.getByRole('button', { name: 'current' }));

    await waitFor(() => expect(insertions().join(' ')).toContain('with an ending'));
    expect(deletions()).toEqual([]);
  });

  it('says when a version has nothing before it', async () => {
    mockApi(TWO_VERSIONS);
    renderPanel(TOKEN, vi.fn(), () => currentDocument('anything'));
    await waitFor(() => expect(versionButtons()).toHaveLength(2));

    // The oldest version is the last row
    fireEvent.click(versionButtons()[1]!);
    fireEvent.click(changesTab());

    await waitFor(() => expect(screen.getByText(/earliest version kept/)).toBeTruthy());
    expect(screen.getByRole('button', { name: /Compare it with the document/ })).toBeTruthy();
  });

  it('reports two identical versions as unchanged rather than blank', async () => {
    mockApi({
      versions: [
        { id: 'v2', createdAt: AT_11, sizeBytes: 30 },
        { id: 'v1', createdAt: AT_10, sizeBytes: 30 },
      ],
      content: { v1: versionState('untouched'), v2: versionState('untouched') },
    });
    renderPanel(TOKEN);
    await waitFor(() => expect(versionButtons()).toHaveLength(2));

    fireEvent.click(changesTab());

    await waitFor(() => expect(screen.getByText('Nothing changed in this version.')).toBeTruthy());
  });

  it('offers no document comparison when the editor cannot provide one', async () => {
    mockApi(TWO_VERSIONS);
    renderPanel(TOKEN);
    await waitFor(() => expect(versionButtons()).toHaveLength(2));

    fireEvent.click(changesTab());

    await waitFor(() => expect(insertions().length).toBeGreaterThan(0));
    expect(screen.queryByRole('button', { name: 'current' })).toBeNull();
  });

  it('keeps showing the version itself on the Document tab', async () => {
    mockApi(TWO_VERSIONS);
    renderPanel(TOKEN);
    await waitFor(() => expect(versionButtons()).toHaveLength(2));

    fireEvent.click(changesTab());
    await waitFor(() => expect(insertions().length).toBeGreaterThan(0));

    fireEvent.click(screen.getByRole('tab', { name: 'Document' }));

    await waitFor(() => expect(screen.getByLabelText('Version preview').textContent)
      .toContain('the newest text'));
  });
});

describe('version history panel, loading the comparison', () => {
  it('keeps a failing earlier version out of the Document tab', async () => {
    // The panel opens on Document while the comparison defaults to the
    // previous version, so that request must not colour this view.
    mockApi({
      versions: [
        { id: 'v2', createdAt: AT_11, sizeBytes: 30 },
        { id: 'v1', createdAt: AT_10, sizeBytes: 800 },
      ],
      content: { v1: FAILS, v2: versionState('the newest text') },
    });

    renderPanel(TOKEN);

    await waitFor(() => expect(screen.getByLabelText('Version preview').textContent)
      .toContain('the newest text'));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/Reading this version/)).toBeNull();

    // On the Changes tab the same failure is exactly what the reader needs
    fireEvent.click(changesTab());
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
  });
});

describe('naming versions', () => {
  const saveButton = () => screen.getByRole('button', { name: /Save a version/ });
  const nameAction = (name: string | RegExp) => screen.getByRole('button', { name });
  const dialogInput = () => screen.getByRole('textbox');
  const confirm = (label: string | RegExp) => screen.getByRole('button', { name: label });

  it('saves a version under a name the reader types', async () => {
    const history = { ...TWO_VERSIONS, versions: [...TWO_VERSIONS.versions] };
    mockApi(history);
    renderPanel(TOKEN);
    await waitFor(() => expect(versionButtons()).toHaveLength(2));

    fireEvent.click(saveButton());
    fireEvent.change(dialogInput(), { target: { value: 'Before the rewrite' } });
    fireEvent.click(confirm('Save'));

    await waitFor(() => expect(screen.getByText('Before the rewrite')).toBeTruthy());
    const posted = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls
      .find(([, init]) => (init as RequestInit | undefined)?.method === 'POST');
    expect(JSON.parse(String((posted![1] as RequestInit).body))).toEqual({ label: 'Before the rewrite' });
  });

  it('saves one without a name when the field is left empty', async () => {
    const history = { ...TWO_VERSIONS, versions: [...TWO_VERSIONS.versions] };
    mockApi(history);
    renderPanel(TOKEN);
    await waitFor(() => expect(versionButtons()).toHaveLength(2));

    fireEvent.click(saveButton());
    fireEvent.click(confirm('Save'));

    await waitFor(() => expect(versionButtons()).toHaveLength(3));
    const posted = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls
      .find(([, init]) => (init as RequestInit | undefined)?.method === 'POST');
    expect(JSON.parse(String((posted![1] as RequestInit).body))).toEqual({ label: null });
  });

  it('shows a name on the version that carries it', async () => {
    mockApi({
      versions: [
        { id: 'v2', createdAt: AT_11, sizeBytes: 30, label: 'Before the cut' },
        { id: 'v1', createdAt: AT_10, sizeBytes: 800, label: null },
      ],
      content: { v1: versionState('older'), v2: versionState('newest') },
    });
    renderPanel(TOKEN);

    await waitFor(() => expect(screen.getByText('Before the cut')).toBeTruthy());
    // The named one offers a rename; the unnamed one offers a name
    expect(nameAction(/Rename the version named Before the cut/)).toBeTruthy();
    expect(nameAction(/^Name the version from/)).toBeTruthy();
  });

  it('clears a name when the field is emptied', async () => {
    const history = {
      versions: [{ id: 'v2', createdAt: AT_11, sizeBytes: 30, label: 'Temporary' }],
      content: { v2: versionState('newest') },
    };
    mockApi(history);
    renderPanel(TOKEN);
    await waitFor(() => expect(screen.getByText('Temporary')).toBeTruthy());

    fireEvent.click(nameAction(/Rename the version named Temporary/));
    fireEvent.change(dialogInput(), { target: { value: '' } });
    fireEvent.click(confirm('Save name'));

    // A blank name clears it, which is the only way to let a version go again
    await waitFor(() => expect(screen.queryByText('Temporary')).toBeNull());
    const patched = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls
      .find(([, init]) => (init as RequestInit | undefined)?.method === 'PATCH');
    expect(JSON.parse(String((patched![1] as RequestInit).body))).toEqual({ label: null });
  });

  it('shows why a name was refused, and lets it be dismissed', async () => {
    mockApi({ ...TWO_VERSIONS, versions: [...TWO_VERSIONS.versions], refuseNames: true });
    renderPanel(TOKEN);
    await waitFor(() => expect(versionButtons()).toHaveLength(2));

    fireEvent.click(saveButton());
    fireEvent.change(dialogInput(), { target: { value: 'One too many' } });
    fireEvent.click(confirm('Save'));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('as many named versions as it can hold');

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});
