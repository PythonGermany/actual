import type { DashboardWidgetEntity } from '@actual-app/core/types/models';

export type PortfolioValueWidget = Extract<
  DashboardWidgetEntity,
  { type: 'portfolio-value-card' }
>;

export type PortfolioValueSettings = NonNullable<PortfolioValueWidget['meta']>;
