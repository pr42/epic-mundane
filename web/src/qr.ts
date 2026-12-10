import { useEffect, useState } from "react";
import QRCode from "qrcode";

// Renders `text` as a QR data URL (white on transparent-ish dark friendly: black on white for scan reliability).
export function useQr(text: string, width = 256) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(text, { width, margin: 1, errorCorrectionLevel: "M" })
      .then((u) => live && setUrl(u))
      .catch(() => live && setUrl(null));
    return () => {
      live = false;
    };
  }, [text, width]);
  return url;
}
