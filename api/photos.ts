import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Request, Response } from "express";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";

import { actorOf, authRequired, invalidInput, notFound, type Actor } from "./actor.js";
import { writeAuditLog } from "./audit.js";
import { inTransaction } from "./database.js";

/**
 * Booking issue photos (migration 016): participants of a booking — its
 * customer, its merchant, and the assigned technician's linked identity —
 * can upload, list, download, and (for their own uploads) delete photos of
 * the issue. Nobody else can see that a booking or photo exists: missing
 * bookings, missing photos, and non-participants all answer the same 404.
 * Admin/support are deliberately NOT participants here; widening access is a
 * product/privacy decision for the wiring change, not a default.
 *
 * Wire with requireSession (any role; participation is checked per booking):
 *   POST   /api/v1/bookings/:bookingId/photos            upload one photo
 *   GET    /api/v1/bookings/:bookingId/photos            list photo metadata
 *   GET    /api/v1/bookings/:bookingId/photos/:photoId   download the image
 *   DELETE /api/v1/bookings/:bookingId/photos/:photoId   delete own photo
 *
 * Uploads are base64 in a JSON body ({ contentBase64, contentType?,
 * fileName? }) so no multipart dependency is needed. IMPORTANT for wiring:
 * api/app.ts currently parses JSON with express.json({ limit: "32kb" })
 * globally, which rejects every real photo with 413 before a handler runs.
 * The upload route needs its own parser mounted BEFORE that global one (a
 * route-level parser after it never sees the body), e.g.
 *   app.post("/api/v1/bookings/:bookingId/photos",
 *     express.json({ limit: "8mb", strict: true }), requireSession, upload);
 * 8mb covers a 5 MiB photo base64-encoded (~6.7 MiB) plus JSON overhead.
 * A stricter per-route rate limit than the global API limiter is advisable.
 *
 * Storage: bytes live behind the PhotoStorage interface, never in
 * PostgreSQL and never under a client-chosen name. The local implementation
 * writes to the directory named by FIXHUB24_PHOTO_STORAGE_DIR; when that is
 * unset, photoStorageFromEnvironment returns null and every handler answers
 * 503 PHOTO_STORAGE_UNCONFIGURED instead of guessing a directory. Point the
 * variable at a private directory outside the web root, on backed-up disk.
 */

export const PHOTO_STORAGE_DIR_ENV = "FIXHUB24_PHOTO_STORAGE_DIR";
/** 5 MiB per photo, mirrored by the booking_photo.byte_size CHECK. */
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
/** Total photos per booking across all participants. */
export const MAX_PHOTOS_PER_BOOKING = 10;

export type PhotoContentType = "image/jpeg" | "image/png" | "image/webp";

const EXTENSION_BY_TYPE: Record<PhotoContentType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * Storage for photo bytes. Keys are always server-generated
 * ("<bookingId>/<photoId>.<ext>"); implementations must still refuse any
 * key outside that shape rather than trusting callers.
 */
export interface PhotoStorage {
  put(key: string, bytes: Buffer): Promise<void>;
  /** The stored bytes, or null when no object exists for the key. */
  get(key: string): Promise<Buffer | null>;
  /** Idempotent: deleting a missing key is a successful no-op. */
  delete(key: string): Promise<void>;
}

const STORAGE_KEY_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

/**
 * Local-filesystem PhotoStorage rooted at one directory. Files are written
 * to a temporary name in the same directory and renamed into place, so a
 * crash mid-upload never leaves a truncated photo under its final key.
 * Directories are 0700 and files 0600: booking photos can show a customer's
 * home, so other local users must not read them.
 */
