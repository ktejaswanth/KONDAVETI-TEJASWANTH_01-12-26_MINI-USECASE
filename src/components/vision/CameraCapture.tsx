"use client";

import * as React from "react";
import { Camera, RefreshCw, SwitchCamera, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type Facing = "environment" | "user";

/**
 * Live camera capture for plate photos. Uses getUserMedia (rear camera first), shows a
 * framing guide, and hands back a JPEG File the AI Vision page analyzes like an upload.
 */
export function CameraCapture({
  open,
  onClose,
  onCapture,
}: {
  open: boolean;
  onClose: () => void;
  onCapture: (file: File) => void;
}) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const [facing, setFacing] = React.useState<Facing>("environment");
  const [error, setError] = React.useState<string | null>(null);
  const [ready, setReady] = React.useState(false);
  const [snapshot, setSnapshot] = React.useState<{ url: string; file: File } | null>(null);

  const stopStream = React.useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setReady(false);
  }, []);

  React.useEffect(() => {
    if (!open || snapshot) return;
    let cancelled = false;
    (async () => {
      setError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("This browser can't open the camera. Use \"Phone camera / file\" instead.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setReady(true);
      } catch (err) {
        const name = err instanceof DOMException ? err.name : "";
        setError(
          name === "NotAllowedError"
            ? "Camera permission was denied. Allow camera access in the browser's address bar and try again."
            : name === "NotFoundError"
              ? "No camera was found on this device."
              : "Couldn't start the camera. Close other apps using it and try again."
        );
      }
    })();
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [open, facing, snapshot, stopStream]);

  // Release the camera (the stream effect cleans up) and any snapshot when the dialog closes
  function close() {
    stopStream();
    setSnapshot((s) => {
      if (s) URL.revokeObjectURL(s.url);
      return null;
    });
    onClose();
  }

  function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (facing === "user") {
      // Front camera preview is mirrored; save the photo the way the user saw it
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `plate-camera-${Date.now()}.jpg`, { type: "image/jpeg" });
        stopStream();
        setSnapshot({ url: URL.createObjectURL(blob), file });
      },
      "image/jpeg",
      0.9
    );
  }

  function retake() {
    if (snapshot) URL.revokeObjectURL(snapshot.url);
    setSnapshot(null);
  }

  function acceptPhoto() {
    if (!snapshot) return;
    onCapture(snapshot.file);
    close();
  }

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Take a plate photo"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-xl rounded-2xl border border-white/15 bg-[#09140f] p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <div className="text-sm font-semibold text-white">Take a plate photo</div>
            <div className="text-[11px] text-slate-400">
              Hold the camera straight above the tray so the whole plate fits inside the circle.
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close camera"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-black">
          {snapshot ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={snapshot.url} alt="Captured plate" className="h-full w-full object-contain" />
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
                style={facing === "user" ? { transform: "scaleX(-1)" } : undefined}
              />
              {ready && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="aspect-square h-[78%] rounded-full border-2 border-dashed border-[#2ecc71]/80" />
                </div>
              )}
              {!ready && !error && (
                <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-300">
                  Starting camera…
                </div>
              )}
            </>
          )}
          {error && (
            <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-xs text-amber-200">
              {error}
            </div>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          {snapshot ? (
            <>
              <Button type="button" variant="outline" onClick={retake}>
                <RefreshCw className="h-4 w-4" />
                Retake
              </Button>
              <Button type="button" onClick={acceptPhoto}>
                <Camera className="h-4 w-4" />
                Use this photo
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}
                disabled={!!error && !ready}
              >
                <SwitchCamera className="h-4 w-4" />
                Switch camera
              </Button>
              <Button type="button" onClick={capture} disabled={!ready}>
                <Camera className="h-4 w-4" />
                Capture
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
