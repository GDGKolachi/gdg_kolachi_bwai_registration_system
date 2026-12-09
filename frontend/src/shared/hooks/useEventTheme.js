import { useEffect } from 'react';

/** Public page themes an event can pick (`events.form_theme`). Mirrors FORM_THEMES in the backend. */
export const FORM_THEMES = [{ id: 'devfest-2026', name: 'DevFest 2026' }];

export const THEME_BANNERS = {
  'devfest-2026': {
    // Web banner carries the title sponsor; emails keep the plain header.png.
    // Bump `v` whenever the image file changes, so browsers and the CDN fetch the new one.
    src: '/email/devfest-2026/header-title-sponsor.png?v=2',
    alt: 'DevFest 2026 by Google Developer Group Kolachi. Title sponsor: PingPong',
  },
};

/**
 * Puts `theme-<id>` on <body> while a themed event's page is open, so the
 * whole public shell (not just the card) picks up the theme from index.css.
 */
export function useEventTheme(themeId) {
  useEffect(() => {
    if (!themeId || !FORM_THEMES.some((t) => t.id === themeId)) return undefined;
    const cls = `theme-${themeId}`;
    document.body.classList.add(cls);
    return () => document.body.classList.remove(cls);
  }, [themeId]);
}
