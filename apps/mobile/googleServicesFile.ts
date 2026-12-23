/**
 * Resolve o `google-services.json` do FCM para o `app.config.ts`.
 *
 * Fora de build Android EAS de preview/production, o arquivo pode vir do
 * secret `GOOGLE_SERVICES_JSON`, de `./google-services.json` local
 * (gitignored) ou de `./google-services.json.example`, para o repositório
 * permanecer buildável.
 *
 * Em preview/production Android no EAS, só o arquivo apontado por
 * `GOOGLE_SERVICES_JSON` é aceito, e somente se ele existir. Sem esse
 * secret válido, o build falha — o arquivo local e o exemplo não entram.
 */

import fs from 'node:fs';
import path from 'node:path';

export const GOOGLE_SERVICES_JSON_SECRET = 'GOOGLE_SERVICES_JSON';
export const LOCAL_GOOGLE_SERVICES_FILE = './google-services.json';
export const EXAMPLE_GOOGLE_SERVICES_FILE = './google-services.json.example';

const RELEASE_PROFILES = new Set(['preview', 'production']);

export type GoogleServicesEnv = {
  GOOGLE_SERVICES_JSON?: string;
  EAS_BUILD?: string;
  EAS_BUILD_PROFILE?: string;
  EAS_BUILD_PLATFORM?: string;
};

export type ResolveGoogleServicesFileOptions = {
  env?: GoogleServicesEnv;
  projectRoot?: string;
  fileExists?: (absolutePath: string) => boolean;
};

function candidateRoots(projectRoot?: string): string[] {
  if (projectRoot) {
    return [projectRoot];
  }

  const roots = new Set<string>();
  if (typeof __dirname === 'string' && __dirname.length > 0) {
    roots.add(__dirname);
  }
  roots.add(process.cwd());
  roots.add(path.resolve(process.cwd(), 'apps/mobile'));
  return [...roots];
}

function findExistingFile(
  filePath: string,
  roots: string[],
  fileExists: (absolutePath: string) => boolean,
): boolean {
  if (path.isAbsolute(filePath)) {
    return fileExists(filePath);
  }

  return roots.some((root) => fileExists(path.resolve(root, filePath)));
}

export function isAndroidReleaseBuild(env: GoogleServicesEnv): boolean {
  const isEasBuild = env.EAS_BUILD === 'true' || env.EAS_BUILD === '1';
  const profile = env.EAS_BUILD_PROFILE?.trim();
  return Boolean(
    isEasBuild &&
    env.EAS_BUILD_PLATFORM === 'android' &&
    profile &&
    RELEASE_PROFILES.has(profile),
  );
}

function missingReleaseFileError(secretPath: string | undefined): Error {
  const secretHint = secretPath
    ? ` O secret ${GOOGLE_SERVICES_JSON_SECRET} aponta para "${secretPath}", mas o arquivo não existe.`
    : ` Defina o secret de arquivo ${GOOGLE_SERVICES_JSON_SECRET} no environment correspondente do EAS.`;
  return new Error(
    `Arquivo FCM indisponível para o build Android de preview/production.${secretHint} Builds de release não usam ${LOCAL_GOOGLE_SERVICES_FILE} nem ${EXAMPLE_GOOGLE_SERVICES_FILE}.`,
  );
}

export function resolveGoogleServicesFile(
  options: ResolveGoogleServicesFileOptions = {},
): string | undefined {
  const env: GoogleServicesEnv = options.env ?? {
    GOOGLE_SERVICES_JSON: process.env.GOOGLE_SERVICES_JSON,
    EAS_BUILD: process.env.EAS_BUILD,
    EAS_BUILD_PROFILE: process.env.EAS_BUILD_PROFILE,
    EAS_BUILD_PLATFORM: process.env.EAS_BUILD_PLATFORM,
  };
  const roots = candidateRoots(options.projectRoot);
  const fileExists =
    options.fileExists ?? ((absolutePath) => fs.existsSync(absolutePath));

  const secretPath = env.GOOGLE_SERVICES_JSON?.trim();

  if (isAndroidReleaseBuild(env)) {
    if (secretPath && findExistingFile(secretPath, roots, fileExists)) {
      return secretPath;
    }
    throw missingReleaseFileError(secretPath);
  }

  if (secretPath && findExistingFile(secretPath, roots, fileExists)) {
    return secretPath;
  }

  if (findExistingFile(LOCAL_GOOGLE_SERVICES_FILE, roots, fileExists)) {
    return LOCAL_GOOGLE_SERVICES_FILE;
  }

  if (findExistingFile(EXAMPLE_GOOGLE_SERVICES_FILE, roots, fileExists)) {
    return EXAMPLE_GOOGLE_SERVICES_FILE;
  }

  return undefined;
}
