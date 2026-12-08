"use client";
/* eslint-disable @next/next/no-img-element */

import * as React from "react";
import { Camera, CheckCircle2, Info, Loader2, Smartphone, Upload } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { CameraCapture } from "@/components/vision/CameraCapture";
import { TOUR_VISION_EVENT, type TourVisionDetail } from "@/lib/tour-demo";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-views";
import { useRestaurantRealtime } from "@/lib/hooks/useRestaurantRealtime";
import { formatDateTime } from "@/lib/utils";

interface WasteImageRecord {
  id: string;
  original_filename: string;
  detection_status: string;
  detected_food_items: Array<{ label?: string; name?: string; confidence: number }>;
  food_category: string | null;
  estimated_leftover_percentage: number | null;
  estimated_weight_grams: number | null;
  confidence_score: number | null;
  detection_method: string | null;
  uncertainty_notes: string | null;
  requires_human_verification: boolean;
  verified_at: string | null;
  created_at: string;
  originalUrl: string | null;
  annotatedUrl: string | null;
}

function AiVisionContent() {
  const { activeRestaurant } = useRestaurant();
  const [images, setImages] = React.useState<WasteImageRecord[]>([]);
  const [menuItems, setMenuItems] = React.useState<Array<{ id: string; name: string }>>([]);
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [calibratedGrams, setCalibratedGrams] = React.useState("");
  const [analyzing, setAnalyzing] = React.useState(false);
  const [activeImage, setActiveImage] = React.useState<WasteImageRecord | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [dragActive, setDragActive] = React.useState(false);
  const [cameraOpen, setCameraOpen] = React.useState(false);
  const phoneCameraRef = React.useRef<HTMLInputElement>(null);

  // Staff manual verification form state
  const [verifiedWeightKg, setVerifiedWeightKg] = React.useState("0.45");
  const [wasteCategory, setWasteCategory] = React.useState("plate_leftover");
  const [menuItemId, setMenuItemId] = React.useState("");
  const [estimatedCost, setEstimatedCost] = React.useState("3.50");
  const [reasonNotes, setReasonNotes] = React.useState("");
  const [verifying, setVerifying] = React.useState(false);
  const [verifyMsg, setVerifyMsg] = React.useState<string | null>(null);

  const loadHistory = React.useCallback(async () => {
    if (!activeRestaurant) return;
    try {
      const [imgRes, menuRes] = await Promise.all([
        fetch(`/api/v1/ai/vision/analyze?restaurantId=${activeRestaurant.id}`, {
          cache: "no-store",
        }),
        fetch(`/api/v1/menu?restaurantId=${activeRestaurant.id}`, { cache: "no-store" }),
      ]);
      const [imgJson, menuJson] = await Promise.all([imgRes.json(), menuRes.json()]);
      if (!imgRes.ok) throw new Error(imgJson.error || "Failed to load vision history");
      setImages(imgJson.images || []);
      setMenuItems(menuJson.items || []);
      setActiveImage((prev) => prev || imgJson.images?.[0] || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load AI vision records");
    } finally {
      setLoading(false);
    }
  }, [activeRestaurant]);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cancelled) await loadHistory();
    })();
    return () => {
      cancelled = true;
    };
  }, [loadHistory]);

  useRestaurantRealtime(activeRestaurant?.id, ["ai_analysis_jobs"], loadHistory);

  function handleFileSelect(file: File | null) {
    if (!file) return;
    setSelectedFile(file);
    setPreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(file);
    });
    setError(null);
  }

  // The guided tour scans a synthetic plate photo: show it here like a real upload
  React.useEffect(() => {
    const onTourScan = (e: Event) => {
      const { file, image } = (e as CustomEvent<TourVisionDetail>).detail;
      handleFileSelect(file);
      if (image) {
        setActiveImage(image as unknown as WasteImageRecord);
        if (typeof image.estimated_weight_grams === "number") {
          setVerifiedWeightKg((image.estimated_weight_grams / 1000).toFixed(2));
        }
      }
      void loadHistory();
    };
    window.addEventListener(TOUR_VISION_EVENT, onTourScan);
    return () => window.removeEventListener(TOUR_VISION_EVENT, onTourScan);
  }, [loadHistory]);

  async function handleAnalyze() {
    if (!activeRestaurant || !selectedFile) return;
    setAnalyzing(true);
    setError(null);
    setVerifyMsg(null);
    try {
      const fd = new FormData();
      fd.append("restaurantId", activeRestaurant.id);
      fd.append("file", selectedFile);
      if (calibratedGrams) {
        fd.append("calibratedPlateAreaGrams", calibratedGrams);
      }

      const res = await fetch("/api/v1/ai/vision/analyze", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(
          json.error + (json.details ? ` (${json.details.join("; ")})` : "")
        );
      }
      setActiveImage(json.image);
      if (json.image.estimated_weight_grams) {
        setVerifiedWeightKg((json.image.estimated_weight_grams / 1000).toFixed(2));
      }
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Vision analysis failed");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleVerifySave(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRestaurant || !activeImage) return;
    setVerifying(true);
    setVerifyMsg(null);
    try {
      const res = await fetch(`/api/v1/ai/vision/jobs/${activeImage.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantId: activeRestaurant.id,
          imageId: activeImage.id,
          menuItemId: menuItemId || null,
          wasteCategory,
          verifiedWeightKg: Number(verifiedWeightKg),
          estimatedCost: Number(estimatedCost || 0),
          reasonNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Verification save failed");
      setVerifyMsg("Verified waste record saved to database.");
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save verified record");
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="space-y-6">
      <CameraCapture
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => handleFileSelect(file)}
      />
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Upload Panel */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Capture or Upload a Leftover Plate / Tray</CardTitle>
            <CardDescription>
              Take a photo with your camera or upload one. Analyzed by YOLO + OpenCV segmentation and Gemini visual classification (JPEG, PNG, WebP up to 10 MB)
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-2">
              <Button type="button" onClick={() => setCameraOpen(true)} className="w-full">
                <Camera className="h-4 w-4" />
                Take Photo
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => phoneCameraRef.current?.click()}
                className="w-full"
              >
                <Smartphone className="h-4 w-4" />
                Phone camera / file
              </Button>
              {/* On phones this opens the native camera app directly */}
              <input
                ref={phoneCameraRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  handleFileSelect(e.target.files?.[0] || null);
                  e.target.value = "";
                }}
              />
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                handleFileSelect(e.dataTransfer.files?.[0] || null);
              }}
              className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                dragActive
                  ? "border-[#2ecc71] bg-[#2ecc71]/12"
                  : "border-white/15 bg-white/[0.03]"
              }`}
            >
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Selected plate preview"
                  className="mb-3 max-h-48 rounded-lg object-contain"
                />
              ) : (
                <Upload className="mb-2 h-8 w-8 text-[#2ecc71]" />
              )}
              <p className="text-xs font-medium text-slate-300">
                {previewUrl ? "Photo ready — analyze it below, or replace it" : "Drag and drop a plate photo here, or browse"}
              </p>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
                className="mt-3 text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-[#2ecc71] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#051a0d] hover:file:bg-[#3ee082]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Calibrated Full-Tray Reference Weight in grams (optional)
              </label>
              <Input
                type="number"
                min="1"
                placeholder="Leave blank if uncalibrated (returns null weight)"
                value={calibratedGrams}
                onChange={(e) => setCalibratedGrams(e.target.value)}
              />
            </div>

            {error && <ErrorState message={error} />}

            <Button
              onClick={handleAnalyze}
              disabled={!selectedFile || analyzing}
              className="w-full"
            >
              {analyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Running YOLO/OpenCV & Gemini Vision...
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4" />
                  Analyze Waste Image
                </>
              )}
            </Button>
          </CardContent>
        </Card>

        {/* Detection Results & Staff Verification */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Detection Output & Human Verification</CardTitle>
            <CardDescription>
              Records are saved to the waste ledger only after kitchen staff verify the estimate
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!activeImage ? (
              <EmptyState
                icon={Camera}
                title="No image selected"
                description="Upload a plate photo or choose one from analysis history below."
              />
            ) : (
              <div className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 text-[11px] font-medium text-slate-500">
                      Original Image
                    </div>
                    {activeImage.originalUrl ? (
                      <img
                        src={activeImage.originalUrl}
                        alt="Original"
                        className="h-44 w-full rounded-lg border border-white/10 object-cover"
                      />
                    ) : (
                      <div className="flex h-44 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-xs text-slate-400">
                        Preview unavailable
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="mb-1 text-[11px] font-medium text-slate-400">
                      YOLO / OpenCV Annotated Overlay
                    </div>
                    {activeImage.annotatedUrl ? (
                      <img
                        src={activeImage.annotatedUrl}
                        alt="Annotated"
                        className="h-44 w-full rounded-lg border border-[#2ecc71]/40 object-cover"
                      />
                    ) : (
                      <div className="flex h-44 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-xs text-slate-400">
                        No OpenCV annotation available
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-white/[0.04] p-3 border border-white/10">
                  <div>
                    <div className="text-[11px] text-slate-400">Food Category</div>
                    <div className="text-sm font-semibold text-white">
                      {activeImage.food_category || "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Est. Leftover %</div>
                    <div className="text-sm font-semibold text-white tabular-nums">
                      {activeImage.estimated_leftover_percentage ?? "—"}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Est. Weight</div>
                    <div className="text-sm font-semibold text-white tabular-nums">
                      {activeImage.estimated_weight_grams !== null
                        ? `${activeImage.estimated_weight_grams} g`
                        : "Uncalibrated (null)"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Confidence</div>
                    <div className="text-sm font-semibold text-[#2ecc71] tabular-nums">
                      {activeImage.confidence_score !== null
                        ? `${Math.round(activeImage.confidence_score * 100)}%`
                        : "—"}
                    </div>
                  </div>
                </div>

                {activeImage.uncertainty_notes && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-500/12 p-3 text-xs text-amber-200">
                    <Info className="h-4 w-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">
                        Method: {activeImage.detection_method || "vision"}
                      </div>
                      <p className="mt-0.5">{activeImage.uncertainty_notes}</p>
                    </div>
                  </div>
                )}

                {activeImage.requires_human_verification ? (
                  <form
                    onSubmit={handleVerifySave}
                    className="space-y-3 rounded-xl border border-white/15 p-4 bg-white/[0.03]"
                  >
                    <div className="text-xs font-semibold text-[#86efac]">
                      Staff Verification & Manual Correction
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-300">
                          Verified Weight (kg)
                        </label>
                        <Input
                          type="number"
                          step="0.01"
                          required
                          value={verifiedWeightKg}
                          onChange={(e) => setVerifiedWeightKg(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-300">
                          Waste Category
                        </label>
                        <Select
                          value={wasteCategory}
                          onChange={(e) => setWasteCategory(e.target.value)}
                        >
                          <option value="plate_leftover">Plate Leftover</option>
                          <option value="overproduction">Overproduction</option>
                          <option value="prep_trim">Prep Trim</option>
                          <option value="burnt_or_damaged">Burnt or Damaged</option>
                        </Select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-300">
                          Menu Item
                        </label>
                        <Select
                          value={menuItemId}
                          onChange={(e) => setMenuItemId(e.target.value)}
                        >
                          <option value="">Unassigned</option>
                          {menuItems.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-300">
                          Estimated Cost ({activeRestaurant?.currency || "USD"})
                        </label>
                        <Input
                          type="number"
                          step="0.01"
                          value={estimatedCost}
                          onChange={(e) => setEstimatedCost(e.target.value)}
                        />
                      </div>
                    </div>
                    <Textarea
                      rows={2}
                      placeholder="Staff verification notes..."
                      value={reasonNotes}
                      onChange={(e) => setReasonNotes(e.target.value)}
                    />
                    <Button type="submit" disabled={verifying}>
                      <CheckCircle2 className="h-4 w-4" />
                      {verifying ? "Saving..." : "Verify & Save to Waste Records"}
                    </Button>
                  </form>
                ) : (
                  <Badge variant="success" className="px-3 py-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Verified and logged on{" "}
                    {activeImage.verified_at ? formatDateTime(activeImage.verified_at) : "record"}
                  </Badge>
                )}

                {verifyMsg && (
                  <p className="text-xs font-medium text-[#86efac]">{verifyMsg}</p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Analysis History */}
      <Card>
        <CardHeader>
          <CardTitle>Analysis History</CardTitle>
          <CardDescription>Click any scan to inspect annotations or verify</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <LoadingState />
          ) : images.length === 0 ? (
            <EmptyState
              icon={Camera}
              title="No vision scans yet"
              description="Upload your first plate image above to begin automated food waste detection."
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {images.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveImage(img)}
                  className="text-left rounded-xl border border-white/10 p-3 hover:border-[#2ecc71]/55 transition-colors cursor-pointer bg-white/[0.03]"
                >
                  {img.annotatedUrl || img.originalUrl ? (
                    <img
                      src={img.annotatedUrl || img.originalUrl || ""}
                      alt={img.original_filename}
                      className="h-28 w-full rounded-lg object-cover mb-2"
                    />
                  ) : null}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white truncate">
                      {img.food_category || img.original_filename}
                    </span>
                    <Badge variant={img.requires_human_verification ? "warning" : "success"}>
                      {img.requires_human_verification ? "Verify" : "Saved"}
                    </Badge>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    Leftover: {img.estimated_leftover_percentage ?? "—"}% •{" "}
                    {formatDateTime(img.created_at)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function AiVisionPage() {
  return (
    <AppShell
      title="AI Food Waste Detection"
      subtitle="YOLO + OpenCV plate segmentation and Gemini visual categorization with staff verification"
    >
      <AiVisionContent />
    </AppShell>
  );
}
