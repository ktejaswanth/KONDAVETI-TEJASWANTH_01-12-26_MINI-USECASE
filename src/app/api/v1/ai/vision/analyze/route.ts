import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/response";
import { analyzeFoodWasteImageWithGemini } from "@/lib/gemini/geminiImageService";
import { analyzeImageWithMlService } from "@/lib/ml/client";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";
import {
  validateImageBufferSignature,
  validateUploadedImageFile,
} from "@/lib/security/validation";
import { createAdminSupabaseClient, requireRestaurantContext } from "@/lib/supabase/server";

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
  let ctxRef: Awaited<ReturnType<typeof requireRestaurantContext>> | null = null;
  let uploadedStoragePath: string | null = null;
  let uploadedAnnotatedPath: string | null = null;
  let createdJobId: string | null = null;
  let createdImageRecord = false;
  let targetImageId: string | null = null;

  try {
    const formData = await req.formData();
    const restaurantId = formData.get("restaurantId")?.toString() || null;
    const calibratedRaw = formData.get("calibratedPlateAreaGrams")?.toString();
    const calibratedGrams =
      calibratedRaw && calibratedRaw.trim() !== "" ? Number(calibratedRaw) : null;
    if (
      calibratedGrams !== null &&
      (!Number.isFinite(calibratedGrams) || calibratedGrams <= 0 || calibratedGrams > 10000)
    ) {
      return NextResponse.json(
        { error: "Calibrated plate area grams must be between 0 and 10,000 g." },
        { status: 400 }
      );
    }

    const file = formData.get("file") as File | null;
    const ctx = await requireRestaurantContext(restaurantId);
    ctxRef = ctx;

    const rate = await checkRateLimitDistributed({
      scope: "vision",
      restaurantId: ctx.restaurantId,
      userId: ctx.userId,
      limitPerMinute: 20,
      supabase: ctx.supabase,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Vision analysis rate limit exceeded. Try again in ${Math.ceil(rate.resetMs / 1000)}s.` },
        { status: 429 }
      );
    }

    const check = validateUploadedImageFile(file);
    if (!check.valid || !file) {
      return NextResponse.json({ error: check.error }, { status: 400 });
    }

    const arrayBuf = await file.arrayBuffer();
    const fileBuffer = Buffer.from(arrayBuf);
    const sigCheck = validateImageBufferSignature(fileBuffer, file.type);
    if (!sigCheck.valid) {
      return NextResponse.json({ error: sigCheck.error }, { status: 400 });
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const imageId = crypto.randomUUID();
    targetImageId = imageId;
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
    uploadedStoragePath = storagePath;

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

    if (jobErr || !jobRow) {
      await ctx.supabase.storage.from("waste-images").remove([storagePath]);
      uploadedStoragePath = null;
      throw jobErr || new Error("Failed to create vision analysis job.");
    }
    createdJobId = jobRow.id;

    const { error: imgInsertErr } = await ctx.supabase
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

    if (imgInsertErr) {
      await ctx.supabase.storage.from("waste-images").remove([storagePath]);
      uploadedStoragePath = null;
      await ctx.supabase
        .from("ai_analysis_jobs")
        .update({
          status: "failed",
          error_message: `waste_images insert failed: ${imgInsertErr.message}`,
          completed_at: new Date().toISOString(),
        })
        .eq("id", jobRow.id);
      throw imgInsertErr;
    }
    createdImageRecord = true;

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
      // Mark job failed & remove incomplete uploaded artifact/record cleanly so no orphan files accumulate
      await ctx.supabase
        .from("waste_images")
        .update({
          detection_status: "failed",
          uncertainty_notes: errors.join(" | "),
        })
        .eq("id", imageId)
        .eq("restaurant_id", ctx.restaurantId);

      await ctx.supabase
        .from("ai_analysis_jobs")
        .update({
          status: "failed",
          error_message: errors.join(" | "),
          completed_at: new Date().toISOString(),
        })
        .eq("id", jobRow.id)
        .eq("restaurant_id", ctx.restaurantId);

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
      const { error: annUploadErr } = await ctx.supabase.storage
        .from("waste-images")
        .upload(annotatedPath, Buffer.from(mlResult.annotated_image_base64, "base64"), {
          contentType: "image/jpeg",
          upsert: true,
        });
      if (annUploadErr) {
        errors.push(`Annotated overlay upload skipped: ${annUploadErr.message}`);
        annotatedPath = null;
      } else {
        uploadedAnnotatedPath = annotatedPath;
      }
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

    // Never invent physical leftover weight unless calibrated reference weight is supplied
    const estimatedWeightGrams =
      calibratedGrams !== null ? (mlResult?.estimated_weight_grams ?? null) : null;

    const { data: updatedImage, error: imgUpdateErr } = await ctx.supabase
      .from("waste_images")
      .update({
        annotated_storage_path: annotatedPath,
        detection_status: "completed",
        detected_food_items: detectedFoodItems,
        food_category: foodCategory,
        estimated_leftover_percentage: leftoverPct,
        estimated_weight_grams: estimatedWeightGrams,
        confidence_score: confidenceScore,
        detection_method: method,
        uncertainty_notes: uncertaintyNotes,
        requires_human_verification: true,
      })
      .eq("id", imageId)
      .eq("restaurant_id", ctx.restaurantId)
      .select("*")
      .single();

    if (imgUpdateErr || !updatedImage) {
      throw imgUpdateErr || new Error("Failed to persist vision analysis metadata.");
    }

    await ctx.supabase
      .from("ai_analysis_jobs")
      .update({
        status: "completed",
        progress_pct: 100,
        result_payload: { imageId, foodCategory, leftoverPct, confidenceScore },
        completed_at: new Date().toISOString(),
      })
      .eq("id", jobRow.id)
      .eq("restaurant_id", ctx.restaurantId);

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
    if (ctxRef) {
      if (!createdImageRecord && uploadedStoragePath) {
        await ctxRef.supabase.storage
          .from("waste-images")
          .remove([uploadedStoragePath])
          .catch(() => undefined);
      }
      if (uploadedAnnotatedPath) {
        await ctxRef.supabase.storage
          .from("waste-images")
          .remove([uploadedAnnotatedPath])
          .catch(() => undefined);
      }
      if (createdImageRecord && targetImageId) {
        try {
          await ctxRef.supabase
            .from("waste_images")
            .update({
              detection_status: "failed",
              uncertainty_notes:
                err instanceof Error ? err.message : "Vision processing failed.",
            })
            .eq("id", targetImageId)
            .eq("restaurant_id", ctxRef.restaurantId);
        } catch {
          // Best-effort cleanup
        }
      }
      if (createdJobId) {
        try {
          await ctxRef.supabase
            .from("ai_analysis_jobs")
            .update({
              status: "failed",
              error_message:
                err instanceof Error ? err.message : "Vision job failed unexpectedly.",
              completed_at: new Date().toISOString(),
            })
            .eq("id", createdJobId)
            .eq("restaurant_id", ctxRef.restaurantId);
        } catch {
          // Best-effort cleanup
        }
      }
    }
    return handleApiError(err);
  }
}

/**
 * DELETE /api/v1/ai/vision/analyze?id=...&restaurantId=... — removes a scan from the history
 * together with its original and annotated photos. Owners, managers and chefs only.
 * waste_images has no DELETE RLS policy, so after the role check the admin client does the
 * delete, always scoped to the caller's restaurant.
 */
export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    if (!id) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }
    const ctx = await requireRestaurantContext(restaurantId, ["owner", "manager", "chef"]);
    const admin = createAdminSupabaseClient();

    const { data: img, error: findErr } = await admin
      .from("waste_images")
      .select("id, storage_path, annotated_storage_path")
      .eq("id", id)
      .eq("restaurant_id", ctx.restaurantId)
      .maybeSingle();
    if (findErr) throw findErr;
    if (!img) {
      return NextResponse.json({ error: "Scan not found" }, { status: 404 });
    }

    const paths = [img.storage_path, img.annotated_storage_path].filter(Boolean) as string[];
    if (paths.length > 0) {
      const { error: storageErr } = await admin.storage.from("waste-images").remove(paths);
      if (storageErr) console.warn("[vision] Could not remove scan photos:", storageErr.message);
    }

    const { data: removed, error } = await admin
      .from("waste_images")
      .delete()
      .eq("id", id)
      .eq("restaurant_id", ctx.restaurantId)
      .select("id");
    if (error) throw error;
    // Never report success unless the row is really gone
    if (!removed || removed.length === 0) {
      return NextResponse.json({ error: "The scan could not be deleted. Please try again." }, { status: 409 });
    }

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
