import type { env as EnvValue } from './env';

const originalApiUrl = process.env.EXPO_PUBLIC_API_URL;
const originalDemo = process.env.EXPO_PUBLIC_DEMO;

function loadEnv(apiUrl?: string, demo?: string) {
  if (apiUrl === undefined) {
    delete process.env.EXPO_PUBLIC_API_URL;
  } else {
    process.env.EXPO_PUBLIC_API_URL = apiUrl;
  }
  if (demo === undefined) {
    delete process.env.EXPO_PUBLIC_DEMO;
  } else {
    process.env.EXPO_PUBLIC_DEMO = demo;
  }

  let loadedEnv: typeof EnvValue;
  jest.isolateModules(() => {
    loadedEnv = jest.requireActual<{ env: typeof EnvValue }>('./env').env;
  });
  return loadedEnv!;
}

describe('env', () => {
  afterEach(() => {
    if (originalApiUrl === undefined) {
      delete process.env.EXPO_PUBLIC_API_URL;
    } else {
      process.env.EXPO_PUBLIC_API_URL = originalApiUrl;
    }
    if (originalDemo === undefined) {
      delete process.env.EXPO_PUBLIC_DEMO;
    } else {
      process.env.EXPO_PUBLIC_DEMO = originalDemo;
    }
  });

  it('usa a URL definida e remove espaços externos', () => {
    expect(loadEnv('  http://10.0.2.2:3333  ').apiUrl).toBe(
      'http://10.0.2.2:3333/api/v1',
    );
  });

  it('remove as barras finais da URL definida', () => {
    expect(loadEnv('http://192.168.0.10:3333///').apiUrl).toBe(
      'http://192.168.0.10:3333/api/v1',
    );
  });

  it('usa a URL padrão quando o valor está vazio', () => {
    expect(loadEnv('   ').apiUrl).toBe('http://localhost:3333/api/v1');
  });

  it('usa a URL padrão quando a variável está ausente', () => {
    expect(loadEnv().apiUrl).toBe('http://localhost:3333/api/v1');
  });

  it("habilita o modo demo somente quando EXPO_PUBLIC_DEMO é 'true'", () => {
    expect(loadEnv(undefined, 'true').demoEnabled).toBe(true);
  });

  it('desabilita o modo demo quando a variável está ausente', () => {
    expect(loadEnv().demoEnabled).toBe(false);
  });

  it("desabilita o modo demo quando EXPO_PUBLIC_DEMO é 'false'", () => {
    expect(loadEnv(undefined, 'false').demoEnabled).toBe(false);
  });

  it('desabilita o modo demo para qualquer outro valor', () => {
    expect(loadEnv(undefined, 'TRUE').demoEnabled).toBe(false);
    expect(loadEnv(undefined, '1').demoEnabled).toBe(false);
  });
});
