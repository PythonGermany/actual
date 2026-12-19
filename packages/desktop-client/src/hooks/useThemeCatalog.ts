import { useEffect, useState } from 'react';

import type { CatalogTheme } from '#style/customThemes';

/**
 * Catalog location, first match wins:
 *
 * 1. `REACT_APP_THEME_CATALOG_URL` - explicit override, e.g. a fork's catalog
 *    set at build time.
 * 2. The committed file on `master` (or the Netlify review branch).
 */
export function getThemeCatalogUrl(): string {
  const override = import.meta.env.REACT_APP_THEME_CATALOG_URL;
  if (override) {
    return override;
  }

  const branch = import.meta.env.REACT_APP_BRANCH || 'master';
  return `https://raw.githubusercontent.com/actualbudget/actual/${branch}/packages/desktop-client/src/data/customThemeCatalog.json`;
}

/**
 * Custom hook to fetch and manage the theme catalog from GitHub.
 */
export function useThemeCatalog() {
  const [data, setData] = useState<CatalogTheme[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchCatalog = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await fetch(getThemeCatalogUrl());

        if (!response.ok) {
          throw new Error(`Failed to fetch catalog: ${response.statusText}`);
        }

        const data = await response.json();

        // Validate that data is an array
        if (!Array.isArray(data)) {
          throw new Error('Invalid catalog format: expected an array');
        }

        setData(data);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to load theme catalog',
        );
      } finally {
        setIsLoading(false);
      }
    };

    void fetchCatalog();
  }, []);

  return {
    data,
    isLoading,
    error,
  };
}
