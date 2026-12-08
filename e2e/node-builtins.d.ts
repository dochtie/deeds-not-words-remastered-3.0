// Minimal ambient declarations for Node built-ins used exclusively by e2e/
// Included because node_modules/@types/node is absent; omit/delete if @types/node is installed.

interface MinimalBuffer extends Uint8Array {
  readUInt32BE(offset?: number): number;
  toString(encoding?: string, start?: number, end?: number): string;
}

interface MinimalBufferConstructor {
  concat(list: readonly Uint8Array[], totalLength?: number): MinimalBuffer;
  from(data: Uint8Array | readonly number[]): MinimalBuffer;
  from(data: string, encoding?: string): MinimalBuffer;
  isBuffer(obj: unknown): obj is MinimalBuffer;
}

declare var Buffer: MinimalBufferConstructor;

interface MinimalProcess {
  readonly env: Record<string, string | undefined>;
  cwd(): string;
}

declare var process: MinimalProcess;

declare module 'node:fs' {
  export function existsSync(path: string): boolean;
  export function mkdirSync(path: string, options?: { recursive?: boolean }): string | undefined;
  export function statSync(path: string): { size: number };
  export function readFileSync(path: string): MinimalBuffer;
  export function writeFileSync(path: string, data: Uint8Array | string): void;
  const fsDefault: {
    existsSync: typeof existsSync;
    mkdirSync: typeof mkdirSync;
    statSync: typeof statSync;
    readFileSync: typeof readFileSync;
    writeFileSync: typeof writeFileSync;
  };
  export default fsDefault;
}

declare module 'node:path' {
  export function join(...paths: string[]): string;
  export function resolve(...paths: string[]): string;
  const pathDefault: {
    join: typeof join;
    resolve: typeof resolve;
  };
  export default pathDefault;
}

declare module 'node:zlib' {
  export function inflateSync(buf: Uint8Array): MinimalBuffer;
  const zlibDefault: {
    inflateSync: typeof inflateSync;
  };
  export default zlibDefault;
}
