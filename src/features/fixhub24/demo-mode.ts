/**
 * Demo mode is opt-in for local development only.
 *
 * It is enabled solely when VITE_FIXHUB24_DEMO_MODE is exactly "true" in a
 * non-production build, or in the explicit Playwright "fixture" build mode
 * used only for local demo E2E. A production build never renders the demo shell,
 * demo personas, or fictional marketplace data, even if the flag is set.
 * Auth/API failures must fail closed (honest unavailable state), never
 * silently fall back to demo data.
 */
export type DemoModeEnv = {
  PROD?: boolean;
  MODE?: string;
  VITE_FIXHUB24_DEMO_MODE?: string;
};

export function isDemoModeEnabled(env: DemoModeEnv): boolean {
  return (env.PROD !== true || env.MODE === "fixture") && env.VITE_FIXHUB24_DEMO_MODE === "true";
}

export const DEMO_MODE_ENABLED = isDemoModeEnabled(import.meta.env);
