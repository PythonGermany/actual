import { useParams } from 'react-router';

import type { GermanCapitalTaxWidget } from '@actual-app/core/types/models';

import { LoadingIndicator } from '#components/reports/LoadingIndicator';
import { useDashboardWidget } from '#hooks/useDashboardWidget';

import { GermanCapitalTaxReport } from './GermanCapitalTaxReport';

/** Route entry for /reports/german-capital-tax[/:id]: loads the widget, then mounts the report. */
export function GermanCapitalTax() {
  const params = useParams();
  const { data: widget, isLoading } =
    useDashboardWidget<GermanCapitalTaxWidget>({
      id: params.id,
      type: 'german-capital-tax-card',
    });

  if (isLoading) {
    return <LoadingIndicator />;
  }
  return (
    <GermanCapitalTaxReport key={widget?.id ?? 'unsaved'} widget={widget} />
  );
}