export function createLocalPhotoStorage(rootDir: string): PhotoStorage {
  const root = path.resolve(rootDir);

  function filePathFor(key: string): string {
    if (!STORAGE_KEY_PATTERN.test(key)) throw new Error(`Invalid photo storage key: ${key}`);
    const resolved = path.resolve(root, key);
    // Belt and braces on top of the key pattern: the file must stay under root.
    if (!resolved.startsWith(root + path.sep))
      throw new Error(`Photo storage key escapes storage root: ${key}`);
    return resolved;
  }

  return {
    async put(key, bytes) {
      const destination = filePathFor(key);
      await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
      const temporary = `${destination}.${randomUUID()}.tmp`;
      try {
        await writeFile(temporary, bytes, { mode: 0o600, flag: "wx" });
        await rename(temporary, destination);
      } catch (error) {
        await rm(temporary, { force: true }).catch(() => undefined);
        throw error;
      }
    },
    async get(key) {
      try {
        return await readFile(filePathFor(key));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },
    async delete(key) {
      await rm(filePathFor(key), { force: true });
    },
  };
}

/**
 * The configured photo storage, or null when FIXHUB24_PHOTO_STORAGE_DIR is
 * unset/blank. There is deliberately no default directory: silently writing
 * customer photos into the working tree (or a tmp dir a restart wipes) is
 * worse than the honest 503 the handlers return for null storage.
 */
export function photoStorageFromEnvironment(
  environment: NodeJS.ProcessEnv = process.env,
): PhotoStorage | null {
  const dir = environment[PHOTO_STORAGE_DIR_ENV]?.trim();
  return dir ? createLocalPhotoStorage(dir) : null;
}

/**
 * Detect the real image type from magic bytes. The declared content type
 * and file name are never trusted: a renamed executable or an HTML file
 * with an image extension is rejected here.
 */
export function detectPhotoType(bytes: Buffer): PhotoContentType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return "image/jpeg";
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  )
    return "image/png";
  if (
    bytes.length >= 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  )
    return "image/webp";
  return null;
}

/**
 * Strip embedded metadata (EXIF GPS/device, XMP, text chunks) before
 * storage: home-issue photos routinely carry GPS coordinates and every
 * booking participant can download the stored file. JPEG APP1/COM segments,
 * PNG eXIf/tEXt/iTXt/zTXt chunks and WebP EXIF/XMP chunks are removed;
 * image data is untouched.
 *
 * Fail closed: a malformed container throws instead of returning the
 * original bytes. Returning unparsed bytes could store exactly the GPS
 * metadata this function exists to remove, hidden behind a truncated or
 * inconsistent segment/chunk header. The upload handler turns the throw
 * into a 400 and stores nothing.
 */
export class MalformedPhotoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MalformedPhotoError";
  }
}

