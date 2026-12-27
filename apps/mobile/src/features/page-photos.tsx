import { bytesToBase64 } from "@herpages/vault-native/crypto";
import { ValidationError, type Media } from "@herpages/vault-core";
import { useEffect, useState } from "react";
import { Image, View } from "react-native";
import { copy } from "@/copy";
import { useTheme } from "@/theme/theme";
import { Button, Dialog, Field, Notice, Txt } from "@/ui/kit";
import { useStore, useVault, useVaultData } from "@/vault/vault-provider";
import { sizeOfJpeg } from "./photo-size";
import { pickPhoto, type PickedPhoto } from "./pick-photo";

/** The shape of the frame when the photo itself does not say how large it is. */
const UNKNOWN_SHAPE = 4 / 3;

/** Decrypted only in memory, only while on screen. */
function Photo({ media }: { media: Media }) {
  const { photos } = useStore();
  const { line, colors } = useTheme();
  const [state, setState] = useState<{ uri: string; ratio: number } | "failed" | null>(null);
  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const bytes = await photos?.read(media);
        if (!bytes) return;
        // Asking the phone for the size is not possible: Android refuses that for a picture that is only in memory (ADR-032).
        const size = sizeOfJpeg(bytes);
        const uri = `data:${media.mimeType};base64,${bytesToBase64(bytes)}`;
        if (current) setState({ uri, ratio: size ? size.width / size.height : UNKNOWN_SHAPE });
      } catch {
        if (current) setState("failed");
      }
    })();
    return () => {
      current = false;
    };
  }, [photos, media]);
  if (state === "failed") return <Notice tone="danger">{copy.photos.unreadable}</Notice>;
  if (!state) return <View style={{ height: 180, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: line }} />;
  // The whole photo always, never a cut of it; and what cannot be drawn says so.
  return (
    <Image
      source={{ uri: state.uri }} alt={media.altText || copy.photos.unnamed} accessibilityLabel={media.altText || copy.photos.unnamed}
      resizeMode="contain" onError={() => setState("failed")} style={{ width: "100%", aspectRatio: state.ratio, borderRadius: 18 }}
    />
  );
}

export function PagePhotos({ pageId }: { pageId: string }) {
  const t = copy.photos;
  const { run } = useStore();
  const { withPicker } = useVault();
  const media = useVaultData((store) => store.listMedia(pageId), `photos:${pageId}`);
  const [picked, setPicked] = useState<PickedPhoto | null>(null);
  const [altText, setAltText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Media | null>(null);
  if (!media) return null;

  const choose = async () => {
    setError(null);
    setAltText("");
    try {
      setPicked(await withPicker(pickPhoto));
    } catch {
      setError(t.failed);
    }
  };
  const add = async () => {
    if (!picked) return;
    setBusy(true);
    try {
      await run((_, { photos }) => photos.add(pageId, picked.bytes, picked.mimeType, altText));
    } catch (e) {
      setError(e instanceof ValidationError && e.code === "too_many" ? t.tooMany : t.failed);
    }
    setBusy(false);
    setPicked(null);
  };

  return (
    <View style={{ gap: 12, marginTop: 8 }}>
      {media.map((item) => (
        <View key={item.id} style={{ gap: 6 }}>
          <Photo media={item} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Txt variant="small" tone="mutedText" style={{ flex: 1 }}>{item.altText}</Txt>
            <Button kind="quiet" label={copy.common.remove} accessibilityLabel={`${copy.common.remove}: ${item.altText || t.unnamed}`} onPress={() => setRemoving(item)} />
          </View>
        </View>
      ))}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button kind="secondary" icon="plus" label={t.add} onPress={() => void choose()} style={{ alignSelf: "flex-start" }} />
      <Dialog open={picked !== null} title={t.describe} body={t.describeHint} confirm={busy ? t.adding : t.save} busy={busy} onConfirm={() => void add()} onClose={() => setPicked(null)}>
        <Field label={t.describe} hideLabel value={altText} onChangeText={setAltText} maxLength={500} multiline minHeight={80} />
        <Txt variant="small" tone="mutedText">{t.note}</Txt>
      </Dialog>
      <Dialog
        open={removing !== null} danger title={t.removeTitle} body={t.removeBody} confirm={t.remove} onClose={() => setRemoving(null)}
        onConfirm={() => {
          const item = removing;
          setRemoving(null);
          if (item) run((_, { photos }) => photos.remove(item)).catch(() => setError(copy.common.somethingFailed));
        }}
      />
    </View>
  );
}
