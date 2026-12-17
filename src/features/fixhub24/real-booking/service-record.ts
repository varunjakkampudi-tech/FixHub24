import type { MessageKey } from "../locales";
import { bookingText, rupees } from "./helpers";
import type { Booking } from "./types";

export function serviceRecordDownload(booking: Booking, locale: string) {
  const t = (key: MessageKey) => bookingText(key, locale);
  const safeLine = (value: string) =>
    value.replace(/[\r\n\u0000-\u001f\u007f]/g, " ").slice(0, 160);
  const reference = safeLine(booking.id).trim() || "record";
  const lines = [
    t("bookingServiceRecordLocalDemo"),
    t("bookingThisIsNotATaxInvoiceOr"),
    `${t("disputeBookingRef")}: ${reference}`,
    `${t("serviceLabel")}: ${safeLine(booking.service_name)}`,
    ...(booking.business_name
      ? [`${t("bookingProvider")}: ${safeLine(booking.business_name)}`]
      : []),
    `${t("bookingServiceLocality")}: ${safeLine(booking.locality)}`,
    "",
    `${t("bookingVisitCharge")}: ${rupees(booking.visit_price_paise, locale)}`,
    `${t("bookingLabourEstimate")}: ${rupees(booking.labor_estimate_paise, locale)}`,
    `${t("bookingParts")}: ${
      booking.parts_estimate_paise === null
        ? t("bookingSeparateQuoteRequiredNotIncludedInDisplayed")
        : rupees(booking.parts_estimate_paise, locale)
    }`,
    `${t("bookingDisplayedQuoteTotal")}: ${rupees(booking.visit_price_paise + booking.labor_estimate_paise + (booking.parts_estimate_paise ?? 0), locale)}`,
    `${t("bookingCollectionMethod")}: ${t("bookingCashOnCompletion")}`,
    `${t("bookingPaymentStatus")}: ${t("bookingNotRecorded")}`,
    `${t("bookingTax")}: ${t("bookingNotIncludedInThisLocalDemoRecord")}`,
    "",
    t("bookingCashCollectionStatusIsNotVerifiedThis"),
  ].join("\r\n");
  const filenameReference =
    reference
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "record";
  return {
    filename: `fixhub24-service-record-${filenameReference}.txt`,
    href: `data:text/plain;charset=utf-8,${encodeURIComponent(lines)}`,
  };
}
