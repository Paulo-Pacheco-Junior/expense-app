import { colors, radius, space, statusColors } from './tokens';

/**
 * O pacote mobile não inclui `@types/node`, mas o Jest executa os testes em
 * CommonJS/Node, onde `require` e `__dirname` existem. Declaramos aqui só o
 * mínimo usado para ler os arquivos de tela do próprio app.
 */
declare const require: {
  (id: 'node:fs'): {
    readFileSync(path: string, encoding: string): string;
  };
  (id: 'node:path'): {
    join(...paths: string[]): string;
  };
};
declare const __dirname: string;

const { readFileSync } = require('node:fs');
const { join } = require('node:path');

/** Paleta anterior ao rebrand "Controle leve"; nenhuma tela pode citá-la. */
const FORBIDDEN_HEX = [
  '#208AEF',
  '#F4F7FB',
  '#102033',
  '#4C5D73',
  '#D5DEE8',
  '#E6F4FE',
  '#B42318',
];

const LEGACY_FREE_SCREENS: Array<[string, string]> = [
  ['LoginScreen.tsx', '../../features/auth/views/LoginScreen.tsx'],
  ['(app)/index.tsx', '../../app/(app)/index.tsx'],
  ['brand-lockup.tsx', '../../components/brand-lockup.tsx'],
];

describe('tokens visuais (Controle leve)', () => {
  it('expõe os valores de colors', () => {
    expect(colors).toEqual({
      ink: '#0E2233',
      approval: '#0A7A69',
      approvalDark: '#086457',
      mint: '#DDF1EC',
      mintSoft: '#EEF7F5',
      mist: '#F5F8F7',
      paper: '#FFFFFF',
      line: '#DBE5E2',
      graphite: '#566871',
    });
  });

  it('expõe os valores de statusColors', () => {
    expect(statusColors.pending).toEqual({
      bg: '#FDF1DF',
      fg: '#8A5209',
      indicator: '#E8962E',
    });
    expect(statusColors.rejected).toEqual({
      bg: '#FBEBE8',
      fg: '#962F24',
      indicator: '#C44A3D',
    });
    expect(statusColors.info).toEqual({
      bg: '#E8F2FB',
      fg: '#1E5E9C',
      indicator: '#2F86D6',
    });
    expect(statusColors.approved).toEqual({
      bg: colors.mint,
      fg: colors.approvalDark,
      indicator: colors.approval,
    });
    expect(statusColors.paid).toEqual({
      bg: colors.mintSoft,
      fg: colors.ink,
      indicator: colors.graphite,
    });
  });

  it('expõe radius.card 14 e radius.control 12', () => {
    expect(radius.card).toBe(14);
    expect(radius.control).toBe(12);
    expect(radius).toEqual({ card: 14, control: 12, pill: 999 });
  });

  it('mantém todo space múltiplo de 4', () => {
    expect(space).toEqual({
      xs: 4,
      sm: 8,
      md: 12,
      lg: 16,
      xl: 20,
      xxl: 24,
      xxxl: 32,
    });
    for (const value of Object.values(space)) {
      expect(value % 4).toBe(0);
    }
  });

  it.each(LEGACY_FREE_SCREENS)(
    '%s não contém os hex antigos',
    (_label, relativePath) => {
      const source = readFileSync(join(__dirname, relativePath), 'utf8');
      for (const hex of FORBIDDEN_HEX) {
        expect(source).not.toContain(hex);
      }
    },
  );
});
