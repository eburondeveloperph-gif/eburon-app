#!/usr/bin/env node
"use strict";

const http = require("http");
const { spawn } = require("child_process");
const { randomUUID } = require("crypto");
const fs = require("fs");

const HOST = process.env.BRIDGE_HOST || "127.0.0.1";
const PORT = Number(process.env.BRIDGE_PORT || 3307);
const TOKEN = process.env.BRIDGE_TOKEN || "";
const CODEX_BIN = process.env.CODEX_BIN || "codex";
const DEFAULT_WORKSPACE = process.env.CODEX_WORKSPACE || process.cwd();
const DEFAULT_TIMEOUT_SEC = Number(process.env.CODEX_TIMEOUT_SEC || 95);
const MAX_TIMEOUT_SEC = 220;
const MAX_BODY_BYTES = 256 * 1024;

function writeJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;

    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("Request too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_error) {
        reject(new Error("Invalid JSON body"));
      }
    });

    req.on("error", (error) => reject(error));
  });
}

function enforceToken(req, res) {
  if (!TOKEN) {
    return true;
  }

  const incoming = String(req.headers["x-bridge-token"] || "");
  if (!incoming || incoming !== TOKEN) {
    writeJson(res, 401, { ok: false, error: "Unauthorized" });
    return false;
  }

  return true;
}

function appendCodexLine(line, state) {
  const trimmed = String(line || "").trim();
  if (!trimmed) {
    return;
  }

  let packet;
  try {
    packet = JSON.parse(trimmed);
  } catch (_error) {
    if (trimmed.toLowerCase().includes("error")) {
      state.errors.push(trimmed);
    }
    return;
  }

  if (packet && packet.type) {
    state.events.push(packet.type);
    if (state.events.length > 120) {
      state.events.shift();
    }
  }

  if (packet.type === "thread.started" && packet.thread_id) {
    state.threadId = String(packet.thread_id);
    return;
  }

  if (packet.type === "turn.completed" && packet.usage && typeof packet.usage === "object") {
    state.usage = packet.usage;
    return;
  }

  if (packet.type === "error") {
    state.errors.push(String(packet.message || "Codex reported an error"));
    return;
  }

  if (packet.type === "turn.failed") {
    const message = packet.error && packet.error.message ? packet.error.message : "Codex turn failed";
    state.errors.push(String(message));
    return;
  }

  if (packet.type !== "item.completed" || !packet.item || typeof packet.item !== "object") {
    return;
  }

  if (packet.item.type === "agent_message") {
    const text = String(packet.item.text || "").trim();
    if (text) {
      state.parts.push(text);
    }
    return;
  }

  if (packet.item.type === "error") {
    const message = String(packet.item.message || "Codex item error").trim();
    if (message) {
      state.errors.push(message);
    }
  }
}

