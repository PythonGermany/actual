import { Trans, useTranslation } from 'react-i18next';

import { AlignedText } from '@actual-app/components/aligned-text';
import type { CSSProperties } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TooltipContentProps } from 'recharts';

import { FinancialText } from '#components/FinancialText';
import { useRechartsAnimation } from '#components/reports/chart-theme';
import { Container } from '#components/reports/Container';
import { computePadding } from '#components/reports/graphs/util/computePadding';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';
import { useLocale } from '#hooks/useLocale';
import { usePrivacyMode } from '#hooks/usePrivacyMode';

import type { Granularity, PortfolioPoint } from './portfoliovalue';
import { formatPercent } from './portfoliovalueFormat';

const Y_AXIS_WIDTH = 60;
const TOOLTIP_MIN_WIDTH = 220;

type ChartPoint = PortfolioPoint & { x: string; label: string };

type PortfolioValueGraphProps = {
  points: PortfolioPoint[];
  granularity: Granularity;
  compact?: boolean;
  showTooltip?: boolean;
  style?: CSSProperties;
};

/** Value as an area and invested capital as a dashed line; the gap is the gain. */
export function PortfolioValueGraph({
  points,
  granularity,
  compact = false,
  showTooltip = true,
  style,
}: PortfolioValueGraphProps) {
  const format = useFormat();
  const locale = useLocale();
  const privacyMode = usePrivacyMode();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const animationProps = useRechartsAnimation({ animationDuration: 1000 });

  const axisFormat = granularity === 'monthly' ? 'MMM yyyy' : dateFormat;
  const data: ChartPoint[] = points.map(point => ({
    ...point,
    x: monthUtils.format(point.date, axisFormat, locale),
    label: monthUtils.format(point.date, dateFormat, locale),
  }));
  const tickFormatter = (tick: number) =>
    privacyMode ? '...' : format(Math.round(tick), 'financial-no-decimals');

  const leftMargin = compact
    ? 0
    : computePadding(
        data.flatMap(p => [p.value, p.invested]),
        value => format(value, 'financial-no-decimals'),
      );
  const plotLeft = leftMargin + (compact ? 0 : Y_AXIS_WIDTH);

  return (
    <Container
      style={{
        ...style,
        ...(compact && { height: 'auto' }),
        position: 'relative',
      }}
    >
      {(width, height) => (
        <div style={{ ...(!compact && { marginTop: 15 }) }}>
          <ComposedChart
            responsive
            width={width}
            height={height}
            data={data}
            margin={{
              top: 0,
              right: 0,
              left: leftMargin,
              bottom: 0,
            }}
          >
            {!compact && (
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
            )}
            <XAxis
              dataKey="x"
              hide={compact}
              tick={{ fill: theme.pageText }}
              tickLine={{ stroke: theme.pageText }}
            />
            <YAxis
              domain={['auto', 'auto']}
              width={Y_AXIS_WIDTH}
              hide={compact}
              tickFormatter={tickFormatter}
              tick={{ fill: theme.pageText }}
              tickLine={{ stroke: theme.pageText }}
            />
            {/* Recharts keeps tooltips right of the Y axis, so one wider than
            the plot area would run off narrow screens */}
            {showTooltip && (
              <Tooltip
                content={props => <PortfolioTooltip {...props} />}
                isAnimationActive={false}
                wrapperStyle={{
                  minWidth: Math.min(TOOLTIP_MIN_WIDTH, width - plotLeft),
                  maxWidth: width - plotLeft,
                }}
              />
            )}
            <Area
              type="monotone"
              dataKey="value"
              dot={false}
              activeDot={false}
              stroke={theme.reportsChartFill}
              strokeWidth={2}
              fill={theme.reportsChartFill}
              fillOpacity={0.2}
              {...animationProps}
            />
            <Line
              type="monotone"
              dataKey="invested"
              dot={false}
              activeDot={false}
              stroke={theme.pageTextSubdued}
              strokeWidth={1.5}
              strokeDasharray="5 4"
              {...animationProps}
            />
          </ComposedChart>
        </div>
      )}
    </Container>
  );
}

function PortfolioTooltip({ active, payload }: TooltipContentProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const point: ChartPoint | undefined = payload?.[0]?.payload;
  if (!active || !point) {
    return null;
  }
  return (
    <div
      className={css({
        zIndex: 1000,
        pointerEvents: 'none',
        borderRadius: 2,
        // oxlint-disable-next-line actual/no-color-literals
        boxShadow: '0 1px 6px rgba(0, 0, 0, .20)',
        backgroundColor: theme.menuBackground,
        color: theme.menuItemText,
        padding: 10,
      })}
    >
      <div style={{ marginBottom: 10 }}>
        <strong>{point.label}</strong>
      </div>
      <div style={{ lineHeight: 1.5 }}>
        <AlignedText
          left={t('Value:')}
          right={
            <FinancialText as="strong">
              {format(point.value, 'financial')}
            </FinancialText>
          }
        />
        <AlignedText
          left={t('Invested:')}
          right={
            <FinancialText>{format(point.invested, 'financial')}</FinancialText>
          }
        />
        <AlignedText
          left={t('Gain:')}
          right={
            <FinancialText>
              {`${format(point.gain, 'financial')}${
                point.gainPct === null
                  ? ''
                  : ` (${formatPercent(point.gainPct)})`
              }`}
            </FinancialText>
          }
        />
        {point.unpriced.length > 0 && (
          <div
            style={{ marginTop: 8, fontSize: 12, color: theme.pageTextSubdued }}
          >
            <Trans count={point.unpriced.length}>
              {{ count: point.unpriced.length }} positions without a price,
              counted at their invested value
            </Trans>
          </div>
        )}
      </div>
    </div>
  );
}
