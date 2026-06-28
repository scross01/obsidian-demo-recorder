import { Page } from 'playwright';

/**
 * Automate Obsidian's community plugin installer via Playwright.
 *
 * This uses Obsidian's own UI to browse, install, and enable plugins —
 * no GitHub API or external downloads needed.
 */
export async function installPlugins(
  page: Page,
  pluginIds: string[],
  settings?: Record<string, unknown>,
  pluginTimeout = 30_000,
): Promise<void> {
  if (pluginIds.length === 0) return;

  for (const pluginId of pluginIds) {
    await installOnePlugin(page, pluginId, pluginTimeout);
  }

  // Apply plugin settings if provided
  if (settings && Object.keys(settings).length > 0) {
    await applyPluginSettings(page, settings);
  }
}

async function installOnePlugin(
  page: Page,
  pluginId: string,
  timeout: number,
): Promise<void> {
  // Open Settings → Community Plugins
  await page.evaluate(() => {
    (window as any).app.commands.executeCommandById('app:open-settings');
  });
  await page.waitForSelector('.modal', { timeout: 5_000 });
  await page.waitForTimeout(500);

  // Click "Community plugins" in the settings nav
  const communityPluginsNav = page.locator('.vertical-tab-nav-item', {
    hasText: 'Community plugins',
  });
  if (await communityPluginsNav.isVisible()) {
    await communityPluginsNav.click();
    await page.waitForTimeout(500);
  }

  // Ensure community plugins are enabled — click "Turn on community plugins" if visible
  const turnOnBtn = page.locator('.setting-item-control button', {
    hasText: /turn on|enable/i,
  });
  if (await turnOnBtn.isVisible()) {
    await turnOnBtn.click();
    await page.waitForTimeout(500);
  }

  // Click "Browse" to open community plugins browser
  const browseBtn = page.locator('button', { hasText: 'Browse' });
  if (await browseBtn.isVisible()) {
    await browseBtn.click();
    await page.waitForTimeout(1000);
  }

  // Search for the plugin
  const searchInput = page.locator('.modal input[type="search"], .suggestion-container input');
  if (await searchInput.isVisible()) {
    await searchInput.fill(pluginId);
    await page.waitForTimeout(1500); // Wait for search results
  }

  // Click on the plugin in search results
  const pluginResult = page.locator('.suggestion-item', { hasText: pluginId }).first();
  if (await pluginResult.isVisible()) {
    await pluginResult.click();
    await page.waitForTimeout(1000);

    // Click "Install" button
    const installBtn = page.locator('button', { hasText: 'Install' }).first();
    if (await installBtn.isVisible()) {
      await installBtn.click();
      // Wait for install to complete
      await page.waitForFunction(
        () => {
          const btn = document.querySelector('.modal-button-container button');
          return btn && (btn.textContent?.includes('Enable') || btn.textContent?.includes('Options'));
        },
        { timeout },
      );
      await page.waitForTimeout(500);

      // Click "Enable" if visible
      const enableBtn = page.locator('button', { hasText: 'Enable' }).first();
      if (await enableBtn.isVisible()) {
        await enableBtn.click();
        await page.waitForTimeout(500);
      }
    }
  } else {
    throw new Error(`Plugin "${pluginId}" not found in community plugins search results`);
  }

  // Close settings
  const closeBtn = page.locator('.modal-close-button').first();
  if (await closeBtn.isVisible()) {
    await closeBtn.click();
  }
  await page.waitForTimeout(300);
}

async function applyPluginSettings(
  page: Page,
  settings: Record<string, unknown>,
): Promise<void> {
  // Apply settings via Obsidian's API
  await page.evaluate((s: Record<string, unknown>) => {
    const app = (window as any).app;
    if (!app) return;
    for (const [pluginId, pluginSettings] of Object.entries(s)) {
      const plugin = app.plugins?.plugins?.[pluginId];
      if (plugin && typeof pluginSettings === 'object') {
        plugin.settings = { ...plugin.settings, ...pluginSettings };
        plugin.saveData?.(plugin.settings);
      }
    }
  }, settings);
}
