import { File, Paths } from "expo-file-system";

/** Deletes a readable temporary file, but only inside this app's own cache. */
export function discardTemporary(uri: string): void {
  if (!uri.startsWith(Paths.cache.uri)) return;
  const file = new File(uri);
  if (file.exists) file.delete();
}
