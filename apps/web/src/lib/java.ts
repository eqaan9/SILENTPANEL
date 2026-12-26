export const JAVA_VERSIONS = ['8', '11', '17', '21', '25'] as const;

export function minJavaForMinecraftVersion(version: string): number {
  const parts = String(version ?? '')
    .trim()
    .split('.');
  const major = Number(parts[0]) || 1;
  const minor = Number(parts[1]) || 0;
  const patch = Number(parts[2]) || 0;
  if (major > 1) return 25;
  if (minor >= 22) return 25;
  if (minor >= 21) return 21;
  if (minor === 20 && patch >= 5) return 21;
  if (minor >= 17) return 17;
  return 8;
}

export function compatibleJavaVersions(software: string, version: string): string[] {
  const normalizedSoftware = String(software ?? '').toLowerCase();
  const base = minJavaForMinecraftVersion(version);
  const required =
    normalizedSoftware.includes('velocity') || normalizedSoftware.includes('waterfall')
      ? Math.max(base, 17)
      : base;
  return JAVA_VERSIONS.filter((item) => Number(item) >= required);
}

export function recommendedJavaVersion(software: string, version: string): string {
  const compatible = compatibleJavaVersions(software, version);
  return compatible.length > 0 ? compatible[0] : '21';
}
