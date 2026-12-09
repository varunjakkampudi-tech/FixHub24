// Spawned only by the disposable local API lifecycle test.
await import("../../server.ts");

// IPC makes this portable: Windows child.kill(SIGTERM) is not graceful OS signal delivery.
const shutdown = () => process.emit("SIGTERM", "SIGTERM");
if (process.connected) {
  process.once("disconnect", shutdown);
  process.on("message", (message) => {
    if (message === "invoke-shutdown-handler" && process.connected) process.disconnect();
  });
} else {
  shutdown();
}
