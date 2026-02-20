#!/usr/bin/env node
"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { randomUUID } = require("crypto");

const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT || 8787);
const ROOT = __dirname;
const WEB_ROOT = path.join(ROOT, "web");
const WORKSPACE = process.env.CODEX_WORKSPACE || "/Users/master/all-claworks";
const CODEX_BIN = process.env.CODEX_BIN || "codex";
const MAX_BODY_BYTES = 64 * 1024;
const MAX_MESSAGE_CHARS = 4000;
const MAX_HISTORY_ITEMS = 12;

const sessions = new Map();
const activeRuns = new Map();

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
};

function json(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function ndjsonWrite(res, payload) {
  res.write(`${JSON.stringify(payload)}\n`);
}

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;

    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("Request body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(new Error("Invalid JSON body"));
      }
    });

    req.on("error", (error) => reject(error));
  });
}

function getOrCreateSession(sessionId) {
  const id = (sessionId || "").trim() || randomUUID();
  if (!sessions.has(id)) {
    sessions.set(id, { id, messages: [] });
  }
  return sessions.get(id);
}

function buildPrompt(history, userMessage) {
  const lines = [];
  lines.push("You are Codex running as a direct engineering assistant for Eburon.");
  lines.push("Respond clearly and concretely. Keep default responses concise.");
  lines.push("If execution details are relevant, include short actionable steps.");
  lines.push("");
  lines.push("Conversation:");

  for (const item of history.slice(-MAX_HISTORY_ITEMS)) {
    const role = item.role === "assistant" ? "Assistant" : "User";
    lines.push(`${role}: ${item.content}`);
  }

  lines.push(`User: ${userMessage}`);
  lines.push("Assistant:");
  return lines.join("\n");
}

function safeReadStaticFile(reqPath) {
  const normalized = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, "");
  const target = normalized === "/" ? "/index.html" : normalized;
  const absolutePath = path.join(WEB_ROOT, target);
  if (!absolutePath.startsWith(WEB_ROOT)) {
    return null;
  }
  return absolutePath;
}

function streamCodex(req, res, payload) {
  const message = typeof payload.message === "string" ? payload.message.trim() : "";
  if (!message) {
    json(res, 400, { error: "message is required" });
    return;
  }
  if (message.length > MAX_MESSAGE_CHARS) {
    json(res, 400, { error: `message too long (max ${MAX_MESSAGE_CHARS} chars)` });
    return;
  }

  const session = getOrCreateSession(payload.sessionId);
  if (activeRuns.has(session.id)) {
    json(res, 409, { error: "A Codex run is already active for this session.", sessionId: session.id });
    return;
  }

  const prompt = buildPrompt(session.messages, message);
  const args = [
    "exec",
    "--json",
    "--ephemeral",
    "--skip-git-repo-check",
    "--cd",
    WORKSPACE,
    prompt,
  ];

  const child = spawn(CODEX_BIN, args, {
    cwd: WORKSPACE,
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });

  activeRuns.set(session.id, child);

  res.writeHead(200, {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Cache-Control": "no-store",
    Connection: "keep-alive",
    "X-Session-Id": session.id,
  });

  ndjsonWrite(res, {
    type: "started",
    sessionId: session.id,
    pid: child.pid,
    command: [CODEX_BIN, ...args],
  });

  let stdoutBuffer = "";
  let stderrBuffer = "";
  let lastUsage = null;
  const assistantChunks = [];

  function handleStdoutLine(line) {
    const trimmed = line.trim();
    if (!trimmed) {
      return;
    }

    let event;
    try {
      event = JSON.parse(trimmed);
    } catch (_error) {
      ndjsonWrite(res, { type: "stdout", text: trimmed });
      return;
    }

    ndjsonWrite(res, { type: "event", event });

    if (event.type === "item.completed" && event.item && event.item.type === "agent_message") {
      const text = String(event.item.text || "").trim();
      if (text) {
        assistantChunks.push(text);
        ndjsonWrite(res, {
          type: "assistant_delta",
          text: assistantChunks.join("\n\n"),
        });
      }
    }

    if (event.type === "turn.completed" && event.usage) {
      lastUsage = event.usage;
    }
  }

  function flushStdout() {
    while (true) {
      const idx = stdoutBuffer.indexOf("\n");
      if (idx === -1) {
        break;
      }
      const line = stdoutBuffer.slice(0, idx);
      stdoutBuffer = stdoutBuffer.slice(idx + 1);
      handleStdoutLine(line);
    }
  }

  function flushStderr() {
    while (true) {
      const idx = stderrBuffer.indexOf("\n");
      if (idx === -1) {
        break;
      }
      const line = stderrBuffer.slice(0, idx).trim();
      stderrBuffer = stderrBuffer.slice(idx + 1);
      if (line) {
        ndjsonWrite(res, { type: "stderr", text: line });
      }
    }
  }

  child.stdout.on("data", (chunk) => {
    stdoutBuffer += chunk.toString("utf8");
    flushStdout();
  });

  child.stderr.on("data", (chunk) => {
    stderrBuffer += chunk.toString("utf8");
    flushStderr();
  });

  child.on("error", (error) => {
    ndjsonWrite(res, { type: "error", text: `Failed to start Codex: ${error.message}` });
  });

  child.on("close", (code, signal) => {
    activeRuns.delete(session.id);

    if (stdoutBuffer.trim()) {
      handleStdoutLine(stdoutBuffer.trim());
    }
    if (stderrBuffer.trim()) {
      ndjsonWrite(res, { type: "stderr", text: stderrBuffer.trim() });
    }

    const finalText = assistantChunks.join("\n\n").trim();
    if (finalText) {
      session.messages.push({ role: "user", content: message });
      session.messages.push({ role: "assistant", content: finalText });
      if (session.messages.length > MAX_HISTORY_ITEMS * 2) {
        session.messages = session.messages.slice(-(MAX_HISTORY_ITEMS * 2));
      }
    }

    ndjsonWrite(res, {
      type: "done",
      sessionId: session.id,
      exitCode: code,
      signal: signal || null,
      text: finalText,
      usage: lastUsage,
    });
    res.end();
  });

  req.on("close", () => {
    if (!res.writableEnded && child.exitCode === null) {
      child.kill("SIGTERM");
    }
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (req.method === "GET" && url.pathname === "/api/health") {
    json(res, 200, {
      ok: true,
      codexBin: CODEX_BIN,
      workspace: WORKSPACE,
      activeRuns: activeRuns.size,
      sessions: sessions.size,
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/codex/chat") {
    try {
      const payload = await parseJsonBody(req);
      streamCodex(req, res, payload);
    } catch (error) {
      json(res, 400, { error: error.message || "Bad request" });
    }
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    json(res, 405, { error: "Method not allowed" });
    return;
  }

  const staticPath = safeReadStaticFile(url.pathname);
  if (!staticPath) {
    json(res, 400, { error: "Invalid path" });
    return;
  }

  fs.readFile(staticPath, (error, content) => {
    if (error) {
      if (error.code === "ENOENT") {
        json(res, 404, { error: "Not found" });
        return;
      }
      json(res, 500, { error: "Failed to read file" });
      return;
    }

    const ext = path.extname(staticPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": "no-store",
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    res.end(content);
  });
});

server.listen(PORT, HOST, () => {
  // Minimal startup log for easy terminal copy/paste.
  console.log(`[codex-voice] running on http://${HOST}:${PORT}`);
  console.log(`[codex-voice] workspace=${WORKSPACE}`);
  console.log(`[codex-voice] codex_bin=${CODEX_BIN}`);
});
