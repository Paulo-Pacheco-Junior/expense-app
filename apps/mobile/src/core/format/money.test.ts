import { formatBrlFromCents, parseBrlToCents } from './money';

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

describe('parseBrlToCents', () => {
  it.each([
    ['85,50', 8550],
    ['1.500,00', 150000],
    ['R$ 85,50', 8550],
    ['85', 8500],
    ['85,5', 8550],
    ['1500.50', 150050],
    ['1.500', 150000],
    ['1.50', 150],
    ['1.500.000,99', 150000099],
    ['  85,50  ', 8550],
    ['R$1.234,56', 123456],
  ] as Array<[string, number]>)(
    'converte "%s" em %d centavos',
    (raw, cents) => {
      expect(parseBrlToCents(raw)).toEqual({ ok: true, cents });
    },
  );

  it('retorna cents null para texto vazio ou apenas R$', () => {
    expect(parseBrlToCents('')).toEqual({ ok: true, cents: null });
    expect(parseBrlToCents('   ')).toEqual({ ok: true, cents: null });
    expect(parseBrlToCents('R$')).toEqual({ ok: true, cents: null });
  });

  it.each(['abc', '85,555', '1,234', '-85,50', '12a,50', ',50', '1.'])(
    'rejeita "%s" com mensagem de formato',
    (raw) => {
      expect(parseBrlToCents(raw)).toEqual({
        ok: false,
        message: 'Informe o valor em reais, com até duas casas decimais.',
      });
    },
  );

  it('aceita zero como centavos inteiros (a regra "maior que zero" é do formulário)', () => {
    expect(parseBrlToCents('0')).toEqual({ ok: true, cents: 0 });
    expect(parseBrlToCents('0,00')).toEqual({ ok: true, cents: 0 });
  });

  it('rejeita valores acima do INT32_MAX com mensagem de limite', () => {
    expect(parseBrlToCents('21474836,48')).toEqual({
      ok: false,
      message: 'Valor acima do limite permitido.',
    });
    // INT32_MAX em reais é o limite: 21.474.836,47 é aceito.
    expect(parseBrlToCents('21474836,47')).toEqual({
      ok: true,
      cents: 2_147_483_647,
    });
  });

  it('nunca usa float: 0,1 + 0,2 não participa do cálculo', () => {
    // O parser trabalha com inteiros; 1,10 deve vir exatamente 110.
    expect(parseBrlToCents('1,10')).toEqual({ ok: true, cents: 110 });
    expect(parseBrlToCents('0,29')).toEqual({ ok: true, cents: 29 });
  });
});
