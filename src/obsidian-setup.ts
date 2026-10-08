import fs from 'fs';
import path from 'path';
import { Page } from 'playwright';

/**
 * Write an Obsidian user-data config that disables restricted mode on a fresh
 * profile so plugin/theme installs via the UI can proceed without the startup
 * restricted-mode gate blocking.
 */
export function writeObsidianLaunchConfig(config: {
  userDataDir: string;
  vaultName: string;
}): void {
  const data: Record<string, unknown> = {
    vaults: { [config.vaultName]: { path: null, ts: Date.now(), open: false } },
    vaultTrust: { [config.vaultName]: true },
    cli: true,
  };
  const dir = config.userDataDir;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'obsidian.json'), JSON.stringify(data, null, 2));
}

/**
 * Reset the restricted-mode gate and enable community plugins at runtime so
 * plugin/theme install flows (which need community-plugins navigation) can
 * proceed without visiting Settings.
 */
export async function resetRestrictedMode(page: Page): Promise<void> {
  // Best-effort: clear restricted mode if present.
  try {
    await page.evaluate(() => {
      const app = (window as any).app;
      if (!app) return;
      // Obdev's runtime gate for restricted mode (the prompt).
      if (app.setting) {
        // 1.13+ exposes the restricted-mode toggle in app._restrictedMode.
        if ((app as any)._restrictedMode !== undefined) (app as any)._restrictedMode = false;
      }
      // Enable community plugins at the config level so the UI can navigate
      // into the plugin/theme store without being blocked.
      const cfg = app.plugins?.getPlugin('obsidian') as { app: any } | undefined;
      if (cfg?.app?.config?.communityPluginsEnabled === false) {
        cfg.app.config.communityPluginsEnabled = true;
      }
    });
  } catch {
    /* non-fatal */
  }

  // Best-effort: dismiss any restricted-mode modal that somehow still appears.
  try {
    const locator = page.locator('.modal').filter({ hasText: /restricted|enable community/i });
    if (await locator.isVisible().catch(() => false)) {
      await locator
        .locator('button')
        .first()
        .click()
        .catch(() => {});
    }
  } catch {
    /* non-fatal */
  }
}
