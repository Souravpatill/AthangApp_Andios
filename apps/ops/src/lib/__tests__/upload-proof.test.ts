import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthError } from "@/lib/auth";

const { mockRequireAdmin, mockStorageUpload, mockStorageCreateSignedUrl } =
  vi.hoisted(() => ({
    mockRequireAdmin: vi.fn(),
    mockStorageUpload: vi.fn(),
    mockStorageCreateSignedUrl: vi.fn(),
  }));

vi.mock("@athang/db", () => ({
  db: {},
  users: {},
}));

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    requireAdmin: mockRequireAdmin,
  };
});

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    storage: {
      from: vi.fn(() => ({
        upload: mockStorageUpload,
        createSignedUrl: mockStorageCreateSignedUrl,
      })),
    },
  })),
}));

import { POST as uploadProofPost } from "@/app/api/admin/orders/upload-proof/route";

function makeFormRequest(fields: {
  orderId?: string;
  deliveryDate?: string;
  bytes?: Uint8Array;
  filename?: string;
  mime?: string;
}) {
  const formData = new FormData();
  if (fields.orderId !== undefined) {
    formData.append("orderId", fields.orderId);
  }
  if (fields.deliveryDate !== undefined) {
    formData.append("deliveryDate", fields.deliveryDate);
  }
  if (fields.bytes !== undefined) {
    const copy = new Uint8Array(fields.bytes.byteLength);
    copy.set(fields.bytes);
    const blob = new Blob([copy.buffer], {
      type: fields.mime ?? "image/jpeg",
    });
    formData.append("file", blob, fields.filename ?? "proof.jpg");
  }

  return new Request("http://localhost:3000/api/admin/orders/upload-proof", {
    method: "POST",
    body: formData,
  });
}

const VALID_JPEG = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);

describe("POST /api/admin/orders/upload-proof", () => {
  const validOrderId = "11111111-1111-4111-8111-111111111111";

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret";
    mockRequireAdmin.mockResolvedValue({
      dbUser: { id: "admin-1", role: "admin" },
    });
  });

  it("returns 403 for non-admin callers", async () => {
    mockRequireAdmin.mockRejectedValue(
      new AuthError(403, "Forbidden: admin access required")
    );
    const req = makeFormRequest({
      orderId: validOrderId,
      bytes: VALID_JPEG,
    });
    const res = await uploadProofPost(req);
    expect(res.status).toBe(403);
  });

  it("returns 500 when SUPABASE_SERVICE_ROLE_KEY is unset", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const req = makeFormRequest({
      orderId: validOrderId,
      bytes: VALID_JPEG,
    });
    const res = await uploadProofPost(req);
    expect(res.status).toBe(500);
  });

  it("returns 400 for invalid orderId UUID", async () => {
    const req = makeFormRequest({
      orderId: "not-a-uuid",
      bytes: VALID_JPEG,
    });
    const res = await uploadProofPost(req);
    expect(res.status).toBe(400);
  });

  it("returns 400 for spoofed image MIME (non-image magic bytes)", async () => {
    const spoofedText = new Uint8Array([
      0x3c, 0x73, 0x63, 0x72, 0x69, 0x70, 0x74, 0x3e, 0x2f, 0x73, 0x63, 0x72,
    ]);
    const req = makeFormRequest({
      orderId: validOrderId,
      bytes: spoofedText,
      mime: "image/jpeg",
    });
    const res = await uploadProofPost(req);
    expect(res.status).toBe(400);
  });

  it("returns 400 for files larger than 4 MB", async () => {
    const oversized = new Uint8Array(4 * 1024 * 1024 + 10);
    oversized.set(VALID_JPEG, 0);
    const req = makeFormRequest({
      orderId: validOrderId,
      bytes: oversized,
    });
    const res = await uploadProofPost(req);
    expect(res.status).toBe(400);
  });

  it("uploads valid JPEG and returns 200 with signed proofImageUrl", async () => {
    mockStorageUpload.mockResolvedValue({ error: null });
    mockStorageCreateSignedUrl.mockResolvedValue({
      data: {
        signedUrl:
          "https://example.supabase.co/storage/v1/object/sign/delivery-proofs/2026-12-29/11111111-1111-4111-8111-111111111111/test.jpg?token=signed",
      },
      error: null,
    });

    const req = makeFormRequest({
      orderId: validOrderId,
      deliveryDate: "2026-12-29",
      bytes: VALID_JPEG,
    });
    const res = await uploadProofPost(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.proofImageUrl).toContain("https://example.supabase.co");
    expect(body.path).toMatch(
      /^2026-12-29\/11111111-1111-4111-8111-111111111111\/.+\.jpg$/
    );
  });
});
