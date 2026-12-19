import { afterEach, describe, expect, it, vi } from 'vitest';

import { getThemeCatalogUrl } from './useThemeCatalog';

const UPSTREAM_CATALOG =
  'https://raw.githubusercontent.com/actualbudget/actual/master/packages/desktop-client/src/data/customThemeCatalog.json';

describe('getThemeCatalogUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('defaults to the committed catalog on master', () => {
    vi.stubEnv('REACT_APP_THEME_CATALOG_URL', '');
    vi.stubEnv('REACT_APP_BRANCH', '');
    expect(getThemeCatalogUrl()).toBe(UPSTREAM_CATALOG);
  });

  it('uses the review branch when one is set', () => {
    vi.stubEnv('REACT_APP_THEME_CATALOG_URL', '');
    vi.stubEnv('REACT_APP_BRANCH', 'my-branch');
    expect(getThemeCatalogUrl()).toBe(
      'https://raw.githubusercontent.com/actualbudget/actual/my-branch/packages/desktop-client/src/data/customThemeCatalog.json',
    );
  });

  it('prefers the explicit override over the branch', () => {
    const override =
      'https://raw.githubusercontent.com/PythonGermany/actual/deploy/packages/desktop-client/src/data/customThemeCatalog.json';
    vi.stubEnv('REACT_APP_THEME_CATALOG_URL', override);
    vi.stubEnv('REACT_APP_BRANCH', 'my-branch');
    expect(getThemeCatalogUrl()).toBe(override);
  });
});
