import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/features/fixhub24/context";
import { CommunicationsPage } from "@/features/fixhub24/communications-ui";
export const Route = createFileRoute("/admin_/communications")({
  head: () => meta("Communications Setup", true),
  component: () => <CommunicationsPage page="setup" />,
});
