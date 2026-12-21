import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/features/fixhub24/context";
import { AppBookDetails } from "@/features/fixhub24/app-screens";
export const Route = createFileRoute("/app_/book/details")({
  head: () => meta("Booking details", true),
  validateSearch: (s: Record<string, unknown>) => ({
    category: String(s["category"] ?? "electrician"),
    merchant: String(s["merchant"] ?? ""),
    date: String(s["date"] ?? ""),
  }),
  component: Screen,
});
function Screen() {
  return <AppBookDetails search={Route.useSearch()} />;
}
