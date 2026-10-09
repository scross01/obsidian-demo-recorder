import { Page } from 'playwright';

/**
 * Apply `setup.pluginSettings` to already-LOADED plugins (plan 095).
 *
 * Runs post-launch, after verifyPluginsLoaded — the plugin objects must exist
 * in `app.plugins.plugins` before their settings are merged. The former
 * settings-window UI installer (installPlugins/installThemes and its modal
 * driver) was deleted with plan 095: Obsidian 1.13 moved Settings into its
 * own Electron window, so Playwright cannot see the modal. Community
 * plugins/themes now install at vault setup from GitHub releases.
 */
export async function applyPluginSettings(
  page: Page,
  settings: Record<string, unknown>,
): Promise<void> {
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
