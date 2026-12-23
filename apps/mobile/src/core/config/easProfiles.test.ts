import fs from 'node:fs';
import path from 'node:path';
import appConfig from '../../../app.config';
import easConfig from '../../../eas.json';
import mobilePackage from '../../../package.json';
import {
  EXAMPLE_GOOGLE_SERVICES_FILE,
  GOOGLE_SERVICES_JSON_SECRET,
  LOCAL_GOOGLE_SERVICES_FILE,
  resolveGoogleServicesFile,
} from '../../../googleServicesFile';

/**
 * Host público oficial da API: serviço `expenseapp-api` do blueprint
 * `render.yaml` (`API_PUBLIC_URL`). O `eas.json` aponta para o mesmo
 * host — uma única origem pública entre app e infraestrutura (decisão
 * registrada no README do mobile). Se o host mudar no render.yaml,
 * atualize esta constante junto.
 */
const CANONICAL_API_URL = 'https://expenseapp-api.onrender.com';
const EAS_PROJECT_ID = '55c2b0ee-66fc-4f97-8126-66cd87fd3080';
const PROJECT_ROOT = '/tmp/expenseapp-mobile';

type EasEnv = Partial<
  Record<'EXPO_PUBLIC_API_URL' | 'EXPO_PUBLIC_DEMO', string>
>;

type EasProfile = {
  environment?: string;
  env?: EasEnv;
};

type EasConfigShape = {
  build?: Record<string, EasProfile>;
};

type PluginEntry = string | [string, Record<string, unknown>?];

const eas = easConfig as unknown as EasConfigShape;
const plugins = (appConfig.plugins ?? []) as PluginEntry[];

function getPluginConfig(name: string): Record<string, unknown> | null {
  const entry = plugins.find((plugin) =>
    typeof plugin === 'string' ? plugin === name : plugin[0] === name,
  );
  if (!entry || typeof entry === 'string') {
    return null;
  }
  return entry[1] ?? null;
}

function readExampleGoogleServices(): string {
  return fs.readFileSync(
    path.resolve(__dirname, '../../../google-services.json.example'),
    'utf8',
  );
}

function existingFiles(...relativePaths: string[]) {
  const existing = new Set(
    relativePaths.map(
      (relativePath) => `${PROJECT_ROOT}/${relativePath.replace(/^\.\//, '')}`,
    ),
  );
  return (absolutePath: string) => existing.has(absolutePath);
}

/**
 * Guarda de release: o CI roda estes testes (`pnpm --filter
 * @expenseapp/mobile test`) e falha o build se o perfil production
 * do eas.json reabilitar o login demo ou divergir do host oficial da
 * API. O botão demo usa credenciais fixas do seed e não pode existir
 * em produção.
 */
