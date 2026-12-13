export type HealthReport = {
  healthy: boolean;
  probes: Record<string, boolean>;
  checkedAt: string;
};

/** Resolves for 200 and 503 alike: an unhealthy report is still a report. */
export async function fetchHealth(signal?: AbortSignal): Promise<HealthReport> {
  const response = await fetch("/api/v1/health", signal ? { signal } : {});
  if (response.status !== 200 && response.status !== 503) {
    throw new Error(`Health endpoint answered ${response.status}.`);
  }
  return (await response.json()) as HealthReport;
}
