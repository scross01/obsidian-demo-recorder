// Custom VitePress theme with Obsidian-inspired styling
import DefaultTheme from 'vitepress/theme';
import { h } from 'vue';
import './custom.css';

/**
 * The header lockup: The Pane + the wordmark.
 *
 * The mark is inlined rather than `<img src="/logo.svg">` on purpose. The
 * standalone asset follows `prefers-color-scheme`, but the site follows its own
 * appearance toggle — so a visitor with a dark site on a light-mode browser
 * would get the dark violet drawn on the dark nav bar, 2.93:1. That is the
 * exact misuse the brand docs call out. Inlined, the mark inherits the site's
 * own `--vp-c-brand-1` and is correct under every combination.
 *
 * Wordmark: "Obsidian" in text colour, "Demo Recorder" in the brand accent.
 * The split is deliberate — leading with the violet half keeps the product
 * name, and a lockup where "Obsidian" carries the accent reads as an official
 * Obsidian project. It is not one.
 *
 * Size: 28px, not 24px and certainly not the 22px this used to render. The
 * brand document sets a 24px floor for mark-pane, and the mark's three sidebar
 * rows are 1.4 units on a 32-unit grid — 0.96px at 22px, where they smear
 * into a grey blur rather than reading as lines. At 28px they are 1.23px. 24px
 * would technically clear the floor at 1.05px, but 28px survives a 1x display
 * with margin and keeps the mark's optical weight balanced against 15px text
 * across a 9px gap. Do not shrink this for aesthetics.
 */
function Mark() {
  return h(
    'svg',
    {
      class: 'odr-mark',
      viewBox: '0 0 32 32',
      width: 28,
      height: 28,
      'aria-hidden': 'true',
      focusable: 'false',
    },
    [
      h('g', {
        fill: 'none',
        'stroke-linecap': 'butt',
        'stroke-linejoin': 'round',
      }, [
        h('path', {
          d: 'M5.7 5H26.3A3.2 3.2 0 0 1 29.5 8.2V23.8A3.2 3.2 0 0 1 26.3 27H5.7A3.2 3.2 0 0 1 2.5 23.8V8.2A3.2 3.2 0 0 1 5.7 5Z',
          'stroke-width': 1.8,
        }),
        h('path', { d: 'M12.6 5V27', 'stroke-width': 1.8 }),
        h('path', { d: 'M5.6 12H9.9', 'stroke-width': 1.4 }),
        h('path', { d: 'M5.6 16H9.9', 'stroke-width': 1.4 }),
        h('path', { d: 'M5.6 20H9.9', 'stroke-width': 1.4 }),
      ]),
      h('path', {
        // Synced from brand/svg/mark-pane-light.svg. The play's x is SOLVED in
        // build-logos.mjs via centredPlay() (its rounded apex is drawn further
        // right than its path coordinate), so it must not be hand-edited here.
        // If you change the mark's geometry, copy the regenerated path across
        // rather than nudging these numbers.
        d: 'M17.733 12.24A0.9 0.9 0 0 1 19.186 11.53L24.02 15.29A0.9 0.9 0 0 1 24.02 16.71L19.186 20.47A0.9 0.9 0 0 1 17.733 19.76Z',
      }),
    ],
  );
}

function Lockup() {
  return h('a', { class: 'odr-lockup', href: '/' }, [
    h(Mark),
    h('span', { class: 'odr-lockup__word' }, [
      h('span', { class: 'odr-lockup__plain' }, 'Obsidian '),
      h('span', { class: 'odr-lockup__brand' }, 'Demo Recorder'),
    ]),
  ]);
}

export default {
  extends: DefaultTheme,
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      'nav-bar-content-before': () => h(Lockup),
    }),
};
