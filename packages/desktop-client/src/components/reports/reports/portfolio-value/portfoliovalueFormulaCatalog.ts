// Editor help and autocomplete for the Portfolio Value formula functions (fork-only).
import { t } from 'i18next';

// A FormulaFunctionDef of formulaCatalog.ts, which has no import alias.
type PortfolioFunctionDef = {
  name: string;
  category: 'other';
  modes: Array<'query'>;
  description: string;
  parameters: Array<{ name: string; description: string }>;
};

export function getPortfolioFormulaFunctions(): Record<
  string,
  PortfolioFunctionDef
> {
  const parameters = [
    {
      name: 'widget_name_or_id',
      description: t('Quoted name of a Portfolio Value widget, or its id'),
    },
  ];
  return {
    PORTFOLIO_GAIN: {
      name: 'PORTFOLIO_GAIN',
      category: 'other',
      modes: ['query'],
      description: t(
        "Today's unrealized gain of a Portfolio Value widget: market value minus invested capital, from the widget's saved settings and prices.",
      ),
      parameters,
    },
    PORTFOLIO_VALUE: {
      name: 'PORTFOLIO_VALUE',
      category: 'other',
      modes: ['query'],
      description: t(
        "Today's market value of a Portfolio Value widget's holdings, from the widget's saved settings and prices.",
      ),
      parameters,
    },
  };
}
