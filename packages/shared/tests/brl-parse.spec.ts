import { describe, expect, it } from 'vitest';
import {
  parseReaisToCents,
  REAIS_LIMIT_CENTS,
  type ParseReaisToCentsMessages,
} from '../src/money/brl-parse.js';

const MESSAGES: ParseReaisToCentsMessages = {
  invalidMessage: 'Informe o valor em reais, com até duas casas decimais.',
  limitMessage: 'Valor acima do limite permitido.',
};

const parse = (raw: string) => parseReaisToCents(raw, MESSAGES);

describe('parseReaisToCents', () => {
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
      expect(parse(raw)).toEqual({ ok: true, cents });
    },
  );

  it('retorna cents null para texto vazio ou apenas R$', () => {
    expect(parse('')).toEqual({ ok: true, cents: null });
    expect(parse('   ')).toEqual({ ok: true, cents: null });
    expect(parse('R$')).toEqual({ ok: true, cents: null });
  });

  it.each(['abc', '85,555', '1,234', '-85,50', '12a,50', ',50', '1.'])(
    'rejeita "%s" com a mensagem de formato recebida',
    (raw) => {
      expect(parse(raw)).toEqual({
        ok: false,
        message: MESSAGES.invalidMessage,
      });
    },
  );

  it('aceita zero como centavos inteiros', () => {
    expect(parse('0')).toEqual({ ok: true, cents: 0 });
    expect(parse('0,00')).toEqual({ ok: true, cents: 0 });
  });

  it('usa o limite INT32_MAX com a mensagem de limite recebida', () => {
    expect(parse('21474836,48')).toEqual({
      ok: false,
      message: MESSAGES.limitMessage,
    });
    expect(parse('21474836,47')).toEqual({
      ok: true,
      cents: REAIS_LIMIT_CENTS,
    });
  });

  it('preserva mensagens customizadas do chamador', () => {
    const custom = {
      invalidMessage: 'Orçamento inválido.',
      limitMessage: 'Orçamento acima do limite.',
    };
    expect(parseReaisToCents('abc', custom)).toEqual({
      ok: false,
      message: 'Orçamento inválido.',
    });
    expect(parseReaisToCents('21474836,48', custom)).toEqual({
      ok: false,
      message: 'Orçamento acima do limite.',
    });
  });

  it('nunca usa float: 0,1 + 0,2 não participa do cálculo', () => {
    expect(parse('1,10')).toEqual({ ok: true, cents: 110 });
    expect(parse('0,29')).toEqual({ ok: true, cents: 29 });
  });
});