export function stripPhotoMetadata(bytes: Buffer, type: PhotoContentType): Buffer {
  if (type === "image/jpeg") {
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8)
      throw new MalformedPhotoError("JPEG does not start with SOI");
    const parts: Buffer[] = [bytes.subarray(0, 2)];
    let offset = 2;
    for (;;) {
      if (offset + 2 > bytes.length || bytes[offset] !== 0xff)
        throw new MalformedPhotoError("JPEG segment header is truncated or misaligned");
      const marker = bytes[offset + 1];
      // SOS: entropy-coded scan data follows verbatim to end of file.
      // Metadata segments live before SOS, so nothing after it is parsed.
      if (marker === 0xda) {
        if (offset + 4 > bytes.length)
          throw new MalformedPhotoError("JPEG SOS segment is truncated");
        const sosLength = bytes.readUInt16BE(offset + 2);
        if (sosLength < 2 || offset + 2 + sosLength > bytes.length)
          throw new MalformedPhotoError("JPEG SOS segment length is invalid");
        parts.push(bytes.subarray(offset));
        return Buffer.concat(parts);
      }
      // Standalone markers (TEM, RSTn, SOI) carry no length; EOI before any
      // scan data means there is no image. Padding 0xFF bytes are skipped
      // by real encoders only inside scan data, never between segments.
      if (marker === 0xd9) throw new MalformedPhotoError("JPEG ends before any scan data");
      if (marker === 0x00 || marker === 0xff || marker === 0xd8)
        throw new MalformedPhotoError("JPEG segment marker is invalid");
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        parts.push(bytes.subarray(offset, offset + 2));
        offset += 2;
        continue;
      }
      if (offset + 4 > bytes.length)
        throw new MalformedPhotoError("JPEG segment length is truncated");
      const length = bytes.readUInt16BE(offset + 2);
      if (length < 2 || offset + 2 + length > bytes.length)
        throw new MalformedPhotoError("JPEG segment length overruns the file");
      if (marker !== 0xe1 && marker !== 0xfe)
        parts.push(bytes.subarray(offset, offset + 2 + length));
      offset += 2 + length;
    }
  }
  if (type === "image/png") {
    if (bytes.length < 8) throw new MalformedPhotoError("PNG signature is truncated");
    const drop = new Set(["eXIf", "tEXt", "iTXt", "zTXt"]);
    const parts: Buffer[] = [bytes.subarray(0, 8)];
    let offset = 8;
    let seenIhdr = false;
    let seenIdat = false;
    for (;;) {
      if (offset + 12 > bytes.length)
        throw new MalformedPhotoError("PNG chunk header is truncated or IEND is missing");
      const length = bytes.readUInt32BE(offset);
      const kind = bytes.toString("ascii", offset + 4, offset + 8);
      if (!/^[A-Za-z]{4}$/.test(kind)) throw new MalformedPhotoError("PNG chunk type is invalid");
      if (offset + 12 + length > bytes.length)
        throw new MalformedPhotoError("PNG chunk length overruns the file");
      if (!seenIhdr && kind !== "IHDR")
        throw new MalformedPhotoError("PNG first chunk is not IHDR");
      if (kind === "IHDR") {
        if (seenIhdr) throw new MalformedPhotoError("PNG has duplicate IHDR");
        seenIhdr = true;
      }
      if (kind === "IDAT") seenIdat = true;
      if (!drop.has(kind)) parts.push(bytes.subarray(offset, offset + 12 + length));
      offset += 12 + length;
      if (kind === "IEND") {
        if (!seenIdat) throw new MalformedPhotoError("PNG has no image data");
        if (offset !== bytes.length)
          throw new MalformedPhotoError("PNG has trailing bytes after IEND");
        return Buffer.concat(parts);
      }
    }
  }
  // WebP: RIFF chunks, drop EXIF/XMP, fix RIFF size and VP8X feature flags.
  if (bytes.length < 12) throw new MalformedPhotoError("WebP header is truncated");
  const riffSize = bytes.readUInt32LE(4);
  if (riffSize !== bytes.length - 8)
    throw new MalformedPhotoError("WebP RIFF size does not match the file length");
  const parts: Buffer[] = [];
  let offset = 12;
  let seenImage = false;
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length) throw new MalformedPhotoError("WebP chunk header is truncated");
    const kind = bytes.toString("ascii", offset, offset + 4);
    const length = bytes.readUInt32LE(offset + 4);
    const total = 8 + length + (length % 2);
    if (offset + total > bytes.length)
      throw new MalformedPhotoError("WebP chunk length overruns the file");
    if (kind === "VP8 " || kind === "VP8L" || kind === "VP8X" || kind === "ANMF") seenImage = true;
    if (kind !== "EXIF" && kind !== "XMP ") {
      if (kind === "VP8X" && length >= 1) {
        // Clear the EXIF (0x08) and XMP (0x04) feature bits so the header
        // does not claim metadata chunks that were just removed.
        const chunk = Buffer.from(bytes.subarray(offset, offset + total));
        chunk[8] &= ~0x0c;
        parts.push(chunk);
      } else {
        parts.push(bytes.subarray(offset, offset + total));
      }
    }
    offset += total;
  }
  if (!seenImage) throw new MalformedPhotoError("WebP has no image chunk");
  const body = Buffer.concat(parts);
  const header = Buffer.from(bytes.subarray(0, 12));
  header.writeUInt32LE(4 + body.length, 4);
  return Buffer.concat([header, body]);
}

const idInput = z.string().uuid();
const uploadInput = z
  .object({
    // A 5 MiB photo is ~6.99M base64 characters; cap a little above that so
    // an oversized body is rejected before decoding allocates the buffer.
    contentBase64: z.string().min(4).max(7_200_000),
    contentType: z.enum(["image/jpeg", "image/png", "image/webp"]).optional(),
    fileName: z.string().max(255).optional(),
  })
  .strict();

const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Decode a base64 payload strictly. Buffer.from(..., "base64") silently
 * ignores invalid characters, so the alphabet, padding, and length are
 * checked first, and the decoded bytes must re-encode to the same payload
 * (modulo padding) — anything else is not the photo the client meant.
 * An optional data: URL prefix is accepted and its declared type returned
 * for the same mismatch check as an explicit contentType.
 */
function decodeBase64Photo(input: string): { bytes: Buffer; declaredType?: string } | null {
  let payload = input.trim();
  let declaredType: string | undefined;
  const dataUrl = /^data:([^;,]+);base64,(.*)$/s.exec(payload);
  if (dataUrl) {
    declaredType = dataUrl[1].trim().toLowerCase();
    payload = dataUrl[2].trim();
  }
  if (!payload || payload.length % 4 !== 0 || !BASE64_PATTERN.test(payload)) return null;
  const bytes = Buffer.from(payload, "base64");
  if (bytes.length === 0) return null;
  if (bytes.toString("base64").replace(/=+$/, "") !== payload.replace(/=+$/, "")) return null;
  return { bytes, declaredType };
}

