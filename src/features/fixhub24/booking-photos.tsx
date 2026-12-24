import { useEffect, useId, useRef, useState } from "react";
import { ImagePlus, LoaderCircle, Trash2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ApiError, apiRequest } from "./api-client";

/**
 * Booking issue photos: list, preview, upload, and delete-own for one
 * booking, against the participant-only API in api/photos.ts
 * (POST/GET/DELETE /api/v1/bookings/:bookingId/photos[/:photoId]).
 *
 * Copy is inline EN/TE on purpose: this component is not wired into a route
 * yet, and locales.ts is owned by the wiring change. When it is wired,
 * pass the app locale and the signed-in subject id (delete is only offered
 * on the viewer's own uploads; the API enforces the same rule).
 *
 * Uploads send base64 JSON, matching the API; files are validated here for
 * a fast, localised error and again on the server from the actual bytes.
 */

export type BookingPhoto = {
  id: string;
  bookingId: string;
  uploadedBy: string;
  contentType: "image/jpeg" | "image/png" | "image/webp";
  byteSize: number;
  fileName: string | null;
  createdAt: string;
  downloadPath: string;
};

type PhotoListResponse = {
  items: BookingPhoto[];
  maxPhotosPerBooking: number;
  maxPhotoBytes: number;
};

export const BOOKING_PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";
const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const DEFAULT_MAX_PHOTOS = 10;
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;

const copy = {
  "en-IN": {
    title: "Issue photos",
    hint: (maxPhotos: number, maxMb: number) =>
      `Add up to ${maxPhotos} photos of the issue so the provider can prepare. JPEG, PNG, or WebP, ${maxMb} MB each. Only people on this booking can see them.`,
    choose: "Choose photos",
    upload: "Upload photos",
    uploading: (done: number, total: number) => `Uploading photo ${done} of ${total}…`,
    uploaded: (count: number) => (count === 1 ? "Photo uploaded." : `${count} photos uploaded.`),
    loading: "Loading photos…",
    empty: "No photos yet.",
    loadFailed: "Photos could not be loaded. Please try again.",
    retry: "Try again",
    removePending: (name: string) => `Remove ${name} before uploading`,
    deleteOwn: (name: string) => `Delete ${name}`,
    deleting: "Deleting…",
    deleted: "Photo deleted.",
    deleteFailed: "That photo could not be deleted. Please try again.",
    photoAlt: (name: string) => `Booking issue photo: ${name}`,
    unnamed: "photo",
    tooLarge: (name: string, maxMb: number) => `${name} is larger than ${maxMb} MB.`,
    unsupported: (name: string) => `${name} is not a JPEG, PNG, or WebP photo.`,
    limitReached: (maxPhotos: number) =>
      `A booking can have at most ${maxPhotos} photos. Delete one to add another.`,
    uploadFailed: "A photo could not be uploaded. Please try again.",
    storageUnavailable: "Photo uploads are not available right now.",
    count: (used: number, maxPhotos: number) => `${used} of ${maxPhotos} photos`,
  },
  "te-IN": {
    title: "సమస్య ఫోటోలు",
    hint: (maxPhotos: number, maxMb: number) =>
      `సేవా ప్రదాత సిద్ధం కావడానికి సమస్య ఫోటోలు గరిష్టంగా ${maxPhotos} జోడించండి. JPEG, PNG లేదా WebP, ఒక్కోటి ${maxMb} MB. ఈ బుకింగ్‌లో ఉన్నవారు మాత్రమే వీటిని చూడగలరు.`,
    choose: "ఫోటోలు ఎంచుకోండి",
    upload: "ఫోటోలు అప్‌లోడ్ చేయండి",
    uploading: (done: number, total: number) => `${total}లో ${done}వ ఫోటో అప్‌లోడ్ అవుతోంది…`,
    uploaded: (count: number) => (count === 1 ? "ఫోటో అప్‌లోడ్ అయింది." : `${count} ఫోటోలు అప్‌లోడ్ అయ్యాయి.`),
    loading: "ఫోటోలు లోడ్ అవుతున్నాయి…",
    empty: "ఇంకా ఫోటోలు లేవు.",
    loadFailed: "ఫోటోలు లోడ్ కాలేదు. దయచేసి మళ్లీ ప్రయత్నించండి.",
    retry: "మళ్లీ ప్రయత్నించండి",
    removePending: (name: string) => `అప్‌లోడ్‌కు ముందు ${name} తీసివేయండి`,
    deleteOwn: (name: string) => `${name} తొలగించండి`,
    deleting: "తొలగిస్తోంది…",
    deleted: "ఫోటో తొలగించబడింది.",
    deleteFailed: "ఆ ఫోటో తొలగించలేకపోయాము. దయచేసి మళ్లీ ప్రయత్నించండి.",
    photoAlt: (name: string) => `బుకింగ్ సమస్య ఫోటో: ${name}`,
    unnamed: "ఫోటో",
    tooLarge: (name: string, maxMb: number) => `${name} ${maxMb} MB కంటే పెద్దది.`,
    unsupported: (name: string) => `${name} JPEG, PNG లేదా WebP ఫోటో కాదు.`,
    limitReached: (maxPhotos: number) =>
      `ఒక బుకింగ్‌కు గరిష్టంగా ${maxPhotos} ఫోటోలు మాత్రమే. మరొకటి జోడించడానికి ఒకటి తొలగించండి.`,
    uploadFailed: "ఒక ఫోటో అప్‌లోడ్ కాలేదు. దయచేసి మళ్లీ ప్రయత్నించండి.",
    storageUnavailable: "ఫోటో అప్‌లోడ్‌లు ప్రస్తుతం అందుబాటులో లేవు.",
    count: (used: number, maxPhotos: number) => `${maxPhotos}లో ${used} ఫోటోలు`,
  },
} as const;

