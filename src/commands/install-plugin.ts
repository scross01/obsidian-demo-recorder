import { Page } from 'playwright';

/**
 * Automate Obsidian's community plugin installer via Playwright.
 *
 * Uses Obsidian's own UI to browse, install, and enable plugins —
 * no GitHub API or external downloads needed.
 *
 * Verified DOM structure (Obsidian 1.12.7):
 *   - Settings modal: .modal.mod-settings
 *   - Community plugins nav: .vertical-tab-nav-item[data-setting-id="community-plugins"]
 *   - Turn on button: .mod-cta with text "Turn on community plugins"
 *   - Browse button: button with text "Browse"
 *   - Browse modal: .modal.mod-community-modal
 *   - Search input: .modal input[type="search"]
 *   - Plugin items: .community-item (with .community-item-name inside)
 *   - Install/Enable button: .mod-cta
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

async function installOnePlugin(page: Page, pluginId: string, timeout: number): Promise<void> {
  await installViaSettingsModal(
    page,
    {
      navText: 'Community plugins',
      afterNav: async () => {
        // Ensure community plugins are enabled — click "Turn on community plugins" if visible
        const turnOnBtn = page.locator('.mod-cta', { hasText: 'Turn on community plugins' });
        if (await turnOnBtn.isVisible().catch(() => false)) {
          await turnOnBtn.click();
          // Wait for "Browse" to appear (both buttons appear simultaneously)
          await page.waitForTimeout(1500);
        }

        // Click "Browse" to open the community plugin browser modal
        const browseBtn = page.locator('.modal button', { hasText: 'Browse' });
        if (await browseBtn.isVisible().catch(() => false)) {
          await browseBtn.click();
          // Wait for the community browser modal to appear
          await page.waitForSelector('.mod-community-modal', { timeout: 10_000 });
          await page.waitForTimeout(1000);
        }
      },
      searchTarget: pluginId,
      itemTextSelector: '.community-item-name',
      installSelector: '.mod-cta',
      successCheck: () => {
        const btns = Array.from(document.querySelectorAll('.mod-cta'));
        return btns.some((btn) => {
          const text = (btn.textContent || '').toLowerCase();
          return text.includes('enable') || text.includes('options');
        });
      },
      activate: async () => {
        // Click "Enable" if visible
        const enableBtn = page.locator('.mod-cta', { hasText: 'Enable' }).first();
        if (await enableBtn.isVisible().catch(() => false)) {
          await enableBtn.click();
          await page.waitForTimeout(500);
        }
      },
      notFoundLabel: 'Plugin',
    },
    timeout,
  );
}

async function applyPluginSettings(page: Page, settings: Record<string, unknown>): Promise<void> {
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

/**
 * Install community themes via Obsidian's Appearance settings.
 *
 * Uses Obsidian's built-in theme browser to search, download, and apply
 * community themes — no external downloads needed.
 *
 * Verified DOM structure (Obsidian 1.12.7):
 *   - Settings modal: .modal.mod-settings
 *   - Appearance nav: .vertical-tab-nav-item[data-setting-id="appearance"]
 *   - Manage button: button with text "Manage"
 *   - Theme browser: .community-modal
 *   - Search input: .community-modal input[type="search"]
 *   - Theme items: .community-item
 */
export async function installThemes(
  page: Page,
  themeIds: string[],
  timeout = 30_000,
): Promise<void> {
  if (themeIds.length === 0) return;

  for (const themeId of themeIds) {
    await installOneTheme(page, themeId, timeout);
  }
}

async function installOneTheme(page: Page, themeId: string, timeout: number): Promise<void> {
  await installViaSettingsModal(
    page,
    {
      navText: 'Appearance',
      afterNav: async () => {
        // Click "Manage" to open the community theme browser
        const manageBtn = page
          .locator('.community-manage button, button', {
            hasText: 'Manage',
          })
          .first();
        if (await manageBtn.isVisible().catch(() => false)) {
          await manageBtn.click();
          await page.waitForSelector('.mod-community-modal', { timeout: 10_000 });
          await page.waitForTimeout(1000);
        } else {
          const browseBtn = page.locator('.modal button', { hasText: 'Browse' }).first();
          if (await browseBtn.isVisible().catch(() => false)) {
            await browseBtn.click();
            await page.waitForTimeout(1000);
          }
        }
      },
      searchTarget: themeId,
      itemTextSelector: '.community-item-name, .community-item-title',
      installSelector: '.mod-cta, .install-button',
      successCheck: () => {
        const btns = Array.from(document.querySelectorAll('.mod-cta, button'));
        return btns.some((btn) => {
          const text = (btn.textContent || '').toLowerCase();
          return text.includes('use') || text.includes('apply');
        });
      },
      activate: async () => {
        // Click "Use" or "Apply" to activate the theme
        const useBtn = page
          .locator('.mod-cta, button')
          .filter({
            hasText: /^(Use|Apply)$/,
          })
          .first();
        if (await useBtn.isVisible().catch(() => false)) {
          await useBtn.click();
          await page.waitForTimeout(1000);
        }
      },
      notFoundLabel: 'Theme',
    },
    timeout,
  );
}

