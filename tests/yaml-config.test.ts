import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('YAML vault config', () => {
  const tmpDir = path.join(os.tmpdir(), `odr-yaml-${Date.now()}`);

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('setupVault handles appearance settings from YAML', async () => {
    const { setupVault } = await import('../src/vault.js');
    const yaml = await import('js-yaml');
    const config = yaml.load(
      [
        'files:',
        '  - path: "n.md"',
        '    content: "hello"',
        'settings:',
        '  themeMode: dark',
        '  theme: Minimal',
        '  baseFontSize: 18',
      ].join('\n'),
    ) as any;

    setupVault(tmpDir, config);
    const appearance = JSON.parse(
      fs.readFileSync(path.join(tmpDir, '.obsidian', 'appearance.json'), 'utf8'),
    );
    expect(appearance.theme).toBe('obsidian');
    expect(appearance.cssTheme).toBe('Minimal');
    expect(appearance.baseFontSize).toBe(18);
  });

  it('setupVault defaults appearance when no settings', async () => {
    const { setupVault } = await import('../src/vault.js');
    setupVault(tmpDir, { files: [] });
    const appearance = JSON.parse(
      fs.readFileSync(path.join(tmpDir, '.obsidian', 'appearance.json'), 'utf8'),
    );
    expect(appearance.theme).toBe('obsidian');
    expect(appearance.baseFontSize).toBe(16);
  });
});