function runCodex({ prompt, workspace, model, timeoutSec }) {
  return new Promise((resolve) => {
    const requestedWorkspace =
      workspace && typeof workspace === "string" ? workspace.trim() : "";
    const safeWorkspace =
      requestedWorkspace && fs.existsSync(requestedWorkspace) ? requestedWorkspace : DEFAULT_WORKSPACE;
    const timeLimit = Math.max(10, Math.min(Number(timeoutSec) || DEFAULT_TIMEOUT_SEC, MAX_TIMEOUT_SEC));

    const args = [
      "exec",
      "--json",
      "--ephemeral",
      "--skip-git-repo-check",
      "-C",
      safeWorkspace,
    ];

    if (model && typeof model === "string") {
      args.push("-m", model.trim());
    }

    args.push(prompt);

    const child = spawn(CODEX_BIN, args, {
      cwd: safeWorkspace,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    const state = {
      events: [],
      parts: [],
      errors: [],
      usage: null,
      threadId: null,
    };

    let stdoutBuffer = "";
    let stderrBuffer = "";
    let finished = false;
    const started = Date.now();

    const finish = (payload) => {
      if (finished) {
        return;
      }
      finished = true;
      resolve(payload);
    };

    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch (_error) {
        // ignore
      }
      finish({
        ok: false,
        error: "Codex bridge timed out",
        model: model || null,
        workspaceUsed: safeWorkspace,
        threadId: state.threadId,
        events: state.events,
        usage: state.usage,
        exitCode: null,
        elapsedMs: Date.now() - started,
      });
    }, timeLimit * 1000);

    function flushStdout() {
      while (true) {
        const idx = stdoutBuffer.indexOf("\n");
        if (idx === -1) {
          break;
        }
        const line = stdoutBuffer.slice(0, idx);
        stdoutBuffer = stdoutBuffer.slice(idx + 1);
        appendCodexLine(line, state);
      }
    }

    child.stdout.on("data", (chunk) => {
      stdoutBuffer += chunk.toString("utf8");
      flushStdout();
    });

    child.stderr.on("data", (chunk) => {
      stderrBuffer += chunk.toString("utf8");
    });

    child.on("error", (error) => {
      clearTimeout(timer);
      finish({
        ok: false,
        error: `Failed to start Codex: ${error.message}`,
        model: model || null,
        workspaceUsed: safeWorkspace,
        threadId: state.threadId,
        events: state.events,
        usage: state.usage,
        exitCode: null,
        elapsedMs: Date.now() - started,
      });
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      if (stdoutBuffer.trim()) {
        appendCodexLine(stdoutBuffer.trim(), state);
      }
      if (stderrBuffer.trim()) {
        state.errors.push(stderrBuffer.trim());
      }

      const reply = state.parts.join("\n\n").trim();
      if (!reply) {
        finish({
          ok: false,
          error: state.errors[0] || "Codex finished without output",
          model: model || null,
          workspaceUsed: safeWorkspace,
          threadId: state.threadId,
          events: state.events,
          usage: state.usage,
          exitCode: code,
          elapsedMs: Date.now() - started,
        });
        return;
      }

      finish({
        ok: true,
        provider: "codex-cli",
        model: model || null,
        workspaceUsed: safeWorkspace,
        responseId: state.threadId,
        threadId: state.threadId,
        reply,
        events: state.events,
        usage: state.usage,
        exitCode: code,
        elapsedMs: Date.now() - started,
      });
    });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (req.method === "GET" && url.pathname === "/health") {
    writeJson(res, 200, {
      ok: true,
      service: "codex-bridge",
      codexBin: CODEX_BIN,
      workspace: DEFAULT_WORKSPACE,
      tokenProtected: Boolean(TOKEN),
      uptimeSec: Math.floor(process.uptime()),
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/v1/codex/run") {
    if (!enforceToken(req, res)) {
      return;
    }

    try {
      const payload = await readJsonBody(req);
      const prompt = String(payload.prompt || "").trim();
      const workspace = String(payload.workspace || DEFAULT_WORKSPACE).trim() || DEFAULT_WORKSPACE;
      const model = payload.model ? String(payload.model).trim() : null;
      const timeoutSec = Number(payload.timeoutSec || DEFAULT_TIMEOUT_SEC);

      if (!prompt) {
        writeJson(res, 400, { ok: false, error: "prompt is required" });
        return;
      }

      const result = await runCodex({ prompt, workspace, model, timeoutSec });
      writeJson(res, result.ok ? 200 : 502, {
        ...result,
        requestId: randomUUID(),
      });
      return;
    } catch (error) {
      writeJson(res, 400, {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
      return;
    }
  }

  writeJson(res, 404, { ok: false, error: "Not found" });
});

server.listen(PORT, HOST, () => {
  console.log(`[codex-bridge] listening on http://${HOST}:${PORT}`);
  console.log(`[codex-bridge] workspace=${DEFAULT_WORKSPACE}`);
  console.log(`[codex-bridge] codex_bin=${CODEX_BIN}`);
  console.log(`[codex-bridge] token_protected=${Boolean(TOKEN)}`);
});