/** Display-only file name: basename, no control characters, max 120 chars. */
function sanitizedFileName(fileName: string | undefined): string | null {
  if (!fileName) return null;
  const base = fileName.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 120)
    .trim();
  return cleaned || null;
}

type BookingParticipantRow = {
  id: string;
  customer_id: string;
  merchant_id: string | null;
  technician_subject_id: string | null;
};

type PhotoRow = {
  id: string;
  booking_id: string;
  uploaded_by: string;
  storage_key: string;
  content_type: PhotoContentType;
  byte_size: number;
  original_filename: string | null;
  created_at: Date | string;
};

type ParticipantRole = "customer" | "merchant" | "technician";

function participantRoleOf(booking: BookingParticipantRow, actor: Actor): ParticipantRole | null {
  // The session role must match the participant slot, as in booking chat:
  // holding a different role for the same identity is not participation.
  if (booking.customer_id === actor.subjectId && actor.roles.includes("customer"))
    return "customer";
  if (
    booking.merchant_id !== null &&
    booking.merchant_id === actor.subjectId &&
    actor.roles.includes("merchant")
  )
    return "merchant";
  if (
    booking.technician_subject_id !== null &&
    booking.technician_subject_id === actor.subjectId &&
    actor.roles.includes("technician")
  )
    return "technician";
  return null;
}

function bookingNotFound(response: Response) {
  return notFound(response, "BOOKING_NOT_FOUND", "That booking is not available.");
}

function photoNotFound(response: Response) {
  return notFound(response, "PHOTO_NOT_FOUND", "That photo is not available.");
}

function storageUnconfigured(response: Response) {
  return response.status(503).json({
    error: {
      code: "PHOTO_STORAGE_UNCONFIGURED",
      message: "Photo uploads are not available right now.",
    },
  });
}

function photoView(row: PhotoRow) {
  return {
    id: row.id,
    bookingId: row.booking_id,
    uploadedBy: row.uploaded_by,
    contentType: row.content_type,
    byteSize: Number(row.byte_size),
    fileName: row.original_filename,
    createdAt: row.created_at,
    downloadPath: `/api/v1/bookings/${row.booking_id}/photos/${row.id}`,
  };
}

export type BookingPhotoOptions = {
  maxPhotosPerBooking?: number;
  maxPhotoBytes?: number;
};

