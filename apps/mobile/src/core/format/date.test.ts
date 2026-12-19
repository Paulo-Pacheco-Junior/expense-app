import { formatDateFromIso, formatDateTimeFromIso } from './date';

/** `Intl.DateTimeFormat('pt-BR')` pode usar U+00A0 na saída. */
const normalize = (value: string) => value.replace(/\u00a0/g, ' ');

describe('formatDateFromIso', () => {
  it('formata 03:30 UTC como o mesmo dia no fuso de São Paulo', () => {
    expect(normalize(formatDateFromIso('2026-12-17T03:30:00.000Z'))).toBe(
      '17/12/2026',
    );
  });

  it('usa o dia local quando o UTC ainda está no dia anterior', () => {
    // 02:00 UTC de 01/01 já é 31/12 do ano anterior em São Paulo (UTC-3).
    expect(formatDateFromIso('2026-01-01T02:00:00.000Z')).toBe('31/12/2025');
  });

  it('retorna "—" para um valor que não é data', () => {
    expect(formatDateFromIso('não é uma data')).toBe('—');
    expect(formatDateFromIso('')).toBe('—');
  });
});

describe('formatDateTimeFromIso', () => {
  it('formata 03:30 UTC como 17/12/2026, 00:30 no fuso de São Paulo', () => {
    expect(normalize(formatDateTimeFromIso('2026-12-17T03:30:00.000Z'))).toBe(
      '17/12/2026, 00:30',
    );
  });

  it('usa a hora local quando o UTC vira o dia anterior', () => {
    expect(normalize(formatDateTimeFromIso('2026-01-01T02:00:00.000Z'))).toBe(
      '31/12/2025, 23:00',
    );
  });

  it('retorna "—" para um valor que não é data', () => {
    expect(formatDateTimeFromIso('não é uma data')).toBe('—');
    expect(formatDateTimeFromIso('')).toBe('—');
  });
});
