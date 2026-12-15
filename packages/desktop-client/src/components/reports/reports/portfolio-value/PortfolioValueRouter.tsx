import { Route, Routes, useParams } from 'react-router';

import { LoadingIndicator } from '#components/reports/LoadingIndicator';
import { useDashboardWidget } from '#hooks/useDashboardWidget';
import { useFeatureFlag } from '#hooks/useFeatureFlag';

import { PortfolioValueReport } from './PortfolioValueReport';
import type { PortfolioValueWidget } from './portfoliovalueTypes';

/** Routes under /reports/portfolio-value; nothing while the experimental flag is off. */
export function PortfolioValueRouter() {
  const enabled = useFeatureFlag('portfolioValueReport');
  if (!enabled) {
    return null;
  }
  return (
    <Routes>
      <Route path="/" element={<PortfolioValue />} />
      <Route path="/:id" element={<PortfolioValue />} />
    </Routes>
  );
}

/** Loads the widget, then mounts the report. */
function PortfolioValue() {
  const params = useParams();
  const { data: widget, isLoading } = useDashboardWidget<PortfolioValueWidget>({
    id: params.id,
    type: 'portfolio-value-card',
  });

  if (isLoading) {
    return <LoadingIndicator />;
  }
  return <PortfolioValueReport key={widget?.id ?? 'unsaved'} widget={widget} />;
}
