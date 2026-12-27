/**
 * Next.js instrumentation hook — runs once when the Node.js server boots.
 * This is what keeps the live cricket simulator running continuously in
 * production (`next start`) and in development (`next dev`).
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { startSimulator } = await import("@/lib/simulator");
    startSimulator();
    console.log("[krikbuzz] live simulator started (interval 3s, match id: demo)");
  } catch (error) {
    console.error("[krikbuzz] failed to start simulator:", error);
  }
}


