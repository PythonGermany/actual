# Balance Forecast Report

<ExperimentalFeatureWarning issueId="7669" />

## What it is

The Balance Forecast report projects future balances from posted transaction history, upcoming scheduled transactions, or Tracking Budget plans. Use it to spot possible shortfalls, compare date ranges, and see how planned income and expenses may affect your balances over time.

![The Balance Forecast report projecting the Bank of America balance day by day over the next six months](/img/experimental/balance-forecast-report/balance-forecast-report-overview@2x.webp)

## How balances are predicted

The report starts by resolving the selected accounts, filters, and forecast date range. It then calculates a starting balance from posted transactions before the forecast begins.

By default, Actual expands scheduled transactions into simulated occurrences up to the forecast end date. Schedule rules are applied to those simulated transactions, and transfer schedules generate matching transfer legs when both sides can be assigned to accounts.

For each forecast day, Actual updates the running balance with posted transactions on that day plus simulated scheduled transactions on that day. Monthly granularity shows the same running balance grouped by month.

Tracking Budget files can also use **Tracking budget** as the forecast source. This mode starts from the current on-budget balance and projects each month by adding budgeted income and subtracting budgeted expenses. It does not use schedules, account filters, or report filters, and it always uses monthly granularity.

## Balance Targets

A target is a balance you want a forecast line to reach, such as $5,000 in savings by the end of the year. Each forecast line can have several targets:

1. Select **Compare lines** (or **Edit lines**) in the report header to open the line editor.
2. Under **Targets**, select **Add target**. A new target starts at the line's ending balance.
3. Choose what the amount means:
   - **exactly**: the amount is the balance to reach.
   - **previous target +**: the amount is added to the previous target. For example, $1,000 after a $5,000 target asks for $6,000.
   - **balance at previous target +**: the amount is added to the line's balance on the previous target's date. That is the actual balance if the date has passed, and the forecast if it is still ahead. Select **at least previous target +** to set a minimum: the target then asks for the previous target plus the amount whenever that is higher, so falling short of one target doesn't lower the next one.
4. Choose when the target is due:
   - **End of range**: the target follows the end of the report's date range.
   - **Date**: the target is due on the date you pick.
5. Select **Save widget** to keep the targets for the dashboard widget.

"Previous" means the target due just before, not the row above it in the list. The earliest target builds on today's balance, or on the balance at the start of the range if the range starts later. Use a negative amount to plan for a lower balance. The editor shows the balance each relative target works out to.

:::note

A target based on the balance at the previous target can only be calculated when that date is inside the report's date range. Otherwise the editor says so and the target is not drawn. Widen the date range to include the earlier target.

:::

The chart draws a grey dashed line straight from today's balance to the next target, then on to each following target, with a small circle on each target. If the forecast line stays above the dashed line, you are on track. Targets that are already due are not drawn. On monthly charts, a target is placed on the month it falls in.

The table above the chart shows each line's next target and how far the forecast is ahead of it or short of it on that date.

## Important information

- The forecast is only as accurate as your schedules and the assumptions they represent.
- Account filters limit the forecast to the selected accounts.
- Report filters affect which posted transactions and scheduled transactions are included.
- Tracking Budget forecasts are on-budget and non-account-specific.
- Planning beyond 12 months in Tracking Budget mode is future product scope.
- Schedules without an account can be included when forecasting the total budget balance without an explicit account filter. They cannot be assigned to a specific real account.
- Transfers are included when the forecast can resolve the relevant account information.

## Display options

- **Start / End**: pick the forecast date range.
- **Quick ranges**: choose future presets from the report header.
- **Granularity**: switch between monthly and daily views.
- **Forecast source**: choose scheduled transactions, or choose Tracking Budget in Tracking Budget files.
- **Filters**: use the Filter button to narrow the transactions and schedules included in scheduled transaction forecasts. Filters are ignored when the forecast source is Tracking Budget.
- **Compare lines**: compare up to four lines with their own accounts, filters, and [balance targets](#balance-targets).
- **Save widget**: save the current report settings back to the dashboard widget.

## Quick troubleshooting

- **Forecast looks flat**: check whether the selected range is too long or whether the balance changes are small relative to the overall account balance.
- **Schedules are missing**: verify that the schedules are active and have enough account information for the selected account scope.
- **Balance looks wrong**: check account filters, report filters, transfer schedules, and whether the relevant future transactions are scheduled.

## Related

- [Reports index](../reports/index.md) — other report types and tips.
- [Schedules](../schedules.md) — manage the scheduled transactions used by the forecast.
