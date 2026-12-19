import { ApiError } from "../api-client";
import { messages, type MessageKey } from "../locales";

/** Locale lookup for booking helpers that receive a locale instead of context. */
export function bookingText(key: MessageKey, locale: string) {
  return messages[key][locale === "te-IN" ? 1 : 0];
}

export function rupees(paise: number, locale: string) {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);
}

const statusKeys: Record<string, MessageKey> = {
  requested: "bookingRequestReceived",
  offered: "bookingWaitingForAProvider",
  accepted: "bookingProviderAccepted",
  scheduled: "bookingScheduled",
  in_progress: "work",
  completed: "completed",
  cancelled: "bookingCancelled",
  disputed: "bookingDisputed",
};

export function bookingStatusLabel(status: string, locale: string) {
  const key = statusKeys[status];
  return key ? bookingText(key, locale) : bookingText("bookingStatusUpdate", locale);
}

export function errorMessage(error: unknown, fallback: string, noProvider: string) {
  return error instanceof ApiError && error.code === "NO_ELIGIBLE_PROVIDER"
    ? noProvider
    : error instanceof Error
      ? error.message
      : fallback;
}
