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
3. Enter the balance to reach, or select **ƒ** to calculate it with a formula (see below).
4. Choose when the target is due:
   - **End of range**: the target follows the end of the report's date range.
   - **Date**: the target is due on the date you pick.
5. Select **Save widget** to keep the targets for the dashboard widget.

The chart draws a grey dashed line straight from today's balance to the next target, then on to each following target, with a small circle on each target. If the forecast line stays above the dashed line, you are on track. Targets that are already due are not drawn. On monthly charts, a target is placed on the month it falls in.

The table above the chart shows each line's next target and how far the forecast is ahead of it or short of it on that date. When the dashed line reaches the end of the range, the ending balance shows how far it is ahead of or short of the dashed line there.

### Targets From a Formula

With [Excel formula mode](./formulas.md) turned on, each target has an **ƒ** button. Select it to calculate the balance to reach with a formula, written the same way as a [rule formula](./formulas.md#rule-formulas). The editor shows the balance the formula works out to. Select **ƒ** again to keep that balance as a fixed amount.

A target formula can use these values:

| Value              | Meaning                                                                                                                                                          |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `today_balance`    | The line's balance today, or at the start of the range if the range starts later. The dashed line starts here.                                                   |
| `previous_target`  | The balance the previous target asks for. For the first target, this is `today_balance`.                                                                         |
| `previous_balance` | The line's balance on the previous target's date: the actual balance if the date has passed, the forecast if not. For the first target, this is `today_balance`. |
| `forecast_balance` | The line's forecast on this target's date.                                                                                                                       |
| `today`            | Today's date.                                                                                                                                                    |
| `target_date`      | The date this target is due.                                                                                                                                     |

"Previous" means the target due just before, not the row above it in the list. Some examples:

| Formula                                          | Target                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------- |
| `=previous_target + 1000`                        | $1,000 more than the previous target                                      |
| `=previous_balance + 1000`                       | $1,000 more than the balance on the previous target's date                |
| `=MAX(previous_balance, previous_target) + 1000` | the same, but falling short of the previous target doesn't lower this one |
| `=forecast_balance * 1.1`                        | 10% above the forecast                                                    |

Target formulas can also read budget data, as in [formula cards](./formulas.md#formula-cards):

- `BALANCE_OF("Checking")` gives the account's current balance.
- `BUDGET_QUERY` gives budgeted, spent or balance amounts of categories.
- `QUERY` and `QUERY_COUNT` don't work in targets, because they need the named queries of a formula card.

:::note

Balances are only known inside the report's date range. A formula that uses a balance from outside it, such as `previous_balance` for a target due before the range starts, can't be calculated. The editor says so and the target is not drawn. Widen the date range to include the earlier target.

:::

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
