export const colors = {
  ink: '#0E2233',
  approval: '#0A7A69',
  approvalDark: '#086457',
  mint: '#DDF1EC',
  mintSoft: '#EEF7F5',
  mist: '#F5F8F7',
  paper: '#FFFFFF',
  line: '#DBE5E2',
  graphite: '#566871',
} as const;

export const statusColors = {
  pending: { bg: '#FDF1DF', fg: '#8A5209', indicator: '#E8962E' },
  rejected: { bg: '#FBEBE8', fg: '#962F24', indicator: '#C44A3D' },
  info: { bg: '#E8F2FB', fg: '#1E5E9C', indicator: '#2F86D6' },
  approved: {
    bg: colors.mint,
    fg: colors.approvalDark,
    indicator: colors.approval,
  },
  paid: {
    bg: colors.mintSoft,
    fg: colors.ink,
    indicator: colors.graphite,
  },
} as const;

export const radius = {
  card: 14,
  control: 12,
  pill: 999,
} as const;

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;
