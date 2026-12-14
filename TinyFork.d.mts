export interface ForkOptions {
  outDir?: string;
  write?: boolean;
}
export function fork(
  targets: string[],
  options?: ForkOptions,
): Promise<{
  outDir: string;
  files: { path: string; code: string }[];
  written: boolean;
}>;
export default fork;
export function parseTarget(target: string): {
  targetVersion: number | null;
  basePath: string;
  functionsToExtract: string[];
};
export function resolveSourceFile(
  version: number | null,
  basePath: string,
): Promise<{
  filePath: string;
  ext: string;
  versionDir: string;
  interceptedFunction?: string;
}>;
