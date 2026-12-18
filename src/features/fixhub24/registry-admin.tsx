/*
 * Demo registry administration, split into ./registry-admin/* modules
 * (admin-page routing, use-registry-admin state/handlers, shell frame,
 * merchants/leads/people/pricing sections, plus the earlier model,
 * fields, registry-list, sections and edit-modals). This barrel preserves
 * the original public surface exactly; import from here, not from the
 * individual modules.
 */
export { RegistryAdmin } from "./registry-admin/admin-page";
