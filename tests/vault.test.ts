import { describe, it, expect, afterEach } from 'vitest';
import {
  setupVault,
  installPlugin as installPluginRef,
  resolveCommunityPluginEntry,
  resolveCommunityThemeEntry,
} from '../src/vault.js';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('setupVault', () => {
  const tmpDir = path.join(os.tmpdir(), `odr-test-${Date.now()}`);
  afterEach(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  it('creates vault with files', () => {
    setupVault(tmpDir, { files: [{ path: 'Notes/Hello.md', content: '# Hello' }] });
    expect(fs.readFileSync(path.join(tmpDir, 'Notes/Hello.md'), 'utf8')).toBe('# Hello');
  });

  it('creates .obsidian config', () => {
    setupVault(tmpDir, { files: [] });
    expect(fs.existsSync(path.join(tmpDir, '.obsidian', 'app.json'))).toBe(true);
  });

  it('installs plugin from source dir', () => {
    const src = path.join(os.tmpdir(), `fp-${Date.now()}`);
    fs.mkdirSync(src, { recursive: true });
    fs.writeFileSync(path.join(src, 'main.js'), '// p');
    fs.writeFileSync(path.join(src, 'manifest.json'), '{}');
    setupVault(tmpDir, { files: [], plugin: { id: 'my-plugin', sourceDir: src } });
    expect(fs.existsSync(path.join(tmpDir, '.obsidian', 'plugins', 'my-plugin', 'main.js'))).toBe(
      true,
    );
    fs.rmSync(src, { recursive: true, force: true });
  });

  // ── plan 085: local theme folders seed pre-launch ───────────────────────────
  it('copies a local theme folder into .obsidian/themes/<name>', () => {
    const src = path.join(os.tmpdir(), `ft-${Date.now()}`);
    fs.mkdirSync(src, { recursive: true });
    fs.writeFileSync(path.join(src, 'theme.css'), '/* marker */');
    fs.writeFileSync(path.join(src, 'manifest.json'), '{"name":"My Theme"}');
    setupVault(tmpDir, { files: [], themes: [{ name: 'my-theme', sourceDir: src }] });
    const themeDir = path.join(tmpDir, '.obsidian', 'themes', 'my-theme');
    expect(fs.readFileSync(path.join(themeDir, 'theme.css'), 'utf8')).toBe('/* marker */');
    expect(JSON.parse(fs.readFileSync(path.join(themeDir, 'manifest.json'), 'utf8'))).toEqual({
      name: 'My Theme',
    });
    fs.rmSync(src, { recursive: true, force: true });
  });

  it('fails loud when a local theme source directory does not exist', () => {
    expect(() =>
      setupVault(tmpDir, {
        files: [],
        themes: [{ name: 'ghost', sourceDir: '/nonexistent/odr-theme-src' }],
      }),
    ).toThrow(/source directory not found/);
  });

  it('fails loud when a local theme folder has no theme.css', () => {
    const src = path.join(os.tmpdir(), `ftnc-${Date.now()}`);
    fs.mkdirSync(src, { recursive: true });
    fs.writeFileSync(path.join(src, 'manifest.json'), '{}');
    try {
      expect(() =>
        setupVault(tmpDir, { files: [], themes: [{ name: 'bare', sourceDir: src }] }),
      ).toThrow(/no theme\.css/);
    } finally {
      fs.rmSync(src, { recursive: true, force: true });
    }
  });

  it('is idempotent', () => {
    setupVault(tmpDir, { files: [{ path: 'test.md', content: 'v1' }] });
    setupVault(tmpDir, { files: [{ path: 'test.md', content: 'v2' }] });
    expect(fs.readFileSync(path.join(tmpDir, 'test.md'), 'utf8')).toBe('v2');
  });

  it('writes default core-plugins.json with sync disabled', () => {
    setupVault(tmpDir, { files: [] });
    const corePlugins = JSON.parse(
      fs.readFileSync(path.join(tmpDir, '.obsidian', 'core-plugins.json'), 'utf8'),
    );
    expect(corePlugins).toEqual({ sync: false });
  });

  it('merges custom corePlugins with defaults', () => {
    setupVault(tmpDir, { files: [], corePlugins: { graph: true, canvas: false } });
    const corePlugins = JSON.parse(
      fs.readFileSync(path.join(tmpDir, '.obsidian', 'core-plugins.json'), 'utf8'),
    );
    expect(corePlugins).toEqual({ sync: false, graph: true, canvas: false });
  });

  it('custom corePlugins can override defaults', () => {
    setupVault(tmpDir, { files: [], corePlugins: { sync: true } });
    const corePlugins = JSON.parse(
      fs.readFileSync(path.join(tmpDir, '.obsidian', 'core-plugins.json'), 'utf8'),
    );
    expect(corePlugins).toEqual({ sync: true });
  });

  it('adds plugin id to community-plugins.json when installing a plugin', () => {
    const src = path.join(os.tmpdir(), `fp-${Date.now()}`);
    fs.mkdirSync(src, { recursive: true });
    fs.writeFileSync(path.join(src, 'main.js'), '// p');
    fs.writeFileSync(path.join(src, 'manifest.json'), '{}');
    setupVault(tmpDir, { files: [], plugin: { id: 'todoseq', sourceDir: src } });
    const communityPlugins = JSON.parse(
      fs.readFileSync(path.join(tmpDir, '.obsidian', 'community-plugins.json'), 'utf8'),
    );
    expect(communityPlugins).toContain('todoseq');
    fs.rmSync(src, { recursive: true, force: true });
  });

  it('creates community-plugins.json as empty array when no plugin', () => {
    setupVault(tmpDir, { files: [] });
    const communityPlugins = JSON.parse(
      fs.readFileSync(path.join(tmpDir, '.obsidian', 'community-plugins.json'), 'utf8'),
    );
    expect(communityPlugins).toEqual([]);
  });

  // ── plan 095: local plugin folders get the fail-loud contract themes have ──
  it('fails loud when a local plugin source directory does not exist', () => {
    expect(() => installPluginRef(tmpDir, 'ghost', '/nonexistent/odr-plugin-src')).toThrow(
      /source directory not found/,
    );
  });

  it('fails loud when a local plugin folder is missing main.js', () => {
    const src = path.join(os.tmpdir(), `pn-${Date.now()}`);
    fs.mkdirSync(src, { recursive: true });
    fs.writeFileSync(path.join(src, 'manifest.json'), '{}');
    try {
      expect(() => installPluginRef(tmpDir, 'bare', src)).toThrow(/no main\.js/);
    } finally {
      fs.rmSync(src, { recursive: true, force: true });
    }
  });

  it('fails loud when the manifest id disagrees with the entry id (Obsidian keys by folder)', () => {
    const src = path.join(os.tmpdir(), `pm-${Date.now()}`);
    fs.mkdirSync(src, { recursive: true });
    fs.writeFileSync(path.join(src, 'main.js'), '// p');
    fs.writeFileSync(path.join(src, 'manifest.json'), JSON.stringify({ id: 'real-id' }));
    try {
      expect(() => installPluginRef(tmpDir, 'wrong-id', src)).toThrow(/declares id "real-id"/);
    } finally {
      fs.rmSync(src, { recursive: true, force: true });
    }
  });
});

// ── plan 095: pure index resolvers (no network — the installers call them) ──
describe('community index resolvers (plan 095)', () => {
  const plugins = [
    { id: 'dataview', name: 'Dataview', repo: 'blacksmithgu/obsidian-dataview' },
    { id: 'obsidian-charts', name: 'Charts', repo: 'phibr0/obsidian-charts' },
  ];

  it('resolves a plugin by id (ci) and by name (ci)', () => {
    expect(resolveCommunityPluginEntry(plugins, 'DATAVIEW').id).toBe('dataview');
    expect(resolveCommunityPluginEntry(plugins, 'charts').id).toBe('obsidian-charts');
  });

  it('id wins on collision (a plugin name equal to another plugin id)', () => {
    const colliding = [
      { id: 'charts', name: 'Other', repo: 'a/b' },
      { id: 'obsidian-charts', name: 'Charts', repo: 'c/d' },
    ];
    expect(resolveCommunityPluginEntry(colliding, 'charts').id).toBe('charts');
  });

  it('an unknown plugin throws naming the index and the local fallback', () => {
    expect(() => resolveCommunityPluginEntry(plugins, 'ghost')).toThrow(
      /not found in Obsidian's community plugin index.*sourceDir/s,
    );
  });

  const themes = [
    { name: 'Minimal', repo: 'kepano/obsidian-minimal' },
    { name: 'Shimmering Focus', repo: 'kepano/obsidian-shimmering-focus' },
  ];

  it('resolves a theme by name (ci), kebab slug, or repo tail', () => {
    expect(resolveCommunityThemeEntry(themes, 'minimal').name).toBe('Minimal');
    expect(resolveCommunityThemeEntry(themes, 'shimmering-focus').name).toBe('Shimmering Focus');
    expect(resolveCommunityThemeEntry(themes, 'obsidian-minimal').name).toBe('Minimal');
  });

  it('an unknown theme throws the established not-found message', () => {
    expect(() => resolveCommunityThemeEntry(themes, 'ghost')).toThrow(
      /theme "ghost" not found in Obsidian's community theme index/,
    );
  });
});
