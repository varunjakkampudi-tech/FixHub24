// @vitest-environment node
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import type { Pool, PoolClient } from "pg";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createBookingPhotoHandlers,
  createLocalPhotoStorage,
  detectPhotoType,
  MAX_PHOTO_BYTES,
  MAX_PHOTOS_PER_BOOKING,
  photoStorageFromEnvironment,
  stripPhotoMetadata,
  PHOTO_STORAGE_DIR_ENV,
  type PhotoStorage,
} from "../photos";

const customer = "11111111-1111-4111-8111-111111111111";
const merchant = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const technician = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const stranger = "22222222-2222-4222-8222-222222222222";
const bookingId = "33333333-3333-4333-8333-333333333333";
const missingBooking = "99999999-9999-4999-8999-999999999999";

// Structurally valid minimal containers: metadata stripping fails closed
// on malformed files, so fixtures must parse as real JPEG/PNG/WebP.
const jpegBytes = Buffer.concat([
  Buffer.from([0xff, 0xd8]),
  Buffer.from([0xff, 0xe0, 0x00, 0x04]),
  Buffer.from("JF"),
  Buffer.from([0xff, 0xda, 0x00, 0x02]),
  Buffer.from("jpeg-scan-data"),
]);
function pngChunk(kind: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(kind, 4, "ascii");
  return Buffer.concat([head, data, Buffer.alloc(4)]);
}
const pngBytes = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  pngChunk("IHDR", Buffer.alloc(13, 1)),
  pngChunk("IDAT", Buffer.from("png-image-data")),
  pngChunk("IEND", Buffer.alloc(0)),
]);
function webpChunk(kind: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.write(kind, 0, "ascii");
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
}
const webpBody = webpChunk("VP8 ", Buffer.from("webp-image"));
const webpHeader = Buffer.alloc(12);
webpHeader.write("RIFF", 0, "ascii");
webpHeader.writeUInt32LE(4 + webpBody.length, 4);
webpHeader.write("WEBP", 8, "ascii");
const webpBytes = Buffer.concat([webpHeader, webpBody]);

type PhotoRow = {
  id: string;
  booking_id: string;
  uploaded_by: string;
  storage_key: string;
  content_type: string;
  byte_size: number;
  original_filename: string | null;
  created_at: string;
};

/**
 * In-memory fake pool interpreting only the statements api/photos.ts (and
 * the audit writer) issue, so participant, count, and ownership rules run
 * end to end over HTTP against a real local-filesystem photo storage.
 */
function fixture(storage: PhotoStorage | null, options?: { maxPhotosPerBooking?: number }) {
  const photos = new Map<string, PhotoRow>();
  const audit: unknown[][] = [];
  let clock = 0;
  const query = vi.fn(async (sql: string, values: unknown[] = []) => {
    if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [] };
    if (sql.includes("FROM service_booking b")) {
      if (values[0] !== bookingId) return { rows: [] };
      return {
        rows: [
          {
            id: bookingId,
            customer_id: customer,
            merchant_id: merchant,
            technician_subject_id: technician,
          },
        ],
      };
    }
    if (sql.includes("SELECT status FROM identity_subject"))
      return { rows: [{ status: values[0] === stranger ? "suspended" : "active" }] };
    if (sql.includes("count(*)::int AS count FROM booking_photo"))
      return {
        rows: [{ count: [...photos.values()].filter((p) => p.booking_id === values[0]).length }],
      };
    if (sql.includes("INSERT INTO booking_photo")) {
      const row: PhotoRow = {
        id: String(values[0]),
        booking_id: String(values[1]),
        uploaded_by: String(values[2]),
        storage_key: String(values[3]),
        content_type: String(values[4]),
        byte_size: Number(values[5]),
        original_filename: (values[7] as string | null) ?? null,
        created_at: new Date(Date.UTC(2026, 0, 1, 0, 0, clock++)).toISOString(),
      };
      photos.set(row.id, row);
      return { rows: [row] };
    }
    if (sql.includes("FROM booking_photo") && sql.includes("WHERE id = $1")) {
      const row = photos.get(String(values[0]));
      return { rows: row && row.booking_id === values[1] ? [row] : [] };
    }
    if (sql.includes("FROM booking_photo")) {
      return {
        rows: [...photos.values()]
          .filter((p) => p.booking_id === values[0])
          .sort((a, b) => a.created_at.localeCompare(b.created_at)),
      };
    }
    if (sql.includes("DELETE FROM booking_photo")) {
      photos.delete(String(values[0]));
      return { rows: [] };
    }
    if (sql.includes("INSERT INTO audit_log")) {
      audit.push(values);
      return { rows: [] };
    }
    throw new Error(`Unexpected SQL in photos fixture: ${sql}`);
  });
  const client = { query, release: vi.fn() } as unknown as PoolClient;
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;
  const handlers = createBookingPhotoHandlers(pool, storage, options);
  const app = express();
  // The wiring change must mount an 8mb parser for this route before the
  // global 32kb parser in api/app.ts; the fixture mirrors that contract.
  app.use(express.json({ limit: "8mb", strict: true }));
  app.use((req, res, next) => {
    const subjectId = req.header("x-test-subject");
    if (subjectId)
      res.locals.auth = {
        subjectId,
        roles:
          subjectId === customer
            ? ["customer"]
            : subjectId === merchant
              ? ["merchant"]
              : subjectId === technician
                ? ["technician"]
                : ["customer"],
      };
    next();
  });
  app.post("/api/v1/bookings/:bookingId/photos", handlers.uploadBookingPhoto);
  app.get("/api/v1/bookings/:bookingId/photos", handlers.listBookingPhotos);
  app.get("/api/v1/bookings/:bookingId/photos/:photoId", handlers.downloadBookingPhoto);
  app.delete("/api/v1/bookings/:bookingId/photos/:photoId", handlers.deleteBookingPhoto);
  return { app, photos, audit };
}

