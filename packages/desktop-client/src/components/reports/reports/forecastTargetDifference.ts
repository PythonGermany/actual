import { theme } from '@actual-app/components/theme';

/** Color for a forecast-minus-target difference: negative is short of it. */
export function differenceColor(difference: number) {
  return difference < 0
    ? theme.reportsNumberNegative
    : theme.reportsNumberPositive;
}
