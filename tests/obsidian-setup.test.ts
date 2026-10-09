import { describe, it, expect, vi, afterEach } from 'vitest';
import { resetRestrictedMode } from '../src/obsidian-setup.js';

/**
 * resetRestrictedMode drives the REAL restricted-mode switch discovered in
 * the shipped obsidian.asar: `app.plugins.isEnabled()` reads localStorage
 * `enable-plugin-<appId>` and `setEnable(true)` flips it (the trust
 * dialog's own action). We execute the captured evaluate body against a
 * stubbed `window.app` — characterization of that contract.
 */
function pageExecutingBody() {
  return {
    evaluate: vi.fn(async (fn: () => Promise<void>) => fn()),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('resetRestrictedMode', () => {
  it('does nothing when community plugins are already enabled', async () => {
    const setEnable = vi.fn();
    vi.stubGlobal('window', { app: { plugins: { isEnabled: () => true, setEnable } } });

    await resetRestrictedMode(pageExecutingBody() as never);

    expect(setEnable).not.toHaveBeenCalled();
  });

  it('exits restricted mode via app.plugins.setEnable(true)', async () => {
    let enabled = false;
    const setEnable = vi.fn(async (e: boolean) => {
      enabled = e;
    });
    vi.stubGlobal('window', {
      app: { plugins: { isEnabled: () => enabled, setEnable } },
    });

    await resetRestrictedMode(pageExecutingBody() as never);

    expect(setEnable).toHaveBeenCalledWith(true);
    expect(enabled).toBe(true);
  });

  it('tolerates a plugin load failure when the flag itself landed', async () => {
    // setEnable writes localStorage FIRST, then loads plugins — a load
    // error must not abort the launch (it resurfaces in verifyPluginsLoaded).
    let enabled = false;
    const setEnable = vi.fn(async (e: boolean) => {
      enabled = e;
      throw new Error('Failed to load community plugins.');
    });
    vi.stubGlobal('window', {
      app: { plugins: { isEnabled: () => enabled, setEnable } },
    });

    await expect(resetRestrictedMode(pageExecutingBody() as never)).resolves.toBeUndefined();
  });

  it('fails loud when restricted mode could not be cleared', async () => {
    const setEnable = vi.fn(async () => {});
    vi.stubGlobal('window', {
      app: { plugins: { isEnabled: () => false, setEnable } },
    });

    await expect(resetRestrictedMode(pageExecutingBody() as never)).rejects.toThrow(
      'restricted mode is still on',
    );
  });
});
