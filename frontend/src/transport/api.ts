/** An RFC 9457 problem document from the API, or a transport failure. */
export class ApiProblem extends Error {
  constructor(
    readonly status: number,
    readonly errorCode: string,
    detail: string,
  ) {
    super(detail);
  }
}

type Options = { body?: unknown; headers?: Record<string, string> };

/** JSON in, JSON out, same origin, cookies included. `null` for 204. */
import { t } from "../i18n";
export async function api<T>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  url: string,
  options: Options = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
        ...options.headers,
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
  } catch {
    throw new ApiProblem(0, "NETWORK", t("Keine Verbindung zum Server."));
  }
  if (response.status === 204) {
    return null as T;
  }
  const payload = (await response.json().catch(() => ({}))) as { errorCode?: string; detail?: string };
  if (!response.ok) {
    throw new ApiProblem(response.status, payload.errorCode ?? `HTTP_${response.status}`, payload.detail ?? "");
  }
  return payload as T;
}
