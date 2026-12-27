import { CameraView, useCameraPermissions } from "expo-camera";
import { useEffect, useRef } from "react";
import { useVault } from "@/vault/vault-provider";
import type { ScannerProps } from "./scanner";

/** Reads codes on the phone itself. No picture is taken or kept. */
export function Scanner({ label, onCode, onProblem }: ScannerProps) {
  const [permission, ask] = useCameraPermissions();
  const { withPicker } = useVault();
  const asked = useRef(false);
  useEffect(() => {
    if (!permission || permission.granted || asked.current) return;
    if (!permission.canAskAgain) return onProblem("denied");
    asked.current = true;
    // Only her answer counts. Until she gives it, the permission reads as not granted. The phone asks her in a
    // sheet of its own, and the app stands behind it.
    void withPicker(ask).then((answer) => { if (!answer.granted) onProblem("denied"); }, () => onProblem("none"));
  }, [permission, ask, onProblem, withPicker]);
  if (!permission?.granted) return null;
  return (
    <CameraView
      aria-label={label} style={{ width: "100%", aspectRatio: 3 / 4, borderRadius: 24, overflow: "hidden" }} facing="back"
      barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={({ data }) => onCode(data)} onMountError={() => onProblem("none")}
    />
  );
}