function upload(
  app: express.Express,
  subject: string | null,
  bytes: Buffer,
  extra: Record<string, unknown> = {},
  booking = bookingId,
) {
  const call = request(app).post(`/api/v1/bookings/${booking}/photos`);
  if (subject) call.set("x-test-subject", subject);
  return call.send({ contentBase64: bytes.toString("base64"), ...extra });
}

describe("booking photos", () => {
  let dir: string;
  let storage: PhotoStorage;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "fixhub24-photos-"));
    storage = createLocalPhotoStorage(dir);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("uploads, lists, downloads, and deletes a participant's photo", async () => {
    const { app, audit } = fixture(storage);
    const created = await upload(app, customer, jpegBytes, {
      contentType: "image/jpeg",
      fileName: "../../leak.jpg",
    }).expect(201);
    expect(created.body.item).toMatchObject({
      bookingId,
      uploadedBy: customer,
      contentType: "image/jpeg",
      byteSize: jpegBytes.length,
      // Display name only: path segments are stripped, never used as a path.
      fileName: "leak.jpg",
    });
    expect(created.body.item.downloadPath).toBe(
      `/api/v1/bookings/${bookingId}/photos/${created.body.item.id}`,
    );
    // Bytes landed under <bookingId>/<photoId>.jpg inside the storage root.
    expect(await readdir(path.join(dir, bookingId))).toEqual([`${created.body.item.id}.jpg`]);

    const listed = await request(app)
      .get(`/api/v1/bookings/${bookingId}/photos`)
      .set("x-test-subject", merchant)
      .expect(200);
    expect(listed.body.items).toHaveLength(1);
    expect(listed.body.maxPhotosPerBooking).toBe(MAX_PHOTOS_PER_BOOKING);
    expect(listed.body.maxPhotoBytes).toBe(MAX_PHOTO_BYTES);

    const downloaded = await request(app)
      .get(created.body.item.downloadPath)
      .set("x-test-subject", technician)
      .expect(200)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => callback(null, Buffer.concat(chunks)));
      });
    expect(downloaded.headers["content-type"]).toContain("image/jpeg");
    expect(downloaded.headers["x-content-type-options"]).toBe("nosniff");
    expect(downloaded.headers["cache-control"]).toContain("no-store");
    expect((downloaded.body as Buffer).equals(jpegBytes)).toBe(true);

    await request(app)
      .delete(created.body.item.downloadPath)
      .set("x-test-subject", customer)
      .expect(200);
    expect(await readdir(path.join(dir, bookingId))).toEqual([]);
    await request(app)
      .get(created.body.item.downloadPath)
      .set("x-test-subject", customer)
      .expect(404);
    expect(audit.map((values) => values[3])).toEqual([
      "booking.photo_uploaded",
      "booking.photo_deleted",
    ]);
  });

  it("accepts PNG and WebP by magic bytes, including a data URL payload", async () => {
    const { app } = fixture(storage);
    await upload(app, merchant, pngBytes).expect(201);
    const webp = await request(app)
      .post(`/api/v1/bookings/${bookingId}/photos`)
      .set("x-test-subject", technician)
      .send({ contentBase64: `data:image/webp;base64,${webpBytes.toString("base64")}` })
      .expect(201);
    expect(webp.body.item.contentType).toBe("image/webp");
    expect(detectPhotoType(jpegBytes)).toBe("image/jpeg");
    expect(detectPhotoType(Buffer.from("GIF89a...."))).toBeNull();
    expect(detectPhotoType(Buffer.from([0xff, 0xd8]))).toBeNull();
  });

  it("rejects unsupported bytes, type mismatches, and invalid base64", async () => {
    const { app, photos } = fixture(storage);
    const unsupported = await upload(app, customer, Buffer.from("<html>not a photo</html>")).expect(
      415,
    );
    expect(unsupported.body.error.code).toBe("PHOTO_TYPE_UNSUPPORTED");
    const mismatch = await upload(app, customer, pngBytes, { contentType: "image/jpeg" }).expect(
      400,
    );
    expect(mismatch.body.error.code).toBe("INVALID_INPUT");
    await request(app)
      .post(`/api/v1/bookings/${bookingId}/photos`)
      .set("x-test-subject", customer)
      .send({ contentBase64: "not!!base64" })
      .expect(400);
    await request(app)
      .post(`/api/v1/bookings/${bookingId}/photos`)
      .set("x-test-subject", customer)
      .send({ contentBase64: jpegBytes.toString("base64"), contentType: "image/gif" })
      .expect(400);
    expect(photos.size).toBe(0);
  });

  it("rejects a photo over the size limit with 413", async () => {
    const { app } = fixture(storage);
    const oversized = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff]),
      Buffer.alloc(MAX_PHOTO_BYTES, 1),
    ]);
    const response = await upload(app, customer, oversized).expect(413);
    expect(response.body.error.code).toBe("PHOTO_TOO_LARGE");
  });

  it("enforces the per-booking photo count across participants", async () => {
    const { app } = fixture(storage, { maxPhotosPerBooking: 2 });
    await upload(app, customer, jpegBytes).expect(201);
    await upload(app, merchant, pngBytes).expect(201);
    const third = await upload(app, technician, webpBytes).expect(409);
    expect(third.body.error.code).toBe("PHOTO_LIMIT_REACHED");
  });

  it("hides bookings and photos from non-participants with the same 404", async () => {
    const { app } = fixture(storage);
    const created = await upload(app, customer, jpegBytes).expect(201);
    const photoPath = created.body.item.downloadPath as string;
    for (const [method, url] of [
      ["get", `/api/v1/bookings/${bookingId}/photos`],
      ["get", photoPath],
      ["delete", photoPath],
    ] as const) {
      const response = await request(app)[method](url).set("x-test-subject", stranger).expect(404);
      expect(response.body.error.code).toBe("BOOKING_NOT_FOUND");
    }
    await upload(app, stranger, jpegBytes).expect(404);
    // A missing booking answers identically for a real participant.
    const missing = await upload(app, customer, jpegBytes, {}, missingBooking).expect(404);
    expect(missing.body.error.code).toBe("BOOKING_NOT_FOUND");
    // Unauthenticated is 401 before any of this.
    await upload(app, null, jpegBytes).expect(401);
  });

  it("lets only the uploader delete, and 404s a photo from another booking", async () => {
    const { app } = fixture(storage);
    const created = await upload(app, customer, jpegBytes).expect(201);
    const photoPath = created.body.item.downloadPath as string;
    const notOwned = await request(app)
      .delete(photoPath)
      .set("x-test-subject", merchant)
      .expect(403);
    expect(notOwned.body.error.code).toBe("PHOTO_NOT_OWNED");
    await request(app)
      .get(`/api/v1/bookings/${bookingId}/photos/${missingBooking}`)
      .set("x-test-subject", customer)
      .expect(404);
  });

  it("answers 503 when photo storage is not configured", async () => {
    const { app } = fixture(null);
    const response = await upload(app, customer, jpegBytes).expect(503);
    expect(response.body.error.code).toBe("PHOTO_STORAGE_UNCONFIGURED");
    expect(photoStorageFromEnvironment({})).toBeNull();
    expect(photoStorageFromEnvironment({ [PHOTO_STORAGE_DIR_ENV]: "  " })).toBeNull();
    expect(photoStorageFromEnvironment({ [PHOTO_STORAGE_DIR_ENV]: dir })).not.toBeNull();
  });

  it("local storage refuses keys outside the server-generated shape", async () => {
    await expect(storage.put("../escape.jpg", jpegBytes)).rejects.toThrow(/Invalid photo/);
    await expect(storage.get("../../etc/passwd")).rejects.toThrow(/Invalid photo/);
    await expect(storage.delete("a/b.jpg")).rejects.toThrow(/Invalid photo/);
    const key = `${bookingId}/${customer}.png`;
    await storage.put(key, pngBytes);
    expect((await storage.get(key))?.equals(pngBytes)).toBe(true);
    await storage.delete(key);
    await storage.delete(key); // idempotent
    expect(await storage.get(key)).toBeNull();
  });

  it("migration 016 mirrors the API limits and participant model", async () => {
    const sql = await readFile(
      path.join(process.cwd(), "api/migrations/016_booking_photos.sql"),
      "utf8",
    );
    expect(sql).toContain("CREATE TABLE booking_photo");
    expect(sql).toContain("REFERENCES service_booking(id) ON DELETE CASCADE");
    expect(sql).toContain("byte_size BETWEEN 1 AND 5242880");
    expect(MAX_PHOTO_BYTES).toBe(5242880);
    expect(sql).toContain("'image/jpeg', 'image/png', 'image/webp'");
  });
});

