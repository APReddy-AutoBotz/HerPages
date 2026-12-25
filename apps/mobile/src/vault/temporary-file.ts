/** Browsers hold picked photos in memory, so only object URLs need releasing. */
export function discardTemporary(uri: string): void {
  if (uri.startsWith("blob:")) URL.revokeObjectURL(uri);
}
