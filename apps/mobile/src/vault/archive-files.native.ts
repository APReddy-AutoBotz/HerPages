import { Directory, File, FileMode, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";
import { Platform } from "react-native";
import type { IncomingCopy, OutgoingCopy } from "./archive-files";

export type { IncomingCopy, OutgoingCopy } from "./archive-files";

const MIME = "application/octet-stream";
const SLICE = 1024 * 1024;
/** Android refuses the Download folder and the top of storage, so start somewhere it allows. */
const DOCUMENTS = "content://com.android.externalstorage.documents/document/primary%3ADocuments";

/** iOS has "Save to Files" inside its share sheet, so one button is enough there. */
export const deliveryWays: readonly ("save" | "share")[] = Platform.OS === "android" ? ["save", "share"] : ["share"];

export function startCopy(name: string): OutgoingCopy {
  const directory = new Directory(Paths.cache, "encrypted-copies");
  directory.create({ intermediates: true, idempotent: true });
  const file = new File(directory, name);
  file.create({ overwrite: true });
  const handle = file.open();
  const encoder = new TextEncoder();
  let open = true;
  const close = () => {
    if (open) handle.close();
    open = false;
  };
  return {
    async write(line) {
      handle.writeBytes(encoder.encode(line));
    },
    async deliver(how) {
      close();
      if (how === "share") {
        await shareAsync(file.uri, { mimeType: MIME, dialogTitle: name });
        return true;
      }
      const folder = await Directory.pickDirectoryAsync(DOCUMENTS).catch(() => null);
      if (!folder) return false;
      const target = folder.createFile(name, MIME);
      copyBytes(file, target);
      if (target.size !== file.size) throw new Error("The saved copy is incomplete");
      return true;
    },
    discard() {
      close();
      if (file.exists) file.delete();
    },
  };
}

function copyBytes(from: File, to: File): void {
  const [source, target] = [from.open(FileMode.ReadOnly), to.open(FileMode.WriteOnly)];
  try {
    for (let chunk = source.readBytes(SLICE); chunk.length > 0; chunk = source.readBytes(SLICE)) target.writeBytes(chunk);
  } finally {
    source.close();
    target.close();
  }
}

export async function pickCopy(): Promise<IncomingCopy | null> {
  const { canceled, result } = await File.pickFileAsync();
  if (canceled || !result) return null;
  return { name: result.name, chunks: () => slices(result) };
}

async function* slices(file: File): AsyncGenerator<Uint8Array> {
  const handle = file.open(FileMode.ReadOnly);
  try {
    for (let chunk = handle.readBytes(SLICE); chunk.length > 0; chunk = handle.readBytes(SLICE)) yield chunk;
  } finally {
    handle.close();
  }
}
