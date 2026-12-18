import "dotenv/config";

import { startApiServer } from "./boot.js";

// Thin entrypoint: all boot logic (fail-closed guards, migrations, timers,
// shutdown) lives in api/boot.ts where it is unit-testable. Top-level await
// preserves the original semantics — this module finishes loading only
// after migrations have run, the listener is opening, and the SIGINT/SIGTERM
// shutdown handlers are registered.
await startApiServer(process.env);
