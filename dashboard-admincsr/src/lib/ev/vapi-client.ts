import { env } from "@/lib/env";
import { DEFAULT_AGENT, DEFAULT_AGENT_ID } from "@/lib/defaultAgent";

const BASE_URL = "https://api.vapi.ai";

export class GatewayUpstreamError extends Error {
  readonly status: number;
  readonly details: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function requirePrivateToken(): string {
  if (!env.EV_PRIVATE_TOKEN) {
    throw new GatewayUpstreamError("Gateway private token is not configured.", 500);
  }
  return env.EV_PRIVATE_TOKEN;
}

function safeUrl(path: string): string {
  const url = new URL(path, BASE_URL);
  if (url.hostname !== "api.vapi.ai") {
    throw new GatewayUpstreamError("Outbound host is not allowed.", 500);
  }
  return url.toString();
}

async function requestUpstream<T>(path: string, init: RequestInit): Promise<T> {
  const token = requirePrivateToken();

  const res = await fetch(safeUrl(path), {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
    cache: "no-store",
  });

  const text = await res.text();
  const payload = text ? safeJsonParse(text) : null;

  if (!res.ok) {
    throw new GatewayUpstreamError(`Upstream request failed for ${path}`, res.status, payload);
  }

  return payload as T;
}

function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

export const upstream = {
  listAssistants: () => requestUpstream<unknown[]>("/assistant", { method: "GET" }),
  getAssistant: (assistantId?: string) => {
    const id = assistantId ?? env.VAPI_DEFAULT_AGENT_ID ?? DEFAULT_AGENT_ID;
    return requestUpstream<Record<string, unknown>>(`/assistant/${id}`, { method: "GET" });
  },
  getDefaultAssistant: () => Promise.resolve(DEFAULT_AGENT),
  createAssistant: (payload: unknown) => requestUpstream<Record<string, unknown>>("/assistant", {
    method: "POST",
    body: JSON.stringify(payload),
  }),
  updateAssistant: (assistantId: string, payload: unknown) =>
    requestUpstream<Record<string, unknown>>(`/assistant/${assistantId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  listCalls: () => requestUpstream<Record<string, unknown>[]>("/call", { method: "GET" }),
  createCall: (payload: unknown) =>
    requestUpstream<Record<string, unknown>>("/call", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listVoicesByProvider: (provider = "vapi") =>
    requestUpstream<unknown>(`/voice-library/${encodeURIComponent(provider)}`, {
      method: "GET",
    }),
  listPhoneNumbers: () => requestUpstream<Record<string, unknown>[]>("/phone-number", { method: "GET" }),
  createPhoneNumber: (payload: unknown) =>
    requestUpstream<Record<string, unknown>>("/phone-number", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
