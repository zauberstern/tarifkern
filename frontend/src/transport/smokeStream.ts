export type SmokeProgress = { received: number; expected: number; complete: boolean };

const TOPIC_PREFIX = "https://tarifkern.invalid/smoke/";
const HUB_PATH = "/.well-known/mercure";
const EXPECTED = 3;

function randomStreamId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Subscribes on the hub first, then asks the backend to emit events, so none
 * can be missed. Quote streaming will follow the same order (ADR 0001).
 * Returns a function that closes the stream.
 */
export function runSmokeStream(
  onProgress: (progress: SmokeProgress) => void,
  onError: (message: string) => void,
): () => void {
  const streamId = randomStreamId();
  const url = `${HUB_PATH}?match=${encodeURIComponent(TOPIC_PREFIX + streamId)}`;
  const source = new EventSource(url);
  let received = 0;

  source.addEventListener("open", () => {
    fetch("/api/v1/smoke/streams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ streamId }),
    })
      .then((response) => {
        if (response.status !== 202) {
          onError(`Stream request answered ${response.status}.`);
          source.close();
        }
      })
      .catch(() => {
        onError("Stream request failed.");
        source.close();
      });
  });
  source.addEventListener("smoke", () => {
    received += 1;
    onProgress({ received, expected: EXPECTED, complete: false });
  });
  source.addEventListener("smoke_complete", () => {
    onProgress({ received, expected: EXPECTED, complete: true });
    source.close();
  });
  source.addEventListener("error", () => {
    if (source.readyState === EventSource.CLOSED) {
      onError("Event stream closed unexpectedly.");
    }
  });

  return () => source.close();
}
