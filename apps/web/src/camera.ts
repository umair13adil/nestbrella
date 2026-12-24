import { prepareZXingModule, readBarcodes, type ReadResult } from "zxing-wasm/reader";
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";
import { useEffect, useRef, useState, type RefObject } from "react";

// The reader ships with the app. Without this the library would fetch it from a public CDN.
prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasmUrl : prefix + path) } });

export type { ReadResult };
export type CameraState = "starting" | "on" | "denied" | "missing" | "failed";
const PRODUCT = ["EAN13", "EAN8", "UPCA", "UPCE"] as const;

export const readProductPhoto = (file: Blob) => readBarcodes(file, { formats: [...PRODUCT], tryHarder: true });

/**
 * Shows the back camera in `video` and reads codes a few times a second.
 * Frames are read in memory and dropped. Nothing is stored or sent.
 */
export function useCamera(
  video: RefObject<HTMLVideoElement | null>, what: "product" | "label", active: boolean,
  onRead: (codes: ReadResult[], frame: { width: number; height: number }) => void,
): CameraState {
  const [state, setState] = useState<CameraState>("starting");
  const handler = useRef(onRead);
  useEffect(() => { handler.current = onRead; });

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer = 0;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

    async function look() {
      const v = video.current;
      if (stopped) return;
      if (v && v.videoWidth && !document.hidden) {
        const scale = Math.min(1, 960 / v.videoWidth);
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        try {
          const codes = await readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), {
            formats: what === "label" ? ["QRCode"] : [...PRODUCT], maxNumberOfSymbols: what === "label" ? 8 : 1,
          });
          if (!stopped) handler.current(codes.filter((c) => c.isValid), { width: canvas.width, height: canvas.height });
        } catch { if (!stopped) setState("failed"); return; }
      }
      if (!stopped) timer = window.setTimeout(look, 180);
    }

    (async () => {
      setState("starting");
      if (!navigator.mediaDevices?.getUserMedia) return setState("missing");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "environment", width: { ideal: 1280 } } });
        const v = video.current;
        if (stopped || !v) { stream.getTracks().forEach((track) => track.stop()); return; }
        v.srcObject = stream;
        await v.play();
        setState("on");
        void look();
      } catch (e) {
        if (stopped) return;
        const name = e instanceof DOMException ? e.name : "";
        setState(name === "NotAllowedError" ? "denied" : name === "NotFoundError" || name === "OverconstrainedError" ? "missing" : "failed");
      }
    })();

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [video, what, active]);

  return state;
}
