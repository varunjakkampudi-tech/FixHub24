/*
 * Demo pages, split by screen group into ./demo-pages/* modules.
 * This barrel preserves the original public surface exactly;
 * import from here, not from the individual modules.
 */
export { DemoPage } from "./demo-pages/scenario";
export { DemoAuth } from "./demo-pages/auth";
export { DemoNotifications } from "./demo-pages/notifications";
export { DemoBookingDetail, DemoBookingRoute } from "./demo-pages/booking-detail";
export { DemoBookings } from "./demo-pages/bookings-list";
export { PricingPanel, AuditPanel } from "./demo-pages/panels";
export { DemoRolePage } from "./demo-pages/role";
export { DemoOnboarding } from "./demo-pages/onboarding";
export { DemoPersonaEntry, DemoPersonaSwitchLink } from "./demo-pages/shared";
