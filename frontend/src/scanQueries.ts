export const SCAN_PRESETS = ['frontend', 'fullstack', 'react', 'angular', 'vue'] as const;

export function parseScanQueries(raw: string): string[] {
  return raw
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
}

export function isScanPreset(token: string): boolean {
  return SCAN_PRESETS.some((preset) => preset === token);
}