describe('Perfis EAS (eas.json / app.config.ts)', () => {
  const development = eas.build?.development;
  const production = eas.build?.production;
  const preview = eas.build?.preview;

  it('produção não habilita o modo demo', () => {
    expect(production?.env?.EXPO_PUBLIC_DEMO).not.toBe('true');
  });

  it('preview mantém o demo apenas para builds internos', () => {
    expect(preview?.env?.EXPO_PUBLIC_DEMO).toBe('true');
  });

  it('todos os perfis apontam para o host oficial da API', () => {
    expect(preview?.env?.EXPO_PUBLIC_API_URL).toBe(CANONICAL_API_URL);
    expect(production?.env?.EXPO_PUBLIC_API_URL).toBe(CANONICAL_API_URL);
  });

  it('cada perfil declara explicitamente o environment do EAS', () => {
    expect(development?.environment).toBe('development');
    expect(preview?.environment).toBe('preview');
    expect(production?.environment).toBe('production');
  });

  it('development não tem placeholder de URL e tem expo-dev-client instalado', () => {
    expect(JSON.stringify(development ?? {})).not.toContain('IP_DA_SUA_LAN');
    expect(mobilePackage.dependencies).toHaveProperty('expo-dev-client');
  });

  it('app.config.ts declara updates.url e projectId consistentes', () => {
    expect(appConfig.updates?.url).toBe(`https://u.expo.dev/${EAS_PROJECT_ID}`);
    expect(appConfig.extra?.eas?.projectId).toBe(EAS_PROJECT_ID);
  });

  it('Android usa o secret GOOGLE_SERVICES_JSON, o arquivo local ou o exemplo', () => {
    expect(GOOGLE_SERVICES_JSON_SECRET).toBe('GOOGLE_SERVICES_JSON');
    expect([
      process.env.GOOGLE_SERVICES_JSON,
      LOCAL_GOOGLE_SERVICES_FILE,
      EXAMPLE_GOOGLE_SERVICES_FILE,
    ]).toContain(appConfig.android?.googleServicesFile);
  });

  it('preview e production recebem o FCM pelo secret de arquivo do EAS', () => {
    const secretFile = '/eas/secrets/google-services.json';
    const releaseEnv = {
      GOOGLE_SERVICES_JSON: secretFile,
      EAS_BUILD: 'true',
      EAS_BUILD_PLATFORM: 'android',
    };

    expect(
      resolveGoogleServicesFile({
        projectRoot: PROJECT_ROOT,
        fileExists: (absolutePath) => absolutePath === secretFile,
        env: { ...releaseEnv, EAS_BUILD_PROFILE: 'preview' },
      }),
    ).toBe(secretFile);

    expect(
      resolveGoogleServicesFile({
        projectRoot: PROJECT_ROOT,
        fileExists: (absolutePath) => absolutePath === secretFile,
        env: { ...releaseEnv, EAS_BUILD_PROFILE: 'production' },
      }),
    ).toBe(secretFile);
  });

  it('production Android no EAS falha se só o example estiver disponível', () => {
    expect(() =>
      resolveGoogleServicesFile({
        projectRoot: PROJECT_ROOT,
        fileExists: existingFiles(
          'google-services.json',
          'google-services.json.example',
        ),
        env: {
          EAS_BUILD: 'true',
          EAS_BUILD_PROFILE: 'production',
          EAS_BUILD_PLATFORM: 'android',
        },
      }),
    ).toThrow(/GOOGLE_SERVICES_JSON/);
  });

  it('release Android falha se o arquivo FCM não estiver disponível', () => {
    expect(() =>
      resolveGoogleServicesFile({
        projectRoot: PROJECT_ROOT,
        fileExists: () => false,
        env: {
          EAS_BUILD: 'true',
          EAS_BUILD_PROFILE: 'production',
          EAS_BUILD_PLATFORM: 'android',
        },
      }),
    ).toThrow(/GOOGLE_SERVICES_JSON/);
  });

  it('CI/local sem EAS_BUILD ainda resolve o example', () => {
    expect(
      resolveGoogleServicesFile({
        projectRoot: PROJECT_ROOT,
        fileExists: existingFiles('google-services.json.example'),
        env: {},
      }),
    ).toBe(EXAMPLE_GOOGLE_SERVICES_FILE);
  });

  it('o exemplo de google-services.json não traz credencial FCM real', () => {
    const exampleGoogleServices = JSON.parse(readExampleGoogleServices()) as {
      project_info: { project_id: string };
      client: Array<{
        api_key: Array<{ current_key: string }>;
        client_info: { android_client_info: { package_name: string } };
      }>;
    };

    expect(exampleGoogleServices.project_info.project_id).toBe(
      'expenseapp-example',
    );
    expect(exampleGoogleServices.client[0]?.api_key[0]?.current_key).toBe(
      'example-not-a-real-fcm-key',
    );
    expect(
      exampleGoogleServices.client[0]?.client_info.android_client_info
        .package_name,
    ).toBe('com.expenseapp.mobile');
  });

  it('expo-notifications usa o mesmo canal default criado no app', () => {
    expect(getPluginConfig('expo-notifications')?.defaultChannel).toBe(
      'default',
    );
  });
});
