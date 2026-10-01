/**
 * Editor API client (plan 034): talks to the editor server's JSON + SSE
 * endpoints only — no page.evaluate anywhere in this client (repo Invariant 2
 * discipline).
 */
import type { VideoScript } from '../../src/types.js';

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
}

export interface Summary {
  node: string;
  obsidian: { path: string; flatpak: boolean } | null;
  ffmpeg: string | null;
}

export interface RunEntry {
  run: string;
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
  artifacts: string[];
}

export type RunEvent = LogEvent | ExitEvent;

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

  stillsUrl: (run: string, file: string): string =>
    `/api/stills?run=${encodeURIComponent(run)}&file=${encodeURIComponent(file)}`,

  record: async (stills: boolean): Promise<{ run: string; events: string }> => {
    const res = await fetch('/api/record', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stills }),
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