export function createBookingPhotoHandlers(
  pool: Pick<Pool, "connect">,
  storage: PhotoStorage | null,
  options: BookingPhotoOptions = {},
) {
  const maxPhotosPerBooking = options.maxPhotosPerBooking ?? MAX_PHOTOS_PER_BOOKING;
  const maxPhotoBytes = options.maxPhotoBytes ?? MAX_PHOTO_BYTES;

  /**
   * Load the booking and the caller's participant role, or null when the
   * booking does not exist OR the caller is not a participant — callers
   * answer both with the same 404 so bookings cannot be enumerated.
   * `lock` takes the booking row lock (upload/delete) so the per-booking
   * count check and the insert/delete are serialized per booking.
   */
  async function participantBooking(
    client: PoolClient,
    bookingId: string,
    actor: Actor,
    lock: boolean,
  ): Promise<{ booking: BookingParticipantRow; role: ParticipantRole } | null> {
    const result = await client.query<BookingParticipantRow>(
      `SELECT b.id, b.customer_id, b.merchant_id, t.subject_id AS technician_subject_id
       FROM service_booking b
       LEFT JOIN technician_profile t ON t.id = b.technician_id AND t.active = true
       WHERE b.id = $1${lock ? " FOR UPDATE OF b" : ""}`,
      [bookingId],
    );
    const booking = result.rows[0];
    if (!booking) return null;
    const role = participantRoleOf(booking, actor);
    return role ? { booking, role } : null;
  }

  async function uploadBookingPhoto(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    if (!storage) return storageUnconfigured(response);
    const bookingId = idInput.safeParse(request.params.bookingId ?? request.params.id);
    if (!bookingId.success) return invalidInput(response);
    const parsed = uploadInput.safeParse(request.body);
    if (!parsed.success) return invalidInput(response);

    const decoded = decodeBase64Photo(parsed.data.contentBase64);
    if (!decoded)
      return invalidInput(response, "The photo data could not be read. Please try again.");
    if (decoded.bytes.length > maxPhotoBytes)
      return response.status(413).json({
        error: {
          code: "PHOTO_TOO_LARGE",
          message: `Each photo must be ${Math.floor(maxPhotoBytes / (1024 * 1024))} MB or smaller.`,
        },
      });
    const detectedType = detectPhotoType(decoded.bytes);
    if (!detectedType)
      return response.status(415).json({
        error: {
          code: "PHOTO_TYPE_UNSUPPORTED",
          message: "Only JPEG, PNG, or WebP photos are supported.",
        },
      });
    const declaredType = parsed.data.contentType ?? decoded.declaredType;
    if (declaredType && declaredType !== detectedType)
      return invalidInput(response, "The photo type does not match the uploaded file.");

    let cleanBytes: Buffer;
    try {
      cleanBytes = stripPhotoMetadata(decoded.bytes, detectedType);
    } catch (error) {
      if (error instanceof MalformedPhotoError)
        return invalidInput(response, "The photo data could not be read. Please try again.");
      throw error;
    }
    const photoId = randomUUID();
    const storageKey = `${bookingId.data}/${photoId}.${EXTENSION_BY_TYPE[detectedType]}`;
    const sha256 = createHash("sha256").update(cleanBytes).digest("hex");
    const fileName = sanitizedFileName(parsed.data.fileName);

    type UploadResult =
      { status: 201; photo: PhotoRow } | { status: 403 } | { status: 404 } | { status: 409 };
    let stored = false;
    let result: UploadResult;
    try {
      result = await inTransaction(pool, async (client): Promise<UploadResult> => {
        const participant = await participantBooking(client, bookingId.data, actor, true);
        if (!participant) return { status: 404 };
        // Serialize against account deletion, as favourites/support do: no
        // new private records for an identity that is no longer active.
        const identity = await client.query<{ status: string }>(
          "SELECT status FROM identity_subject WHERE id = $1 FOR SHARE",
          [actor.subjectId],
        );
        if (identity.rows[0]?.status !== "active") return { status: 403 };
        const count = await client.query<{ count: number | string }>(
          "SELECT count(*)::int AS count FROM booking_photo WHERE booking_id = $1",
          [bookingId.data],
        );
        if (Number(count.rows[0]?.count ?? 0) >= maxPhotosPerBooking) return { status: 409 };
        // Bytes first, row second, both inside the booking row lock: if the
        // insert or commit fails, the catch below removes the file, so a
        // stored file without a row never survives a failed upload.
        await storage.put(storageKey, cleanBytes);
        stored = true;
        const inserted = await client.query<PhotoRow>(
          `INSERT INTO booking_photo
             (id, booking_id, uploaded_by, storage_key, content_type, byte_size, sha256, original_filename)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id, booking_id, uploaded_by, storage_key, content_type, byte_size, original_filename, created_at`,
          [
            photoId,
            bookingId.data,
            actor.subjectId,
            storageKey,
            detectedType,
            cleanBytes.length,
            sha256,
            fileName,
          ],
        );
        await writeAuditLog(client, {
          actorId: actor.subjectId,
          actorRole: participant.role,
          action: "booking.photo_uploaded",
          entityType: "booking_photo",
          entityId: photoId,
          metadata: {
            bookingId: bookingId.data,
            contentType: detectedType,
            byteSize: cleanBytes.length,
          },
        });
        return { status: 201, photo: inserted.rows[0] };
      });
    } catch (error) {
      if (stored)
        await storage
          .delete(storageKey)
          .catch(() => console.warn("photo storage cleanup failed", { storageKey }));
      throw error;
    }
    if (result.status !== 201 && stored)
      await storage
        .delete(storageKey)
        .catch(() => console.warn("photo storage cleanup failed", { storageKey }));

    response.setHeader("Cache-Control", "no-store");
    if (result.status === 404) return bookingNotFound(response);
    if (result.status === 403)
      return response.status(403).json({
        error: { code: "ACCOUNT_UNAVAILABLE", message: "This account cannot upload photos." },
      });
    if (result.status === 409)
      return response.status(409).json({
        error: {
          code: "PHOTO_LIMIT_REACHED",
          message: `A booking can have at most ${maxPhotosPerBooking} photos. Delete one to add another.`,
        },
      });
    return response.status(201).json({ item: photoView(result.photo) });
  }

  async function listBookingPhotos(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    if (!storage) return storageUnconfigured(response);
    const bookingId = idInput.safeParse(request.params.bookingId ?? request.params.id);
    if (!bookingId.success) return invalidInput(response);
    const client = await pool.connect();
    try {
      const participant = await participantBooking(client, bookingId.data, actor, false);
      if (!participant) return bookingNotFound(response);
      const result = await client.query<PhotoRow>(
        `SELECT id, booking_id, uploaded_by, storage_key, content_type, byte_size, original_filename, created_at
         FROM booking_photo
         WHERE booking_id = $1
         ORDER BY created_at ASC, id ASC`,
        [bookingId.data],
      );
      response.setHeader("Cache-Control", "no-store");
      return response.status(200).json({
        items: result.rows.map(photoView),
        maxPhotosPerBooking,
        maxPhotoBytes,
      });
    } finally {
      client.release();
    }
  }

  async function downloadBookingPhoto(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    if (!storage) return storageUnconfigured(response);
    const bookingId = idInput.safeParse(request.params.bookingId ?? request.params.id);
    const photoId = idInput.safeParse(request.params.photoId);
    if (!bookingId.success || !photoId.success) return invalidInput(response);
    const client = await pool.connect();
    let photo: PhotoRow | undefined;
    try {
      const participant = await participantBooking(client, bookingId.data, actor, false);
      if (!participant) return bookingNotFound(response);
      const result = await client.query<PhotoRow>(
        `SELECT id, booking_id, uploaded_by, storage_key, content_type, byte_size, original_filename, created_at
         FROM booking_photo
         WHERE id = $1 AND booking_id = $2`,
        [photoId.data, bookingId.data],
      );
      photo = result.rows[0];
    } finally {
      client.release();
    }
    if (!photo) return photoNotFound(response);
    const bytes = await storage.get(photo.storage_key);
    // A row whose file is gone (manual cleanup, lost disk) is reported the
    // same as a missing photo; the metadata list is the place to notice it.
    if (!bytes) return photoNotFound(response);
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("Content-Type", photo.content_type);
    response.setHeader("Content-Length", String(bytes.length));
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader(
      "Content-Disposition",
      `inline; filename="booking-photo-${photo.id}.${EXTENSION_BY_TYPE[photo.content_type]}"`,
    );
    return response.status(200).send(bytes);
  }

  async function deleteBookingPhoto(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    if (!storage) return storageUnconfigured(response);
    const bookingId = idInput.safeParse(request.params.bookingId ?? request.params.id);
    const photoId = idInput.safeParse(request.params.photoId);
    if (!bookingId.success || !photoId.success) return invalidInput(response);

    type DeleteResult =
      | { status: 200; storageKey: string }
      | { status: 403 }
      | { status: 404; scope: "booking" | "photo" };
    const result = await inTransaction(pool, async (client): Promise<DeleteResult> => {
      const participant = await participantBooking(client, bookingId.data, actor, true);
      if (!participant) return { status: 404, scope: "booking" };
      const existing = await client.query<PhotoRow>(
        `SELECT id, booking_id, uploaded_by, storage_key, content_type, byte_size, original_filename, created_at
         FROM booking_photo
         WHERE id = $1 AND booking_id = $2
         FOR UPDATE`,
        [photoId.data, bookingId.data],
      );
      const photo = existing.rows[0];
      if (!photo) return { status: 404, scope: "photo" };
      // Participants can see each other's photos, so "not yours" is honest
      // here (403) rather than a pretend 404 — but only the uploader deletes.
      if (photo.uploaded_by !== actor.subjectId) return { status: 403 };
      await client.query("DELETE FROM booking_photo WHERE id = $1", [photoId.data]);
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: participant.role,
        action: "booking.photo_deleted",
        entityType: "booking_photo",
        entityId: photoId.data,
        metadata: { bookingId: bookingId.data },
      });
      return { status: 200, storageKey: photo.storage_key };
    });

    response.setHeader("Cache-Control", "no-store");
    if (result.status === 404)
      return result.scope === "booking" ? bookingNotFound(response) : photoNotFound(response);
    if (result.status === 403)
      return response.status(403).json({
        error: {
          code: "PHOTO_NOT_OWNED",
          message: "Only the person who uploaded a photo can delete it.",
        },
      });
    // Row first, file second: if file removal fails the photo is already
    // unreachable through the API and the orphan is a storage sweep's job,
    // never a visible photo whose bytes vanished underneath it.
    await storage
      .delete(result.storageKey)
      .catch(() => console.warn("photo storage cleanup failed", { storageKey: result.storageKey }));
    return response
      .status(200)
      .json({ item: { id: photoId.data, bookingId: bookingId.data, deleted: true } });
  }

  return {
    uploadBookingPhoto,
    listBookingPhotos,
    downloadBookingPhoto,
    deleteBookingPhoto,
  };
}
