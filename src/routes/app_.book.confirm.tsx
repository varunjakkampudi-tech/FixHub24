import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/features/fixhub24/context";
import { AppBookConfirm } from "@/features/fixhub24/app-screens";
export const Route = createFileRoute("/app_/book/confirm")({
  head: () => meta("Confirm booking", true),
  validateSearch: (s: Record<string, unknown>) => ({
    category: String(s["category"] ?? "electrician"),
    merchant: String(s["merchant"] ?? ""),
    date: String(s["date"] ?? ""),
  }),
  component: Screen,
});
function Screen() {
  return <AppBookConfirm search={Route.useSearch()} />;
}
