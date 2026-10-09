/**
 * Editor API client (plan 034): talks to the editor server's JSON + SSE
 * endpoints only — no page.evaluate anywhere in this client (repo Invariant 2
 * discipline).
 */
import type { VideoScript } from '../../src/types.js';
import type { Sidecar } from './sync';

export interface EditorScriptInfo {
  model: VideoScript;
  lossy: boolean;
  lossyReason?: string;
  lossyLine?: number;
  scriptPath: string;
  /** sha256 of the raw script file content — If-Match guard for the save. */
  hash: string;
}

export interface EditorState {
  odrVersion: string;
  script: EditorScriptInfo | null;
  scriptError?: string;
  outputDir: string;
  /** True when `outputDir` came from `--output-dir` rather than the derived
   *  `output/<script-name>/` (plan 065). */
  outputDirIsOverride: boolean;
  /** Most-recent-first opened scripts (plan 037); always present. */
  recents: RecentEntry[];
}

/** One entry of the recents store (plan 037). */
export interface RecentEntry {
  path: string;
  openedAt: string;
}

/** One child of a browsed directory (plan 037). */
export interface BrowseEntry {
  name: string;
  path: string;
  isDir: boolean;
  isScript: boolean;
}

export interface BrowseResult {
  dir: string;
  parent: string | null;
  entries: BrowseEntry[];
}

export interface Summary {
  node: string;
  obsidian: { path: string; flatpak: boolean } | null;
  ffmpeg: string | null;
}

/** One media file in a run's output dir, with provenance: `fromEarlierRun`
 *  means its mtime predates the most recent run — an earlier recording wrote
 *  it (a preview never captures, so it can never be the current run's). */
export interface MediaEntry {
  file: string;
  mtime: string;
  fromEarlierRun: boolean;
}

export interface RunEntry {
  run: string;
  /** Media files currently on disk in the run's output dir, with provenance. */
  media?: MediaEntry[];
  manifest: {
    odrVersion?: string;
    generatedAt?: string;
    script?: { id?: string; file?: string; hash?: string };
    stills?: Array<{
      id?: string | null;
      name?: string;
      file?: string;
      format?: string;
      width?: number;
      height?: number;
      density?: number;
      clipSelector?: string | null;
    }>;
  } | null;
}

/** One recording Review can play (plan 061). */
export interface ReviewMedia {
  file: string;
  bytes: number;
  mtime: string;
  kind: 'video' | 'gif';
}

export interface VerifyEntry {
  label: string;
  file: string;
  status: 'fresh' | 'stale' | 'missing';
}

export interface LogEvent {
  type: 'log';
  line: string;
}

export interface ExitEvent {
  type: 'exit';
  code: number;
  /** Files this run itself wrote (mtime ≥ spawn time); a preview is always
   *  empty. Leftovers from an earlier recording are NOT included — the runs
   *  list reports them as `fromEarlierRun` media instead. */
  artifacts: string[];
  /** True when the run was a preview (no capture) — the UI says so instead of
   *  implying the run produced artifacts. */
  preview?: boolean;
}

export type RunEvent = LogEvent | ExitEvent;

/** Raw community-index courier result (plan 097): entries are the index's
 *  own objects — the client extracts ids/names, the server never reshapes. */
