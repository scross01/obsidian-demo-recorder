import { Page } from 'playwright';

/**
 * Exit restricted mode (enable community plugins) at launch.
 *
 * The flag is NOT in `obsidian.json` — Obsidian 1.13 keeps it in the
 * user-data localStorage under `enable-plugin-<appId>`: `isEnabled()` reads
 * it and the trust dialog's "Trust author and enable plugins" button flips
 * it via `setEnable(true)` (verified against the shipped `obsidian.asar`).
 * The harness pre-writes `vaultTrust`, so that dialog never appears and
 * nothing else ever sets the key — without this call the vault stays in
 * Restricted mode and community plugins never load.
 *
 * The evaluate waits for `window.app` itself (the call runs during launch,
 * before the workspace is up), then verifies the flag — if it is still set
 * after the attempt, the run fails here with a plain error instead of
 * failing later as a mystery plugin/theme problem.
 */
export async function resetRestrictedMode(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const deadline = Date.now() + 15_000;
    while (!(window as unknown as { app?: { plugins?: unknown } }).app?.plugins) {
      if (Date.now() > deadline) {
        throw new Error(
          'Obsidian did not expose window.app.plugins within 15s — cannot exit restricted mode',
        );
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    const app = (
      window as unknown as {
        app: {
          plugins: { isEnabled: () => boolean; setEnable: (e: boolean) => Promise<void> };
        };
      }
    ).app;
    if (app.plugins.isEnabled()) return;
    try {
      // setEnable writes the localStorage flag first, then loads enabled
      // plugins; a plugin load failure still leaves restricted mode off (and
      // resurfaces in verifyPluginsLoaded with the plugin id).
      await app.plugins.setEnable(true);
    } catch {
      /* verified by the isEnabled() check below */
    }
    if (!app.plugins.isEnabled()) {
      throw new Error(
        'restricted mode is still on after app.plugins.setEnable(true) — community plugins cannot load',
      );
    }
  });
}
