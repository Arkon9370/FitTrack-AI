"use client"; // Replaces the root layout when it fails, so it renders its own <html>/<body>.

export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          fontFamily: "system-ui, -apple-system, sans-serif",
          background: "#f6f4ee",
          color: "#14231f",
          padding: 24,
        }}
      >
        <title>Something went wrong — FitTrack AI</title>
        <main style={{ maxWidth: 440, textAlign: "center" }}>
          <h1 style={{ fontSize: "1.5rem" }}>FitTrack AI hit an unexpected error</h1>
          <p style={{ color: "#5b6660" }}>Please try again. If it keeps happening, come back in a few minutes.</p>
          {error.digest ? <p style={{ fontSize: 12, color: "#5b6660" }}>Reference: {error.digest}</p> : null}
          <button
            onClick={() => retry()}
            style={{ marginTop: 16, padding: "10px 20px", borderRadius: 10, border: 0, background: "#1f6f5c", color: "#fff", fontWeight: 600, cursor: "pointer" }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