/**
 * Shared installer skeleton: open settings → nav → (per-installer branches) →
 * search → select item → Install → poll success → activate → close.
 *
 * Both the plugin and theme installers differ only in the nav item, the
 * post-nav branches, the item/install selectors, the success predicate, and
 * the activation click — everything else (including the plan-004-hardened
 * notice-dismissal/close/Escape block and every wait duration) is identical
 * and lives here.
 */
interface InstallViaSettings {
  /** Settings-nav item text: 'Community plugins' | 'Appearance'. */
  navText: string;
  /** Branches after the nav click (Turn on/Browse for plugins, Manage/Browse for themes). */
  afterNav?: () => Promise<void>;
  /** What to type into the community browser search box. */
  searchTarget: string;
  /** Title-element selector matched inside `.community-item`. */
  itemTextSelector: string;
  /** Selector for the "Install" button. */
  installSelector: string;
  /** Self-contained predicate for waitForFunction — must not reference module scope. */
  successCheck: () => boolean;
  /** Post-install activation click ("Enable" vs "Use"/"Apply"). */
  activate?: () => Promise<void>;
  /** Noun for the not-found error ("Plugin" | "Theme"); pluralized in the message. */
  notFoundLabel: string;
}

async function installViaSettingsModal(
  page: Page,
  spec: InstallViaSettings,
  timeout: number,
): Promise<void> {
  // Open Settings
  await page.evaluate(() => {
    (window as any).app.commands.executeCommandById('app:open-settings');
  });
  await page.waitForSelector('.modal', { timeout: 5_000 });
  await page.waitForTimeout(500);

  // Click the nav item ("Community plugins" / "Appearance") in the settings nav
  const navItem = page.locator('.vertical-tab-nav-item', {
    hasText: spec.navText,
  });
  if (await navItem.isVisible().catch(() => false)) {
    await navItem.click();
    await page.waitForTimeout(500);
  }

  // Installer-specific branches before the search
  if (spec.afterNav) {
    await spec.afterNav();
  }

  // Search — the search input is inside the community browser modal
  const searchInput = page.locator('.modal input[type="search"]').first();
  if (await searchInput.isVisible().catch(() => false)) {
    await searchInput.fill(spec.searchTarget);
    // Wait for search results to load (network request + render)
    await page.waitForTimeout(3000);
  }

  // Find the item in search results — items use .community-item with a title element inside
  const item = page
    .locator('.community-item')
    .filter({
      has: page.locator(spec.itemTextSelector, { hasText: spec.searchTarget }),
    })
    .first();

  if (await item.isVisible().catch(() => false)) {
    await item.click();
    // Wait for the detail panel to load
    await page.waitForTimeout(1500);

    // Click "Install" button
    const installBtn = page.locator(spec.installSelector, { hasText: 'Install' }).first();
    if (await installBtn.isVisible().catch(() => false)) {
      await installBtn.click();

      // Wait for install to complete — the button text changes (Enable/Options vs Use/Apply)
      await page.waitForFunction(spec.successCheck, { timeout });
      await page.waitForTimeout(500);

      // Activate if the button is available
      if (spec.activate) {
        await spec.activate();
      }
    }
  } else {
    throw new Error(
      `${spec.notFoundLabel} "${spec.searchTarget}" not found in community ${spec.notFoundLabel.toLowerCase()}s search results`,
    );
  }

  // Close settings — dismiss any notification banners first, then close
  await page.evaluate(() => {
    // Dismiss any success/error notice banners that may overlay the close button
    document.querySelectorAll('.notice-container .notice').forEach((n) => n.remove());
  });
  await page.waitForTimeout(200);
  const closeBtn = page.locator('.modal-close-button').first();
  if (await closeBtn.isVisible().catch(() => false)) {
    await closeBtn.click({ force: true }).catch(async () => {
      // Fallback: close via keyboard. Best-effort — the modal may already be gone.
      await page.keyboard.press('Escape').catch(() => {});
    });
  }
  await page.waitForTimeout(300);
}