export type CommunityIndexResult =
  | { ok: true; entries: Array<Record<string, unknown>>; fetchedAt: number }
  | { ok: false; error: string };

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} → ${res.status}`);
  return (await res.json()) as T;
}

export const api = {
  state: (): Promise<EditorState> => getJson<EditorState>('/api/state'),
  summary: (): Promise<Summary> => getJson<Summary>('/api/summary'),
  runs: (): Promise<{ runs: RunEntry[] }> => getJson<{ runs: RunEntry[] }>('/api/runs'),
  verify: (run: string): Promise<{ entries: VerifyEntry[] }> =>
    getJson<{ entries: VerifyEntry[] }>(`/api/verify?run=${encodeURIComponent(run)}`),

  /** GET /api/browse (plan 037): one directory level; dir omitted → server cwd. */
  browse: (dir?: string): Promise<BrowseResult> =>
    getJson<BrowseResult>(`/api/browse${dir ? `?dir=${encodeURIComponent(dir)}` : ''}`),

  /** POST /api/open (plan 037): load a script file into the editor. */
  open: async (path: string): Promise<void> => {
    const res = await fetch('/api/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    });
    const body = (await res.json()) as Record<string, unknown>;
    if (!res.ok) throw new ApiError(String(body.error ?? res.status), res.status);
  },

  /** POST /api/new (plan 037): create <id>.demo.ts from the starter template and load it. */
  newScript: async (dir: string, id: string): Promise<void> => {
    const res = await fetch('/api/new', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dir, id }),
    });
    const body = (await res.json()) as Record<string, unknown>;
    if (!res.ok) throw new ApiError(String(body.error ?? res.status), res.status);
  },

  /** GET /api/source (plan 092): the raw script file + its If-Match hash. */
  source: (): Promise<{ source: string; hash: string }> =>
    getJson<{ source: string; hash: string }>('/api/source'),

  /**
   * GET /api/community-index (plan 097): Obsidian's curated plugin/theme
   * index, cached server-side. NEVER THROWS on upstream failure — the
   * endpoint answers 502 with `{ ok: false, error }` and the caller
   * degrades ("added — unverified"), per the Vault tab's design decision 2.
   */
  communityIndex: async (kind: 'plugins' | 'themes'): Promise<CommunityIndexResult> => {
    try {
      const res = await fetch(`/api/community-index?kind=${kind}`);
      return (await res.json()) as CommunityIndexResult;
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  },

  /**
   * POST /api/source (plan 092): apply an edited script source. Same ApiError
   * discipline as `save` — 409 → file changed on disk, 400 → validation
   * refusal carrying the server's error list.
   */
  applySource: async (source: string, hash: string): Promise<{ ok: true; hash: string }> => {
    const res = await fetch('/api/source', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source, hash }),
    });
    const body = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      throw new ApiError(
        String(body.error ?? res.status),
        res.status,
        body.errors as string[] | undefined,
      );
    }
    return body as { ok: true; hash: string };
  },

  stillsUrl: (run: string, file: string): string =>
    `/api/stills?run=${encodeURIComponent(run)}&file=${encodeURIComponent(file)}`,

  // ── Review (plan 061) ──────────────────────────────────────────────

  /** Recordable media in the script's output directory, newest first. */
  media: async (): Promise<ReviewMedia[]> =>
    (await getJson<{ media: ReviewMedia[] }>('/api/media')).media,

  /** The measured timing sidecar. A 404 means "no sidecar" — an expected
   *  state for recordings made before 061, not a failure. */
  timeline: async (): Promise<Sidecar | null> => {
    const res = await fetch('/api/timeline');
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`/api/timeline → ${res.status}`);
    return (await res.json()) as Sidecar;
  },

  /** Seekable media URL (the server answers range requests). */
  videoUrl: (file: string): string => `/api/video?file=${encodeURIComponent(file)}`,

  /** POST /api/record — spawn the record CLI; `stills` and `preview` are
   *  mutually exclusive reduced modes (preview beats stills server-side). */
  record: async (
    opts: { stills?: boolean; preview?: boolean } = {},
  ): Promise<{ run: string; events: string }> => {
    const res = await fetch('/api/record', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts),
    });
    const body = (await res.json()) as Record<string, unknown>;
    if (!res.ok) throw new Error(String(body.error ?? res.status));
    return body as unknown as { run: string; events: string };
  },

  stop: async (): Promise<void> => {
    const res = await fetch('/api/stop', { method: 'POST' });
    if (!res.ok) {
      const body = (await res.json()) as Record<string, unknown>;
      throw new Error(String(body.error ?? res.status));
    }
  },

  /** POST /api/close (plan 044): clear the loaded script; the server keeps
   *  running so the open screen can load a different project. */
  close: async (): Promise<void> => {
    const res = await fetch('/api/close', { method: 'POST' });
    if (!res.ok) {
      const body = (await res.json()) as Record<string, unknown>;
      throw new Error(String(body.error ?? res.status));
    }
  },

  /**
   * PUT /api/model (plan 035): the save. Throws ApiError carrying the HTTP
   * status so the caller can distinguish the 409 file-changed-on-disk dialog
   * from a 400 validation refusal (which carries the server's error list).
   */
  save: async (model: VideoScript, hash: string): Promise<{ ok: true; hash: string }> => {
    const res = await fetch('/api/model', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, hash }),
    });
    const body = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      throw new ApiError(
        String(body.error ?? res.status),
        res.status,
        body.errors as string[] | undefined,
      );
    }
    return body as { ok: true; hash: string };
  },
};

/** Error with the HTTP status attached (409 → reload dialog, 400 → error list). */
export class ApiError extends Error {
  status: number;
  errors?: string[];
  constructor(message: string, status: number, errors?: string[]) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}