export type BookingPhotosLocale = keyof typeof copy;

type PendingPhoto = { key: string; file: File; previewUrl: string };

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the photo."));
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.readAsDataURL(file);
  });
}

export function BookingPhotos({
  bookingId,
  locale = "en-IN",
  currentSubjectId,
  onChanged,
  contextLabel,
}: {
  bookingId: string;
  locale?: BookingPhotosLocale;
  /** Distinguishes repeated photo panels on job-list pages for SR users. */
  contextLabel?: string;
  /** Signed-in subject; delete is offered only on this viewer's uploads. */
  currentSubjectId?: string;
  onChanged?: (photos: BookingPhoto[]) => void;
}) {
  const t = copy[locale] ?? copy["en-IN"];
  const named = (label: string) => (contextLabel ? `${label}: ${contextLabel}` : label);
  const inputId = useId();
  const hintId = useId();
  const [photos, setPhotos] = useState<BookingPhoto[]>([]);
  const [maxPhotos, setMaxPhotos] = useState(DEFAULT_MAX_PHOTOS);
  const [maxBytes, setMaxBytes] = useState(DEFAULT_MAX_BYTES);
  const [pending, setPending] = useState<PendingPhoto[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(
    null,
  );
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const pendingRef = useRef<PendingPhoto[]>([]);
  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);

  const maxMb = Math.max(1, Math.floor(maxBytes / (1024 * 1024)));
  const busy = uploadProgress !== null || deletingId !== null;
  const remaining = Math.max(0, maxPhotos - photos.length - pending.length);

  const [reloadNonce, setReloadNonce] = useState(0);
  const loadKey = `${bookingId}:${locale}#${reloadNonce}`;
  const loading = loadedKey !== loadKey && loadError === null;
  // Latest copy/callback via refs: the load effect re-runs on
  // booking/locale/nonce (loadKey) only, never because a parent passed a
  // new onChanged identity, and never reads a stale closure.
  const loadFailedRef = useRef(t.loadFailed);
  const onChangedRef = useRef(onChanged);
  useEffect(() => {
    loadFailedRef.current = t.loadFailed;
    onChangedRef.current = onChanged;
  }, [t.loadFailed, onChanged]);
  useEffect(() => {
    let active = true;
    apiRequest<PhotoListResponse>(`/api/v1/bookings/${encodeURIComponent(bookingId)}/photos`)
      .then((result) => {
        if (!active) return;
        const items = Array.isArray(result.items) ? result.items : [];
        setPhotos(items);
        setMaxPhotos(result.maxPhotosPerBooking || DEFAULT_MAX_PHOTOS);
        setMaxBytes(result.maxPhotoBytes || DEFAULT_MAX_BYTES);
        setLoadError(null);
        setLoadedKey(loadKey);
        onChangedRef.current?.(items);
      })
      .catch(() => {
        if (!active) return;
        setLoadError(loadFailedRef.current);
        setLoadedKey(loadKey);
      });
    return () => {
      active = false;
    };
  }, [bookingId, loadKey]);

  // Preview object URLs must not outlive the component.
  useEffect(
    () => () => {
      for (const item of pendingRef.current) URL.revokeObjectURL(item.previewUrl);
    },
    [],
  );

  function chooseFiles(files: FileList | null) {
    if (!files?.length) return;
    const nextErrors: string[] = [];
    const accepted: PendingPhoto[] = [];
    let slots = remaining;
    for (const file of Array.from(files)) {
      if (!ACCEPTED_TYPES.has(file.type)) {
        nextErrors.push(t.unsupported(file.name));
      } else if (file.size > maxBytes) {
        nextErrors.push(t.tooLarge(file.name, maxMb));
      } else if (slots <= 0) {
        nextErrors.push(t.limitReached(maxPhotos));
        break;
      } else {
        slots -= 1;
        accepted.push({
          key: `${file.name}-${file.size}-${file.lastModified}-${Math.random()}`,
          file,
          previewUrl: URL.createObjectURL(file),
        });
      }
    }
    setErrors(nextErrors);
    setStatus(null);
    if (accepted.length) setPending((current) => [...current, ...accepted]);
  }

  function removePending(key: string) {
    setPending((current) => {
      const removed = current.find((item) => item.key === key);
      if (removed) URL.revokeObjectURL(removed.previewUrl);
      return current.filter((item) => item.key !== key);
    });
  }

  async function uploadPending() {
    if (!pending.length || busy) return;
    const queue = pending;
    setErrors([]);
    setStatus(null);
    let uploaded = 0;
    const failures: string[] = [];
    for (const [index, item] of queue.entries()) {
      setUploadProgress({ done: index + 1, total: queue.length });
      try {
        const contentBase64 = await fileToBase64(item.file);
        const result = await apiRequest<{ item: BookingPhoto }>(
          `/api/v1/bookings/${encodeURIComponent(bookingId)}/photos`,
          {
            method: "POST",
            body: JSON.stringify({
              contentBase64,
              contentType: item.file.type,
              fileName: item.file.name,
            }),
          },
        );
        uploaded += 1;
        URL.revokeObjectURL(item.previewUrl);
        setPending((current) => current.filter((entry) => entry.key !== item.key));
        setPhotos((current) => {
          const next = [...current, result.item];
          onChanged?.(next);
          return next;
        });
      } catch (error) {
        failures.push(
          error instanceof ApiError && error.code === "PHOTO_LIMIT_REACHED"
            ? t.limitReached(maxPhotos)
            : error instanceof ApiError && error.code === "PHOTO_TOO_LARGE"
              ? t.tooLarge(item.file.name, maxMb)
              : error instanceof ApiError && error.code === "PHOTO_STORAGE_UNCONFIGURED"
                ? t.storageUnavailable
                : t.uploadFailed,
        );
      }
    }
    setUploadProgress(null);
    setErrors(failures);
    if (uploaded > 0) setStatus(t.uploaded(uploaded));
  }

  async function deletePhoto(photo: BookingPhoto) {
    if (busy) return;
    setDeletingId(photo.id);
    setErrors([]);
    setStatus(null);
    try {
      await apiRequest(photo.downloadPath, { method: "DELETE" });
      setPhotos((current) => {
        const next = current.filter((entry) => entry.id !== photo.id);
        onChanged?.(next);
        return next;
      });
      setStatus(t.deleted);
    } catch {
      setErrors([t.deleteFailed]);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section
      aria-labelledby={contextLabel ? undefined : `${inputId}-title`}
      aria-label={contextLabel ? named(t.title) : undefined}
      className="summary-panel space-y-4"
    >
      <div className="space-y-1">
        <h2 id={`${inputId}-title`} className="text-lg font-semibold">
          {t.title}
        </h2>
        <p id={hintId} className="text-sm text-muted-foreground">
          {t.hint(maxPhotos, maxMb)}
        </p>
        <p className="text-sm text-muted-foreground">{t.count(photos.length, maxPhotos)}</p>
      </div>

      {loading ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
          {t.loading}
        </p>
      ) : loadError ? (
        <div role="alert" className="space-y-2">
          <p className="text-sm text-destructive">{loadError}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setLoadError(null);
              setReloadNonce((value) => value + 1);
            }}
          >
            {t.retry}
          </Button>
        </div>
      ) : photos.length === 0 && pending.length === 0 ? (
        <div className="empty-inline">
          <p>{t.empty}</p>
        </div>
      ) : null}

      {photos.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((photo) => {
            const name = photo.fileName ?? t.unnamed;
            const own = currentSubjectId !== undefined && photo.uploadedBy === currentSubjectId;
            return (
              <li key={photo.id} className="space-y-2">
                <img
                  src={photo.downloadPath}
                  alt={t.photoAlt(name)}
                  loading="lazy"
                  className="aspect-square w-full rounded-lg border object-cover"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-xs text-muted-foreground">{name}</span>
                  {own && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      aria-label={t.deleteOwn(name)}
                      onClick={() => void deletePhoto(photo)}
                    >
                      {deletingId === photo.id ? (
                        <LoaderCircle
                          aria-hidden
                          className="size-4 animate-spin motion-reduce:animate-none"
                        />
                      ) : (
                        <Trash2 aria-hidden className="size-4" />
                      )}
                      {deletingId === photo.id ? t.deleting : null}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {pending.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label={t.choose}>
          {pending.map((item) => (
            <li key={item.key} className="space-y-2">
              <img
                src={item.previewUrl}
                alt={t.photoAlt(item.file.name)}
                decoding="async"
                className="aspect-square w-full rounded-lg border object-cover opacity-80"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-xs text-muted-foreground">
                  {item.file.name}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  aria-label={t.removePending(item.file.name)}
                  onClick={() => removePending(item.key)}
                >
                  <X aria-hidden className="size-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-3">
        <div className="space-y-2">
          <label htmlFor={inputId} className="form-label">
            {t.choose}
          </label>
          <input
            id={inputId}
            aria-label={contextLabel ? named(t.choose) : undefined}
            type="file"
            accept={BOOKING_PHOTO_ACCEPT}
            multiple
            disabled={busy || loading || remaining === 0}
            aria-describedby={hintId}
            className="block w-full text-sm file:mr-3 file:min-h-11 file:rounded-md file:border file:bg-transparent file:px-4 file:py-2 file:text-sm file:font-medium"
            onChange={(event) => {
              chooseFiles(event.target.files);
              // Allow choosing the same file again after removing it.
              event.target.value = "";
            }}
          />
        </div>

        {uploadProgress && (
          <div className="space-y-1">
            <p role="status" className="text-sm text-muted-foreground">
              {t.uploading(uploadProgress.done, uploadProgress.total)}
            </p>
            <div
              role="progressbar"
              aria-label={t.upload}
              aria-valuemin={0}
              aria-valuemax={uploadProgress.total}
              aria-valuenow={uploadProgress.done - 1}
              className="h-2 overflow-hidden rounded-full bg-muted"
            >
              <div
                className="h-full bg-current transition-[width] motion-reduce:transition-none"
                style={{
                  width: `${Math.round(((uploadProgress.done - 1) / uploadProgress.total) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {errors.length > 0 && (
          <div role="alert" className="notice error">
            <ul className="list-inside list-disc space-y-1 text-sm">
              {errors.map((error, index) => (
                <li key={`${error}-${index}`}>{error}</li>
              ))}
            </ul>
          </div>
        )}
        {status && (
          <p role="status" aria-live="polite" className="text-sm">
            {status}
          </p>
        )}

        <Button
          type="button"
          disabled={busy || pending.length === 0}
          aria-label={uploadProgress ? undefined : named(t.upload)}
          onClick={() => void uploadPending()}
        >
          {uploadProgress ? (
            <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
          ) : (
            <ImagePlus aria-hidden className="size-4" />
          )}
          {uploadProgress ? t.uploading(uploadProgress.done, uploadProgress.total) : t.upload}
        </Button>
      </div>
    </section>
  );
}
