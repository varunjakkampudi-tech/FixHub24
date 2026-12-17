import { Skeleton } from "@/components/ui/skeleton";
import type { MessageKey } from "../locales";
import { bookingText } from "./helpers";

export function BookingLoadingState({ detail, locale }: { detail: boolean; locale: string }) {
  const t = (key: MessageKey) => bookingText(key, locale);
  return (
    <div role="status" aria-busy="true" className="space-y-4">
      <span className="sr-only">
        {detail ? t("bookingLoadingBookingDetails") : t("bookingLoadingYourBookings")}
      </span>
      <div aria-hidden="true">
        {detail ? (
          <article className="summary-panel space-y-4">
            <Skeleton className="h-7 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-4 w-5/6" />
            <div className="space-y-3 rounded-xl border p-4">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-11 w-44" />
            </div>
          </article>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {[0, 1].map((index) => (
              <article key={index} className="summary-panel space-y-4">
                <Skeleton className="h-6 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-4 w-3/4" />
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
