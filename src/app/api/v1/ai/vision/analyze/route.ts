import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/response";
import { analyzeFoodWasteImageWithGemini } from "@/lib/gemini/geminiImageService";
import { analyzeImageWithMlService } from "@/lib/ml/client";
import { validateUploadedImageFile } from "@/lib/security/validation";
import { requireRestaurantContext } from "@/lib/supabase/server";

export async function GET(req: NextRequest) {
  try {
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    const ctx = await requireRestaurantContext(restaurantId);

    const { data, error } = await ctx.supabase
      .from("waste_images")
      .select("*")
      .eq("restaurant_id", ctx.restaurantId)
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) throw error;

    // Generate short-lived signed URLs for private bucket viewing
    const enriched = await Promise.all(
      (data || []).map(async (img) => {
        const { data: origSigned } = await ctx.supabase.storage
          .from("waste-images")
          .createSignedUrl(img.storage_path, 3600);
        let annotatedUrl: string | null = null;
        if (img.annotated_storage_path) {
          const { data: annSigned } = await ctx.supabase.storage
            .from("waste-images")
            .createSignedUrl(img.annotated_storage_path, 3600);
          annotatedUrl = annSigned?.signedUrl || null;
        }
        return {
          ...img,
          originalUrl: origSigned?.signedUrl || null,
          annotatedUrl,
        };
      })
    );

    return NextResponse.json({ images: enriched });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const restaurantId = formData.get("restaurantId")?.toString() || null;
    const calibratedRaw = formData.get("calibratedPlateAreaGrams")?.toString();
    const calibratedGrams = calibratedRaw ? Number(calibratedRaw) : null;
    const file = formData.get("file") as File | null;

    const ctx = await requireRestaurantContext(restaurantId);

    const check = validateUploadedImageFile(file);
    if (!check.valid || !file) {
      return NextResponse.json({ error: check.error }, { status: 400 });
    }

    const arrayBuf = await file.arrayBuffer();
    const fileBuffer = Buffer.from(arrayBuf);
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const imageId = crypto.randomUUID();
    const storagePath = `${ctx.restaurantId}/${imageId}-${safeName}`;

    // 1. Store original image in private Supabase Storage bucket
    const { error: uploadErr } = await ctx.supabase.storage
      .from("waste-images")
      .upload(storagePath, fileBuffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadErr) {
      throw new Error(`Storage upload failed: ${uploadErr.message}`);
    }

    // 2. Create queued job & waste_images record
    const { data: jobRow, error: jobErr } = await ctx.supabase
      .from("ai_analysis_jobs")
      .insert({
        restaurant_id: ctx.restaurantId,
        job_type: "vision_detection",
        status: "processing",
        progress_pct: 20,
        input_payload: { storagePath, filename: safeName, mimeType: file.type },
        requested_by: ctx.userId,
        started_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (jobErr) throw jobErr;

    const { data: imageRow, error: imgInsertErr } = await ctx.supabase
      .from("waste_images")
      .insert({
        id: imageId,
        restaurant_id: ctx.restaurantId,
        storage_path: storagePath,
        original_filename: safeName,
        mime_type: file.type,
        file_size_bytes: file.size,
        detection_status: "processing",
        requires_human_verification: true,
        uploaded_by: ctx.userId,
      })
      .select("*")
      .single();

    if (imgInsertErr) throw imgInsertErr;

    // 3. Call Python FastAPI YOLO+OpenCV service (primary) and Gemini multimodal (complementary)
    let mlResult = null;
    let geminiResult = null;
    const errors: string[] = [];

    try {
      mlResult = await analyzeImageWithMlService({
        imageId,
        fileBuffer,
        filename: safeName,
        mimeType: file.type,
        calibratedPlateAreaGrams: calibratedGrams,
      });
    } catch (err) {
      errors.push(err instanceof Error ? err.message : "ML vision service unavailable");
    }

    try {
      geminiResult = await analyzeFoodWasteImageWithGemini({
        restaurantId: ctx.restaurantId,
        userId: ctx.userId,
        imageBase64: fileBuffer.toString("base64"),
        mimeType: file.type,
      });
    } catch (err) {
      errors.push(err instanceof Error ? err.message : "Gemini vision service unavailable");
    }

    if (!mlResult && !geminiResult) {
      await ctx.supabase
        .from("waste_images")
        .update({
          detection_status: "failed",
          uncertainty_notes: errors.join(" | "),
        })
        .eq("id", imageId);

      await ctx.supabase
        .from("ai_analysis_jobs")
        .update({
          status: "failed",
          error_message: errors.join(" | "),
          completed_at: new Date().toISOString(),
        })
        .eq("id", jobRow.id);

      return NextResponse.json(
        {
          error: "Both vision services are currently unavailable or unconfigured.",
          details: errors,
          jobId: jobRow.id,
          imageId,
        },
        { status: 503 }
      );
    }

    // Store annotated image if returned by OpenCV/YOLO
    let annotatedPath: string | null = null;
    if (mlResult?.annotated_image_base64) {
      annotatedPath = `${ctx.restaurantId}/${imageId}-annotated.jpg`;
      await ctx.supabase.storage
        .from("waste-images")
        .upload(annotatedPath, Buffer.from(mlResult.annotated_image_base64, "base64"), {
          contentType: "image/jpeg",
          upsert: true,
        });
    }

    const detectedFoodItems =
      geminiResult?.detected_food_items?.length
        ? geminiResult.detected_food_items
        : mlResult?.detected_food_items || [];
    const foodCategory =
      geminiResult?.food_category || mlResult?.food_category || "unclassified";
    const leftoverPct =
      mlResult?.estimated_leftover_percentage ??
      geminiResult?.estimated_leftover_percentage ??
      0;
    const confidenceScore = mlResult?.confidence_score ?? 0.6;
    const method = [mlResult?.detection_method, geminiResult ? "gemini_multimodal" : null]
      .filter(Boolean)
      .join(" + ");
    const uncertaintyNotes = [
      mlResult?.uncertainty_notes,
      geminiResult?.uncertainty_notes,
      errors.length > 0 ? `Partial fallback notes: ${errors.join("; ")}` : null,
    ]
      .filter(Boolean)
      .join(" ");

    const { data: updatedImage } = await ctx.supabase
      .from("waste_images")
      .update({
        annotated_storage_path: annotatedPath,
        detection_status: "completed",
        detected_food_items: detectedFoodItems,
        food_category: foodCategory,
        estimated_leftover_percentage: leftoverPct,
        estimated_weight_grams: mlResult?.estimated_weight_grams ?? null,
        confidence_score: confidenceScore,
        detection_method: method,
        uncertainty_notes: uncertaintyNotes,
        requires_human_verification: true,
      })
      .eq("id", imageId)
      .select("*")
      .single();

    await ctx.supabase
      .from("ai_analysis_jobs")
      .update({
        status: "completed",
        progress_pct: 100,
        result_payload: { imageId, foodCategory, leftoverPct, confidenceScore },
        completed_at: new Date().toISOString(),
      })
      .eq("id", jobRow.id);

    const { data: origSigned } = await ctx.supabase.storage
      .from("waste-images")
      .createSignedUrl(storagePath, 3600);
    const annotatedSigned = annotatedPath
      ? (await ctx.supabase.storage.from("waste-images").createSignedUrl(annotatedPath, 3600))
          .data?.signedUrl
      : null;

    return NextResponse.json(
      {
        jobId: jobRow.id,
        image: {
          ...updatedImage,
          originalUrl: origSigned?.signedUrl || null,
          annotatedUrl: annotatedSigned || null,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
