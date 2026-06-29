import { describe, it, expect, afterEach } from 'vitest';
import { setupVault } from '../src/vault.js';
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
});
