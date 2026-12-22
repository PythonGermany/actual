import { Provider } from 'react-redux';

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runInThisContext } from 'node:vm';

import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { configureTestAppStore, createTestQueryClient } from '#mocks';
import { mergeGlobalPrefs } from '#prefs/prefsSlice';

import {
  loadStartupThemePrefs,
  MAX_STARTUP_THEME_PREFS_LENGTH,
  STARTUP_BACKGROUND_KEY,
  STARTUP_THEME_PREFS_KEY,
} from './startupTheme';
import { CustomThemeStyle, ThemeStyle } from './theme';

const startupThemeScript = readFileSync(
  path.resolve(import.meta.dirname, '../../public/static/startup-theme.js'),
  'utf8',
);
const originalMatchMedia = window.matchMedia;

function mockSystemScheme(scheme: 'light' | 'dark') {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({ matches: query.includes(scheme) }),
  });
}

function renderThemeStyles() {
  const store = configureTestAppStore({ queryClient: createTestQueryClient() });
  render(
    <Provider store={store}>
      <ThemeStyle />
      <CustomThemeStyle />
    </Provider>,
  );
  return store;
}

function runStartupScript() {
  runInThisContext(startupThemeScript);
  return document.documentElement.style.getPropertyValue(
    '--startup-background',
  );
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('style');
  mockSystemScheme('light');
});

afterEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: originalMatchMedia,
  });
});

describe('startup theme prefs', () => {
  it('restores the theme prefs of the last session', () => {
    const store = renderThemeStyles();
    const prefs = {
      theme: 'midnight',
      preferredDarkTheme: 'dark',
      customCssOverride: ':root { --color-pageBackground: #000000; }',
    } as const;
    act(() => {
      store.dispatch(mergeGlobalPrefs(prefs));
    });

    expect(loadStartupThemePrefs()).toEqual(prefs);
  });

  it('keeps the saved theme until the prefs are loaded', () => {
    localStorage.setItem(STARTUP_BACKGROUND_KEY, 'saved background');
    localStorage.setItem(STARTUP_THEME_PREFS_KEY, 'saved prefs');

    renderThemeStyles();

    expect(localStorage.getItem(STARTUP_BACKGROUND_KEY)).toBe(
      'saved background',
    );
    expect(localStorage.getItem(STARTUP_THEME_PREFS_KEY)).toBe('saved prefs');
  });

  it('only remembers the background of themes that are too large', () => {
    const store = renderThemeStyles();
    act(() => {
      store.dispatch(mergeGlobalPrefs({ theme: 'dark' }));
    });
    expect(loadStartupThemePrefs().theme).toBe('dark');

    act(() => {
      store.dispatch(
        mergeGlobalPrefs({
          installedCustomLightTheme: 'x'.repeat(MAX_STARTUP_THEME_PREFS_LENGTH),
        }),
      );
    });

    expect(loadStartupThemePrefs()).toEqual({});
    expect(localStorage.getItem(STARTUP_BACKGROUND_KEY)).not.toBeNull();
  });

  it.each(['{broken', 'null', '"dark"', '{"theme":"unknown"}'])(
    'ignores the invalid value %s',
    value => {
      localStorage.setItem(STARTUP_THEME_PREFS_KEY, value);
      expect(loadStartupThemePrefs()).toEqual({});
    },
  );
});

describe('startup background script', () => {
  it('applies the background saved by the app', () => {
    document.documentElement.style.setProperty(
      '--color-pageBackground',
      '#123456',
    );
    const store = renderThemeStyles();
    act(() => {
      store.dispatch(mergeGlobalPrefs({ theme: 'dark' }));
    });

    expect(runStartupScript()).toBe('#123456');
  });

  it('ignores a system theme background after the system scheme changed', () => {
    document.documentElement.style.setProperty(
      '--color-pageBackground',
      '#123456',
    );
    const store = renderThemeStyles();
    act(() => {
      store.dispatch(mergeGlobalPrefs({ theme: 'auto' }));
    });

    mockSystemScheme('dark');
    expect(runStartupScript()).toBe('');

    mockSystemScheme('light');
    expect(runStartupScript()).toBe('#123456');
  });

  it('keeps the default background without a saved one', () => {
    expect(runStartupScript()).toBe('');

    localStorage.setItem(STARTUP_BACKGROUND_KEY, '{broken');
    expect(runStartupScript()).toBe('');
  });
});
