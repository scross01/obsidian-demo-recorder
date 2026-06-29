import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('Obsidian settings preset', () => {
  const tmpDir = path.join(os.tmpdir(), `odr-settings-${Date.now()}`);
  afterEach(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  it('defineScript stores settings and setupVault writes them', async () => {
    const { defineScript } = await import('../src/types.js');
    const { setupVault } = await import('../src/vault.js');

    const script = defineScript({
      id: 't',
      title: 'T',
      format: 'mp4',
      width: 1024,
      height: 640,
      fps: 30,
      scenes: [{ id: 's1', name: 'S1', actions: [] }],
      settings: {
        themeMode: 'dark',
        theme: 'Minimal',
        baseFontSize: 18,
        readableLineLength: false,
      },
    });
    expect(script.settings?.themeMode).toBe('dark');
    expect(script.settings?.theme).toBe('Minimal');

    setupVault(tmpDir, { files: [], settings: script.settings });
    const app = JSON.parse(fs.readFileSync(path.join(tmpDir, '.obsidian', 'app.json'), 'utf8'));
    expect(app.readableLineLength).toBe(false);
    const appearance = JSON.parse(
      fs.readFileSync(path.join(tmpDir, '.obsidian', 'appearance.json'), 'utf8'),
    );
    expect(appearance.theme).toBe('obsidian');
    expect(appearance.cssTheme).toBe('Minimal');
    expect(appearance.baseFontSize).toBe(18);
  });

  it('setupVault writes defaults when no settings', async () => {
    const { setupVault } = await import('../src/vault.js');
    setupVault(tmpDir, { files: [] });
    const app = JSON.parse(fs.readFileSync(path.join(tmpDir, '.obsidian', 'app.json'), 'utf8'));
    expect(app.alwaysUpdateLinks).toBe(true);
    const appearance = JSON.parse(
      fs.readFileSync(path.join(tmpDir, '.obsidian', 'appearance.json'), 'utf8'),
    );
    expect(appearance.theme).toBe('obsidian');
    expect(appearance.baseFontSize).toBe(16);
  });
});
