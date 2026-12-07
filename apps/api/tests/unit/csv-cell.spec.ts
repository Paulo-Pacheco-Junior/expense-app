import { describe, expect, it } from 'vitest';
import { csvCell } from '../../src/modules/expenses/csv.js';

describe('csvCell', () => {
  it('mantém texto comum e vazio', () => {
    expect(csvCell('Almoço')).toBe('Almoço');
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell(8550)).toBe('8550');
  });

  it('escapa vírgula, ponto e vírgula, aspas e quebra de linha', () => {
    expect(csvCell('São Paulo, GO')).toBe('"São Paulo, GO"');
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('disse "ok"')).toBe('"disse ""ok"""');
  });

  it('neutraliza fórmula no início da célula', () => {
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('+cmd')).toBe("'+cmd");
    expect(csvCell('-sem nota')).toBe("'-sem nota");
    expect(csvCell('@soma')).toBe("'@soma");
    expect(csvCell('\t=1+1')).toBe("'\t=1+1");
    expect(csvCell('\r=1+1')).toBe('"\'\r=1+1"');
    expect(csvCell(' =HYPERLINK("http://x")')).toBe(
      '"\' =HYPERLINK(""http://x"")"',
    );
  });
});
