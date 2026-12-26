import { CameraView, useCameraPermissions } from "expo-camera";
import { useEffect, useState } from "react";
import type { ScannerProps } from "./scanner";

/** Reads codes on the phone itself. No picture is taken or kept. */
export function Scanner({ label, onCode, onProblem }: ScannerProps) {
  const [permission, ask] = useCameraPermissions();
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!permission || permission.granted) return;
    if (asked || !permission.canAskAgain) return onProblem("denied");
    setAsked(true);
    void ask();
  }, [permission, asked, ask, onProblem]);
  if (!permission?.granted) return null;
  return (
    <CameraView
      aria-label={label} style={{ width: "100%", aspectRatio: 3 / 4, borderRadius: 24, overflow: "hidden" }} facing="back"
      barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={({ data }) => onCode(data)} onMountError={() => onProblem("none")}
    />
  );
}
