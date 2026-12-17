import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, expect, it } from 'vitest';

import {
  excelFormulaExtension,
  FORMULA_NUMBER_CLASS,
  getFormulaStringCompletionEdit,
} from './codeMirror-excelLanguage';

describe('excelFormulaExtension', () => {
  it('marks number literals so privacy mode can redact them', () => {
    const view = new EditorView({
      state: EditorState.create({
        doc: '=ROUND(1234.5 * 12, 2)',
        extensions: excelFormulaExtension('transaction'),
      }),
      parent: document.body,
    });

    const numbers = [
      ...view.contentDOM.querySelectorAll(`.${FORMULA_NUMBER_CLASS}`),
    ].map(element => element.textContent);
    view.destroy();

    expect(numbers).toEqual(['1234.5', '12', '2']);
  });
});

describe('getFormulaStringCompletionEdit', () => {
  it('completes formula string values with or without existing quotes', () => {
    expect(
      getFormulaStringCompletionEdit({
        value: 'spent',
        hasOpeningQuote: false,
        hasClosingQuote: false,
      }),
    ).toEqual({ text: '"spent"', offsetClosingQuote: 0 });

    expect(
      getFormulaStringCompletionEdit({
        value: 'spent',
        hasOpeningQuote: true,
        hasClosingQuote: false,
      }),
    ).toEqual({ text: 'spent"', offsetClosingQuote: 0 });

    expect(
      getFormulaStringCompletionEdit({
        value: 'spent',
        hasOpeningQuote: true,
        hasClosingQuote: true,
      }),
    ).toEqual({ text: 'spent"', offsetClosingQuote: 1 });
  });
});
