declare module 'node:fs' {
  const fs: {
    existsSync(path: string): boolean;
    readFileSync(path: string, encoding: string): string;
  };
  export default fs;
  export function existsSync(path: string): boolean;
  export function readFileSync(path: string, encoding: string): string;
}

declare module 'node:path' {
  const path: {
    isAbsolute(path: string): boolean;
    resolve(...paths: string[]): string;
  };
  export default path;
  export function isAbsolute(path: string): boolean;
  export function resolve(...paths: string[]): string;
}

declare const __dirname: string;
