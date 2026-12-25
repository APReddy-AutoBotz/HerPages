import { base64ToBytes } from "@herpages/vault-native/crypto";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { discardTemporary } from "@/vault/temporary-file";

const LONGEST_SIDE = 1600;

export interface PickedPhoto {
  bytes: Uint8Array;
  mimeType: "image/jpeg";
}

/**
 * Redraws the photo as a new JPEG, which drops the place, time and camera
 * details phones hide inside pictures. The pickers' own temporary copies are
 * deleted straight away, and again at the next start in case of a crash.
 */
export async function pickPhoto(): Promise<PickedPhoto | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], exif: false });
  const asset = picked.canceled ? undefined : picked.assets[0];
  if (!asset) return null;
  let redrawnUri: string | null = null;
  try {
    const context = ImageManipulator.manipulate(asset.uri);
    if (Math.max(asset.width, asset.height) > LONGEST_SIDE) {
      context.resize(asset.width >= asset.height ? { width: LONGEST_SIDE } : { height: LONGEST_SIDE });
    }
    const image = await context.renderAsync();
    const result = await image.saveAsync({ base64: true, compress: 0.8, format: SaveFormat.JPEG });
    redrawnUri = result.uri;
    if (!result.base64) throw new Error("The photo could not be read");
    return { bytes: base64ToBytes(result.base64), mimeType: "image/jpeg" };
  } finally {
    discardTemporary(asset.uri);
    if (redrawnUri) discardTemporary(redrawnUri);
  }
}
