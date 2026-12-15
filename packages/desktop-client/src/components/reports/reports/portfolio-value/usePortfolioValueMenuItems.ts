import { useTranslation } from 'react-i18next';

import { useFeatureFlag } from '#hooks/useFeatureFlag';

/** The dashboard's "add widget" menu item while the experimental flag is on. */
export function usePortfolioValueMenuItems() {
  const { t } = useTranslation();
  const enabled = useFeatureFlag('portfolioValueReport');
  return enabled
    ? [
        {
          name: 'portfolio-value-card' as const,
          text: t('Portfolio value card'),
        },
      ]
    : [];
}