describe("stripPhotoMetadata", () => {
  it("removes JPEG APP1 EXIF but keeps image segments and scan data", () => {
    const app0 = Buffer.concat([Buffer.from([0xff, 0xe0, 0x00, 0x04]), Buffer.from("JF")]);
    const exifPayload = Buffer.from("Exif\0\0GPSDATA");
    const app1 = Buffer.concat([
      Buffer.from([0xff, 0xe1, 0x00, exifPayload.length + 2]),
      exifPayload,
    ]);
    const sos = Buffer.concat([Buffer.from([0xff, 0xda, 0x00, 0x02]), Buffer.from("scandata")]);
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), app0, app1, sos]);
    const clean = stripPhotoMetadata(jpeg, "image/jpeg");
    expect(clean.includes(Buffer.from("GPSDATA"))).toBe(false);
    expect(clean.includes(Buffer.from("scandata"))).toBe(true);
    expect(clean.includes(Buffer.from("JF"))).toBe(true);
  });
  it("removes PNG text/eXIf chunks", () => {
    const chunk = (kind: string, data: string) => {
      const body = Buffer.from(data);
      const head = Buffer.alloc(8);
      head.writeUInt32BE(body.length, 0);
      head.write(kind, 4, "ascii");
      return Buffer.concat([head, body, Buffer.alloc(4)]);
    };
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", "1234567890123"),
      chunk("tEXt", "GPS=secret"),
      chunk("IDAT", "imagedata"),
      chunk("IEND", ""),
    ]);
    const clean = stripPhotoMetadata(png, "image/png");
    expect(clean.includes(Buffer.from("GPS=secret"))).toBe(false);
    expect(clean.includes(Buffer.from("imagedata"))).toBe(true);
  });
  it("removes WebP EXIF chunk and fixes RIFF size", () => {
    const chunk = (kind: string, data: string) => {
      const body = Buffer.from(data);
      const head = Buffer.alloc(8);
      head.write(kind, 0, "ascii");
      head.writeUInt32LE(body.length, 4);
      return Buffer.concat([head, body, body.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
    };
    const body = Buffer.concat([chunk("VP8 ", "imagedata!"), chunk("EXIF", "gpssecret")]);
    const header = Buffer.alloc(12);
    header.write("RIFF", 0, "ascii");
    header.writeUInt32LE(4 + body.length, 4);
    header.write("WEBP", 8, "ascii");
    const clean = stripPhotoMetadata(Buffer.concat([header, body]), "image/webp");
    expect(clean.includes(Buffer.from("gpssecret"))).toBe(false);
    expect(clean.readUInt32LE(4)).toBe(clean.length - 8);
  });
});
