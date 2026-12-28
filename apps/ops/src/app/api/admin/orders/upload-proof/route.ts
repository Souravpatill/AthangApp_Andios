import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { dateStringSchema, getTodayIST, uuidSchema } from "@athang/shared";
import { authErrorResponse, requireAdmin } from "@/lib/auth";
import { handleCorsOptions, withCors } from "@/lib/cors";

const MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MB (safely under Vercel 4.5 MB limit)
const BUCKET_NAME = "delivery-proofs";
const SIGNED_URL_TTL_SECONDS = 60 * 60 * 24 * 365; // 1 year

type DetectedImage = {
  ext: "jpg" | "png" | "webp";
  mime: "image/jpeg" | "image/png" | "image/webp";
};

function detectImageType(bytes: Uint8Array): DetectedImage | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { ext: "png", mime: "image/png" };
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: "webp", mime: "image/webp" };
  }

  return null;
}

export function OPTIONS(request: Request) {
  return handleCorsOptions(request);
}

export async function POST(request: Request) {
  try {
    await requireAdmin(request);

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

    if (!supabaseUrl || !serviceRoleKey) {
      return withCors(
        request,
        NextResponse.json(
          { error: "Storage service is not configured on the server" },
          { status: 500 }
        )
      );
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return withCors(
        request,
        NextResponse.json(
          { error: "Expected multipart/form-data payload" },
          { status: 400 }
        )
      );
    }

    const rawOrderId = formData.get("orderId");
    const orderIdCheck = uuidSchema.safeParse(
      typeof rawOrderId === "string" ? rawOrderId : ""
    );
    if (!orderIdCheck.success) {
      return withCors(
        request,
        NextResponse.json({ error: "Valid orderId is required" }, { status: 400 })
      );
    }

    const rawDate = formData.get("deliveryDate");
    const deliveryDateValue =
      typeof rawDate === "string" && rawDate.trim().length > 0
        ? rawDate.trim()
        : getTodayIST();

    const dateCheck = dateStringSchema.safeParse(deliveryDateValue);
    if (!dateCheck.success) {
      return withCors(
        request,
        NextResponse.json({ error: "Invalid deliveryDate" }, { status: 400 })
      );
    }

    const fileEntry = formData.get("file");
    if (!fileEntry || typeof fileEntry === "string") {
      return withCors(
        request,
        NextResponse.json({ error: "Image file is required" }, { status: 400 })
      );
    }

    if (fileEntry.size <= 0 || fileEntry.size > MAX_FILE_BYTES) {
      return withCors(
        request,
        NextResponse.json(
          { error: "Image must be between 1 byte and 4 MB" },
          { status: 400 }
        )
      );
    }

    const arrayBuffer = await fileEntry.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const detected = detectImageType(bytes);

    if (!detected) {
      return withCors(
        request,
        NextResponse.json(
          { error: "Only valid JPEG, PNG, or WebP images are supported" },
          { status: 400 }
        )
      );
    }

    const objectPath = `${dateCheck.data}/${orderIdCheck.data}/${crypto.randomUUID()}.${detected.ext}`;

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { error: uploadError } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .upload(objectPath, bytes, {
        contentType: detected.mime,
        upsert: false,
      });

    if (uploadError) {
      console.error("Supabase storage upload error:", uploadError);
      return withCors(
        request,
        NextResponse.json(
          { error: "Failed to store delivery proof photo" },
          { status: 500 }
        )
      );
    }

    const { data: signedUrlData, error: signError } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .createSignedUrl(objectPath, SIGNED_URL_TTL_SECONDS);

    if (signError || !signedUrlData?.signedUrl) {
      console.error("Supabase storage sign URL error:", signError);
      return withCors(
        request,
        NextResponse.json(
          { error: "Failed to generate proof photo URL" },
          { status: 500 }
        )
      );
    }

    return withCors(
      request,
      NextResponse.json({
        proofImageUrl: signedUrlData.signedUrl,
        path: objectPath,
      })
    );
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return withCors(request, authRes);
    console.error("POST /api/admin/orders/upload-proof error:", error);
    return withCors(
      request,
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}
