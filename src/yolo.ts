export function agyPermissionFlag(yolo = false): string {
  return yolo ? '--dangerously-skip-permissions' : '--sandbox';
}

export function isPermissionBypassMode(value: string): boolean {
  const normalized = value.toLowerCase().replace(/[^a-z]/g, '');
  return /yolo|bypass|skippermissions|dangerously|dontask|turbo/.test(normalized);
}
