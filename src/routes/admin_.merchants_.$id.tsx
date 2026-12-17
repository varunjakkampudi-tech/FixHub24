import { createFileRoute } from "@tanstack/react-router";
import { RegistryAdmin } from "@/features/fixhub24/registry-admin";
import { AdminPage } from "@/features/fixhub24/workspaces";
import { DEMO_MODE_ENABLED } from "@/features/fixhub24/demo-mode";
import { meta } from "@/features/fixhub24/context";
export const Route = createFileRoute("/admin_/merchants_/$id")({
  head: () => meta("Admin \u00b7 Merchants \u00b7 Id", true),
  component: Screen,
});
function Screen() {
  const { id } = Route.useParams();
  if (!DEMO_MODE_ENABLED) return <AdminPage page="merchants/$id" />;
  return <RegistryAdmin page="merchants" id={id} />;
}
