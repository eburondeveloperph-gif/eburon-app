"use client";

import { useEffect, useState } from "react";

import { apiRequest } from "@/lib/client/api";

type SettingsStatus = {
  org: {
    name: string;
    slug: string;
  };
  gateway: {
    privateTokenConfigured: boolean;
    publicWebKeyConfigured: boolean;
    allowedOrigins: string[];
    lastAuditAt: string | null;
  };
  operations: {
    lastCallAt: string | null;
    previewTimeoutSeconds: number;
    userRateLimitPerMinute: number;
    orgRateLimitPerMinute: number;
  };
};

export default function SettingsPage() {
  const [status, setStatus] = useState<SettingsStatus | null>(null);

  useEffect(() => {
    apiRequest<SettingsStatus>("/api/ev/settings/status").then(setStatus);
  }, []);

  return (
    <div>
      <header className="pageHead">
        <div>
          <h1 className="pageTitle">Settings</h1>
          <p className="pageSubtitle">Org profile, gateway status, and limits.</p>
        </div>
      </header>

      <section className="card" style={{ marginBottom: 12 }}>
        <h3>Org</h3>
        <p className="muted">{status?.org.name} ({status?.org.slug})</p>
      </section>

      <section className="card" style={{ marginBottom: 12 }}>
        <h3>Gateway</h3>
        <p className="muted">Private token configured: {status?.gateway.privateTokenConfigured ? "Yes" : "No"}</p>
        <p className="muted">Web key configured: {status?.gateway.publicWebKeyConfigured ? "Yes" : "No"}</p>
        <p className="muted">Allowed origins: {status?.gateway.allowedOrigins.join(", ")}</p>
        <p className="muted">
          Last audit: {status?.gateway.lastAuditAt ? new Date(status.gateway.lastAuditAt).toLocaleString() : "-"}
        </p>
      </section>

      <section className="card">
        <h3>Runtime</h3>
        <p className="muted">Preview timeout: {status?.operations.previewTimeoutSeconds}s</p>
        <p className="muted">User request limit: {status?.operations.userRateLimitPerMinute} per minute</p>
        <p className="muted">Org request limit: {status?.operations.orgRateLimitPerMinute} per minute</p>
        <p className="muted">
          Last call logged: {status?.operations.lastCallAt ? new Date(status.operations.lastCallAt).toLocaleString() : "-"}
        </p>
      </section>
    </div>
  );
}
