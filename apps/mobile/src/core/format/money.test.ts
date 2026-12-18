import { formatBrlFromCents } from './money';

/** `Intl.NumberFormat('pt-BR')` separa `R$` do valor com U+00A0. */
const normalize = (value: string) => value.replace(/\u00a0/g, ' ');

describe('formatBrlFromCents', () => {
  it.each([
    [0, 'R$ 0,00'],
    [8550, 'R$ 85,50'],
    [100000, 'R$ 1.000,00'],
    [123456, 'R$ 1.234,56'],
  ] as Array<[number, string]>)(
    'formata %d centavos como "%s"',
    (cents, expected) => {
      expect(normalize(formatBrlFromCents(cents))).toBe(expected);
    },
  );
});
