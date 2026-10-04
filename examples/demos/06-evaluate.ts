import { defineScript } from 'obsidian-demo-recorder';

/**
 * Demo 6: JavaScript Evaluate
 *
 * Actions demonstrated:
 *   - evaluate with DOM queries (querySelector, querySelectorAll)
 *   - evaluate with conditional logic (if/else, Array.find)
 *   - evaluate for DOM modification (style changes, content updates)
 *   - evaluate with return values (logged via description)
 *   - evaluate for smooth scrolling (scrollIntoView)
 *   - evaluate for reading page state
 *
 * Verification:
 *   - DOM queries find and interact with elements
 *   - Conditional logic executes different branches
 *   - DOM modifications are visible in the recording
 *   - Return values are captured (logged in verbose mode)
 *   - Custom scrolling animations work smoothly
 */

export default defineScript({
  id: 'demo-evaluate',
  title: 'JavaScript Evaluate',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,

  setup: {
    vault: {
      files: [
        {
          path: 'Untitled.md',
          content: '',
        },
        {
          path: 'Project Status.md',
          content:
            '| Phase | Status | Progress |\n|-------|--------|----------|\n| Design | Complete | 100% |\n| Development | Active | 75% |\n| Testing | Pending | 0% |\n| Deployment | Not Started | 0% |\n',
        },
      ],
    },
    settings: {
      spellcheck: false,
      readableLineLength: false,
    },
    hideRightSidebar: true,
    hideStatusBar: true,
  },

  titleCard: {
    text: 'JavaScript Evaluate',
    subtitle: 'DOM queries · conditionals · page interaction',
    duration: 3,
  },

  scenes: [
    // ── DOM query: read page state ──
    {
      id: 'dom-query',
      name: 'evaluate — query DOM for page state',
      actions: [
        { type: 'overlay-show', text: 'evaluate — query DOM for page info', duration: 2500 },
        { type: 'open-file', name: 'Project Status' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },
        { type: 'wait', ms: 300 },
        {
          type: 'evaluate',
          fn: `(() => {
            const lines = document.querySelectorAll('.cm-line');
            const lineCount = lines.length;
            const content = document.querySelector('.cm-content');
            const charCount = content ? content.textContent.length : 0;
            window._demoInfo = { lines: lineCount, chars: charCount };
            return 'Found ' + lineCount + ' lines, ' + charCount + ' characters';
          })()`,
          description: 'Count lines and characters in editor',
        },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── Conditional logic ──
    {
      id: 'conditional',
      name: 'evaluate — conditional logic based on DOM state',
      actions: [
        {
          type: 'overlay-show',
          text: 'evaluate — conditional: check sidebar state',
          duration: 2500,
        },
        {
          type: 'evaluate',
          fn: `(() => {
            const sidebar = document.querySelector('.workspace-split.mod-left-split');
            if (!sidebar) return 'sidebar not found';
            const isVisible = sidebar.offsetWidth > 0;
            if (isVisible) {
              return 'Left sidebar is visible (' + sidebar.offsetWidth + 'px wide)';
            } else {
              return 'Left sidebar is hidden';
            }
          })()`,
          description: 'Check if left sidebar is visible',
        },
        { type: 'wait', ms: 1000 },

        // Act on the condition
        { type: 'overlay-show', text: 'evaluate — conditional: check tab count', duration: 2500 },
        {
          type: 'evaluate',
          fn: `(() => {
            const tabs = document.querySelectorAll('.workspace-tab-header');
            if (tabs.length === 0) return 'no tabs found';
            const activeTab = document.querySelector('.workspace-tab-header.is-active');
            const activeName = activeTab ? activeTab.textContent.trim() : 'none';
            return tabs.length + ' tab(s) open, active: ' + activeName;
          })()`,
          description: 'Count tabs and find active tab',
        },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── DOM modification: style changes ──
    {
      id: 'dom-style',
      name: 'evaluate — modify DOM styles',
      actions: [
        { type: 'overlay-show', text: 'evaluate — highlight editor border', duration: 2500 },
        {
          type: 'evaluate',
          fn: `(() => {
            const editor = document.querySelector('.workspace-leaf.mod-active .cm-editor');
            if (!editor) return 'editor not found';
            editor.style.outline = '2px solid rgba(166, 227, 161, 0.7)';
            editor.style.outlineOffset = '-2px';
            editor.style.transition = 'outline 0.3s ease';
            setTimeout(() => { editor.style.outline = 'none'; }, 3000);
            return 'Editor highlighted with green border';
          })()`,
          description: 'Highlight editor with colored border',
        },
        { type: 'wait', ms: 3500 },

        // Style a file in the explorer
        { type: 'overlay-show', text: 'evaluate — style active tab header', duration: 2500 },
        {
          type: 'evaluate',
          fn: `(() => {
            const activeTab = document.querySelector('.workspace-tab-header.is-active');
            if (!activeTab) return 'no active tab found';
            activeTab.style.background = 'rgba(166, 227, 161, 0.15)';
            activeTab.style.borderRadius = '4px';
            setTimeout(() => {
              activeTab.style.background = '';
              activeTab.style.borderRadius = '';
            }, 3000);
            return 'Active tab highlighted';
          })()`,
          description: 'Highlight active tab header',
        },
        { type: 'wait', ms: 3500 },
      ],
    },

    // ── DOM modification: content updates ──
    {
      id: 'dom-content',
      name: 'evaluate — modify page content',
      actions: [
        { type: 'overlay-show', text: 'evaluate — inject a status badge', duration: 2500 },
        {
          type: 'evaluate',
          fn: `(() => {
            const badge = document.createElement('div');
            badge.textContent = '75% Complete';
            badge.style.cssText = 'position:fixed;top:60px;right:20px;z-index:99999;background:linear-gradient(135deg,#a6e3a1,#89b4fa);color:#1e1e2e;padding:8px 16px;border-radius:20px;font-size:14px;font-weight:600;font-family:system-ui;box-shadow:0 2px 8px rgba(0,0,0,0.3);';
            document.body.appendChild(badge);
            window._demoBadge = badge;
            setTimeout(() => badge.remove(), 5000);
            return 'Badge injected: 75% Complete';
          })()`,
          description: 'Inject progress badge into page',
        },
        { type: 'wait', ms: 3000 },

        // Update the badge
        { type: 'overlay-show', text: 'evaluate — update badge to 100%', duration: 2500 },
        {
          type: 'evaluate',
          fn: `(() => {
            const badge = window._demoBadge;
            if (badge) {
              badge.textContent = '100% Complete';
              badge.style.background = 'linear-gradient(135deg,#a6e3a1,#f9e2af)';
            }
            return 'Badge updated to 100%';
          })()`,
          description: 'Update progress badge to 100%',
        },
        { type: 'wait', ms: 2500 },
      ],
    },

    // ── Smooth scrolling with evaluate ──
    {
      id: 'smooth-scroll',
      name: 'evaluate — smooth scrolling with scrollIntoView',
      actions: [
        {
          type: 'overlay-show',
          text: 'evaluate — smooth scroll via scrollIntoView',
          duration: 2500,
        },
        { type: 'press', key: 'End' },
        { type: 'wait', ms: 500 },
        {
          type: 'evaluate',
          fn: `(() => {
            const firstLine = document.querySelector('.cm-line');
            if (firstLine) {
              firstLine.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
            return 'Scrolled to top';
          })()`,
          description: 'Smooth scroll to first line',
        },
        { type: 'wait', ms: 2000 },
      ],
    },

    // ── Click custom elements ──
    {
      id: 'custom-click',
      name: 'evaluate — click elements not reachable by selector',
      actions: [
        { type: 'overlay-show', text: 'evaluate — click active tab to close', duration: 2500 },
        {
          type: 'evaluate',
          fn: `(() => {
            const tabs = document.querySelectorAll('.workspace-tab-header');
            const tabCount = tabs.length;
            return 'Found ' + tabCount + ' open tab(s)';
          })()`,
          description: 'Count open tabs',
        },
        { type: 'wait', ms: 1000 },
      ],
    },
  ],

  endCard: {
    text: 'JavaScript Evaluate',
    subtitle: 'DOM queries · conditionals · page interaction',
    duration: 2,
  },
});
