/**
 * Catastrophic SSR error page (500). Self-contained HTML with no external
 * assets, in Theme A Workshop Precision (charcoal #1B1E23, safety orange
 * #FF5A00, warm off-white #FAF7F1) so it matches the in-app error screen
 * even when the app bundle itself failed to load.
 */
export function renderErrorPage(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>This page didn't load · FixHub24</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#1b1e23" />
    <style>
      * { box-sizing: border-box; }
      body { font: 15px/1.65 system-ui, -apple-system, "Segoe UI", sans-serif; background: #faf7f1; color: #1b1e23; display: grid; place-items: center; min-height: 100dvh; margin: 0; padding: 1rem; }
      .card { width: 100%; max-width: 28rem; background: #fff; border: 1px solid #1b1e23; border-top: 4px solid #ff5a00; border-radius: 16px; box-shadow: 0 1px 2px rgb(27 30 35 / 0.05), 0 8px 24px rgb(27 30 35 / 0.06); padding: 2rem 1.75rem; }
      .brand { font-size: 1.25rem; font-weight: 850; margin: 0 0 1.5rem; }
      .brand span { border-bottom: 3px solid #ff5a00; padding-bottom: 2px; }
      .code { font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; font-size: 0.75rem; letter-spacing: 0.08em; text-transform: uppercase; color: #9a2e05; margin: 0; }
      h1 { font-size: 1.625rem; line-height: 1.25; margin: 0.5rem 0 0; }
      p { color: #4f5761; font-size: 0.875rem; margin: 0.625rem 0 0; }
      .actions { display: flex; gap: 0.625rem; flex-wrap: wrap; margin-top: 1.625rem; }
      a, button { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 0.625rem 1.25rem; border-radius: 8px; border: 1px solid #1b1e23; font: inherit; font-size: 0.875rem; font-weight: 800; cursor: pointer; text-decoration: none; }
      .primary { background: #ff5a00; color: #1b1e23; }
      .primary:hover { background: #1b1e23; color: #faf7f1; }
      .secondary { background: #fff; color: #1b1e23; }
      .secondary:hover { background: #efede8; }
      a:focus-visible, button:focus-visible { outline: 3px solid #9a3412; outline-offset: 3px; }
      @media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
    </style>
  </head>
  <body>
    <main class="card">
      <p class="brand"><span>FixHub24</span></p>
      <p class="code">500 · FixHub24</p>
      <h1>This page didn't load</h1>
      <p>Something went wrong on our end. No booking or payment has been sent. You can try again or head back home.</p>
      <div class="actions">
        <button class="primary" type="button" onclick="location.reload()">Try again</button>
        <a class="secondary" href="/">Back to home</a>
      </div>
    </main>
  </body>
</html>`;
}
