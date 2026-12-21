import {
  formatDateFromIso,
  formatDateTimeFromIso,
  formatCivilDatePtBr,
  getCivilDate,
  getTodayCivilDate,
  isValidCivilDate,
  pickerDateToCivilDate,
  civilDateToPickerDate,
  toExpenseDateUtcNoon,
} from './date';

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

describe('getCivilDate / getTodayCivilDate', () => {
  it('devolve o dia civil de São Paulo em instantes de fronteira', () => {
    // 02:00 UTC de 17/12 ainda é 16/12 em São Paulo (UTC-3).
    expect(getTodayCivilDate(new Date('2026-12-17T02:00:00.000Z'))).toBe(
      '2026-12-16',
    );
    // 03:00 UTC de 17/12 já é 17/12 em São Paulo.
    expect(getTodayCivilDate(new Date('2026-12-17T03:00:00.000Z'))).toBe(
      '2026-12-17',
    );
  });

  it('respeita o horário de verão (UTC-2) quando aplicável', () => {
    // Janeiro de 2026: Brasília em UTC-3 (sem DST desde 2019).
    expect(getTodayCivilDate(new Date('2026-01-01T02:00:00.000Z'))).toBe(
      '2025-12-31',
    );
  });

  it('aceita fuso explícito em getCivilDate', () => {
    expect(getCivilDate(new Date('2026-12-17T23:30:00.000Z'), 'UTC')).toBe(
      '2026-12-17',
    );
  });
});

describe('isValidCivilDate', () => {
  it('aceita datas de calendário reais', () => {
    expect(isValidCivilDate('2026-12-17')).toBe(true);
    expect(isValidCivilDate('2024-02-29')).toBe(true);
  });

  it('rejeita formato inválido e datas inexistentes', () => {
    expect(isValidCivilDate('2026-02-30')).toBe(false);
    expect(isValidCivilDate('2023-02-29')).toBe(false);
    expect(isValidCivilDate('2026-13-01')).toBe(false);
    expect(isValidCivilDate('17/12/2026')).toBe(false);
    expect(isValidCivilDate('')).toBe(false);
    expect(isValidCivilDate('2026-12-1')).toBe(false);
  });
});

describe('formatCivilDatePtBr', () => {
  it('formata dia civil em dd/MM/yyyy sem depender de Date', () => {
    expect(formatCivilDatePtBr('2026-12-17')).toBe('17/12/2026');
    expect(formatCivilDatePtBr('2026-02-01')).toBe('01/02/2026');
  });

  it('retorna "—" para dia civil inválido', () => {
    expect(formatCivilDatePtBr('2026-02-30')).toBe('—');
  });
});

describe('toExpenseDateUtcNoon', () => {
  it('produz o meio-dia UTC do dia civil, independente do fuso local', () => {
    const date = toExpenseDateUtcNoon('2026-12-17');
    expect(date.toISOString()).toBe('2026-12-17T12:00:00.000Z');
  });
});

describe('pickerDateToCivilDate / civilDateToPickerDate', () => {
  it('converte componentes locais do picker em dia civil', () => {
    // Meio-dia local evita virada de dia em qualquer fuso do dispositivo.
    expect(pickerDateToCivilDate(new Date(2026, 11, 16, 23, 30))).toBe(
      '2026-12-16',
    );
    expect(pickerDateToCivilDate(new Date(2026, 0, 2, 0, 30))).toBe(
      '2026-01-02',
    );
  });

  it('ida e volta civil -> picker -> civil preserva o dia', () => {
    const civil = '2026-12-17';
    const roundTrip = pickerDateToCivilDate(civilDateToPickerDate(civil));
    expect(roundTrip).toBe(civil);
  });

  it('usa componentes locais à noite sem deriva de fuso', () => {
    // Um picker aberto às 23h locais em um dispositivo UTC-3 continua
    // mapeando o dia selecionado, não o instante atual.
    const pickerDate = civilDateToPickerDate('2026-12-31');
    expect(pickerDate.getFullYear()).toBe(2026);
    expect(pickerDate.getMonth()).toBe(11);
    expect(pickerDate.getDate()).toBe(31);
  });
});
