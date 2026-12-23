import { useState } from 'react';

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { TestProviders } from '#mocks';

import { DEFAULT_TAX_RATE } from './capitaltax';
import type { CapitalTaxConfig } from './capitaltax-spreadsheet';
import { CapitalTaxConfiguration } from './CapitalTaxConfiguration';

const TAX_RATE = 'Tax rate (%)';
const BASISZINS = 'Basiszins 2026 (%)';

function Harness({
  onConfigChange,
}: {
  onConfigChange: (patch: Partial<CapitalTaxConfig>) => void;
}) {
  const [config, setConfig] = useState<CapitalTaxConfig>({
    accounts: [],
    freibetrag: 1000,
    taxRate: DEFAULT_TAX_RATE,
    basiszinsOverride: null,
  });
  return (
    <CapitalTaxConfiguration
      accounts={[]}
      config={config}
      taxYear={2026}
      showAccounts={false}
      onConfigChange={patch => {
        onConfigChange(patch);
        setConfig(prev => ({ ...prev, ...patch }));
      }}
      sell={{}}
      onSellChange={vi.fn()}
    />
  );
}

function setup() {
  const onConfigChange = vi.fn();
  render(<Harness onConfigChange={onConfigChange} />, {
    wrapper: TestProviders,
  });
  return { user: userEvent.setup(), onConfigChange };
}

describe('CapitalTaxConfiguration', () => {
  it.each([
    { label: TAX_RATE, shown: 26.375 },
    { label: BASISZINS, shown: 3.2 },
  ])('keeps an untouched $label on blur', async ({ label, shown }) => {
    const { user, onConfigChange } = setup();
    const input = screen.getByLabelText(label);
    expect(input).toHaveValue(shown);

    await user.click(input);
    await user.tab();

    expect(input).toHaveValue(shown);
    expect(onConfigChange).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: TAX_RATE,
      typed: '27.995',
      patch: { taxRate: expect.closeTo(0.27995, 10) },
      original: '26.375',
      originalPatch: { taxRate: DEFAULT_TAX_RATE },
    },
    {
      label: BASISZINS,
      typed: '2.53',
      patch: { basiszinsOverride: expect.closeTo(0.0253, 10) },
      original: '3.2',
      originalPatch: { basiszinsOverride: null },
    },
  ])(
    'saves a changed $label as a fraction and can change it back',
    async ({ label, typed, patch, original, originalPatch }) => {
      const { user, onConfigChange } = setup();
      const input = screen.getByLabelText(label);

      await user.clear(input);
      await user.type(input, typed);
      await user.tab();
      expect(input).toHaveValue(Number(typed));
      expect(onConfigChange).toHaveBeenLastCalledWith(patch);

      await user.clear(input);
      await user.type(input, original);
      await user.tab();
      expect(input).toHaveValue(Number(original));
      expect(onConfigChange).toHaveBeenLastCalledWith(originalPatch);
    },
  );
});
