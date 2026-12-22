import { useEffect } from 'react';

import type { GlobalPrefs } from '@actual-app/core/types/prefs';

import { useGlobalPref } from '#hooks/useGlobalPref';

// The backend owns the theme prefs, but it takes a moment to start. A copy in
// localStorage lets the first render already use the right theme.
export const STARTUP_THEME_PREFS_KEY = 'startup-theme-prefs';
// Also read by public/static/startup-theme.js, keep both in sync.
export const STARTUP_BACKGROUND_KEY = 'startup-background';

// Custom themes can embed fonts of several MB, which would use up the
// localStorage quota.
export const MAX_STARTUP_THEME_PREFS_LENGTH = 1_000_000;

type StartupThemePrefs = Pick<
  GlobalPrefs,
  | 'theme'
  | 'preferredDarkTheme'
  | 'installedCustomLightTheme'
  | 'installedCustomDarkTheme'
  | 'customCssOverride'
>;

export function loadStartupThemePrefs(): StartupThemePrefs {
  try {
    const stored = localStorage.getItem(STARTUP_THEME_PREFS_KEY);
    const prefs: unknown = stored ? JSON.parse(stored) : null;
    if (typeof prefs !== 'object' || prefs === null) {
      return {};
    }

    const {
      theme,
      preferredDarkTheme,
      installedCustomLightTheme,
      installedCustomDarkTheme,
      customCssOverride,
    } = prefs as Record<string, unknown>;

    if (
      theme !== 'light' &&
      theme !== 'dark' &&
      theme !== 'midnight' &&
      theme !== 'auto'
    ) {
      return {};
    }

    return {
      theme,
      preferredDarkTheme:
        preferredDarkTheme === 'midnight' ? 'midnight' : 'dark',
      installedCustomLightTheme: stringOrUndefined(installedCustomLightTheme),
      installedCustomDarkTheme: stringOrUndefined(installedCustomDarkTheme),
      customCssOverride: stringOrUndefined(customCssOverride),
    };
  } catch {
    // Unavailable or corrupt storage only costs us the flash-free startup.
    return {};
  }
}

/**
 * Remembers the active theme for the next startup. Must be used in a component
 * that renders with the theme styles, so the page background can be resolved.
 */
export function useSaveStartupTheme() {
  const [theme] = useGlobalPref('theme');
  const [preferredDarkTheme] = useGlobalPref('preferredDarkTheme');
  const [installedCustomLightTheme] = useGlobalPref(
    'installedCustomLightTheme',
  );
  const [installedCustomDarkTheme] = useGlobalPref('installedCustomDarkTheme');
  const [customCssOverride] = useGlobalPref('customCssOverride');

  useEffect(() => {
    // Not loaded yet, keep what the last session saved.
    if (theme === undefined) return;

    saveStartupTheme({
      theme,
      preferredDarkTheme,
      installedCustomLightTheme,
      installedCustomDarkTheme,
      customCssOverride,
    });
  }, [
    theme,
    preferredDarkTheme,
    installedCustomLightTheme,
    installedCustomDarkTheme,
    customCssOverride,
  ]);
}

function saveStartupTheme(prefs: StartupThemePrefs) {
  try {
    const background = window
      .getComputedStyle(document.documentElement)
      .getPropertyValue('--color-pageBackground')
      .trim();
    localStorage.setItem(
      STARTUP_BACKGROUND_KEY,
      JSON.stringify({
        color: background,
        // With the system theme, the color only fits the current scheme.
        isDark:
          prefs.theme === 'auto'
            ? window.matchMedia('(prefers-color-scheme: dark)').matches
            : undefined,
      }),
    );

    const serializedPrefs = JSON.stringify(prefs);
    if (serializedPrefs.length > MAX_STARTUP_THEME_PREFS_LENGTH) {
      localStorage.removeItem(STARTUP_THEME_PREFS_KEY);
    } else {
      localStorage.setItem(STARTUP_THEME_PREFS_KEY, serializedPrefs);
    }
  } catch (error) {
    console.warn('Could not remember the theme for the next startup:', error);
  }
}

function stringOrUndefined(value: unknown) {
  return typeof value === 'string' ? value : undefined;
}
