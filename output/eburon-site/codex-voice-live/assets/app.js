(() => {
  const appEl = document.getElementById("app");
  const sidebarEl = document.getElementById("sidebar");
  const toggleSidebarBtn = document.getElementById("toggleSidebarBtn");
  const sidebarBackdrop = document.getElementById("sidebarBackdrop");

  const chatList = document.getElementById("chatList");
  const chatScroll = document.getElementById("chatScroll");
  const composerInput = document.getElementById("composerInput");
  const sendBtn = document.getElementById("sendBtn");
  const quickButtons = Array.from(document.querySelectorAll(".quick-btn"));

  const recordBtn = document.getElementById("recordBtn");
  const transcribeBtn = document.getElementById("transcribeBtn");
  const timerEl = document.getElementById("timer");
  const audioPreview = document.getElementById("audioPreview");
  const autoSendVoiceEl = document.getElementById("autoSendVoice");

  const netStatusEl = document.getElementById("netStatus");
  const liveStateEl = document.getElementById("liveState");
  const taskLogList = document.getElementById("taskLogList");
  const clearLogsBtn = document.getElementById("clearLogsBtn");
  const newChatBtn = document.getElementById("newChatBtn");

  const settingsPanel = document.getElementById("settingsPanel");
  const clientTokenEl = document.getElementById("clientToken");
  const healthBtn = document.getElementById("healthBtn");

  let mediaRecorder = null;
  let audioChunks = [];
  let audioBlob = null;
  let timerId = null;
  let startedAt = 0;
  let requestInFlight = false;
  let transcribeInFlight = false;
  let lastHealthState = null;
  let lastBackendLabel = "";
  let lastBridgeState = "unknown";
  let voiceMode = "unknown";

  const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition || null;

  const stamp = () =>
    new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

  const shortText = (text, max = 180) => {
    const value = (text || "").trim();
    if (!value) return "";
    return value.length > max ? `${value.slice(0, max - 3)}...` : value;
  };

  const scrollToBottom = () => {
    chatScroll.scrollTop = chatScroll.scrollHeight;
  };

  const resizeComposer = () => {
    composerInput.style.height = "auto";
    composerInput.style.height = `${Math.min(composerInput.scrollHeight, 170)}px`;
  };

  const headersWithToken = () => {
    const token = clientTokenEl.value.trim();
    return token ? { "X-Client-Token": token } : {};
  };

  const setLiveState = (text, tone = "") => {
    liveStateEl.textContent = text;
    liveStateEl.classList.remove("ok", "busy", "bad");
    if (tone) {
      liveStateEl.classList.add(tone);
    }
  };

  const setNetworkState = (healthy, detail = "") => {
    if (healthy) {
      netStatusEl.textContent = "Cloud Connected";
      netStatusEl.classList.remove("bad");
      netStatusEl.classList.add("ok");
      return;
    }

    netStatusEl.textContent = detail ? `API Error: ${shortText(detail, 28)}` : "API Error";
    netStatusEl.classList.remove("ok");
    netStatusEl.classList.add("bad");
  };

  const hasBrowserSpeech = () => Boolean(SpeechRecognitionCtor);

  const updateVoiceModeUi = (nextMode) => {
    voiceMode = nextMode;

    if (nextMode === "server") {
      recordBtn.disabled = false;
      recordBtn.textContent = mediaRecorder ? "Stop Recording" : "Start Recording";
      transcribeBtn.hidden = false;
      timerEl.hidden = false;
      return;
    }

    if (nextMode === "browser") {
      recordBtn.disabled = false;
      recordBtn.classList.remove("is-recording");
      recordBtn.textContent = "Speak to OpenMax";
      transcribeBtn.hidden = true;
      transcribeBtn.disabled = true;
      timerEl.hidden = true;
      timerEl.textContent = "00:00";
      return;
    }

    recordBtn.disabled = true;
    recordBtn.classList.remove("is-recording");
    recordBtn.textContent = "Voice N/A";
    transcribeBtn.hidden = true;
    transcribeBtn.disabled = true;
    timerEl.hidden = true;
    timerEl.textContent = "00:00";
  };

  const addTaskLog = (kind, detail = "", tone = "") => {
    const li = document.createElement("li");
    li.className = `task-log-item${tone ? ` ${tone}` : ""}`;

    const main = document.createElement("p");
    main.className = "task-log-main";
    main.textContent = detail ? `${kind}: ${detail}` : kind;

    const meta = document.createElement("span");
    meta.className = "task-log-meta";
    meta.textContent = stamp();

    li.append(main, meta);
    taskLogList.prepend(li);

    while (taskLogList.childElementCount > 80) {
      taskLogList.removeChild(taskLogList.lastChild);
    }
  };

  const addMessage = (role, text, metaText = "") => {
    const li = document.createElement("li");
    li.className = `msg ${role}`;

    const bubble = document.createElement("article");
    bubble.className = "bubble";

    const body = document.createElement("p");
    body.className = "body";
    body.textContent = text;

    const meta = document.createElement("span");
    meta.className = "meta";
    meta.textContent = metaText ? `${stamp()} | ${metaText}` : stamp();

    bubble.append(body, meta);
    li.appendChild(bubble);
    chatList.appendChild(li);
    scrollToBottom();
  };

  const closeSidebarMobile = () => {
    appEl.classList.remove("sidebar-open");
  };

  const openSidebarMobile = () => {
    appEl.classList.add("sidebar-open");
  };

  const parseCommand = (rawInput) => {
    const text = rawInput.trim();

    if (!text) {
      return { command: "", arg: "", implicit: false };
    }

    if (!text.startsWith("/")) {
      return { command: "openmax", arg: text, implicit: true };
    }

    const firstSpace = text.indexOf(" ");
    const command = (firstSpace === -1 ? text.slice(1) : text.slice(1, firstSpace)).toLowerCase();
    const arg = firstSpace === -1 ? "" : text.slice(firstSpace + 1).trim();

    return { command, arg, implicit: false };
  };

  const checkApiHealth = async (announce = false) => {
    try {
      const res = await fetch("./api/health.php", { headers: headersWithToken() });
      const json = await res.json();

      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Health check failed");
      }

      setNetworkState(true);

      const backend = json.activeBackend || "unknown";
      const backendLabel = json.codexBridgeRequired ? `${backend} (bridge required)` : backend;
      if (backendLabel !== lastBackendLabel) {
        addTaskLog("backend.active", backendLabel, backend === "none" ? "bad" : "ok");
        lastBackendLabel = backendLabel;
      }

      if (json.codexBridgeConfigured) {
        const bridgeNow = json.codexBridgeReachable ? "up" : "down";
        if (bridgeNow !== lastBridgeState) {
          if (bridgeNow === "up") {
            addTaskLog("bridge.health", "Remote bridge reachable", "ok");
          } else {
            addTaskLog("bridge.health", shortText(json.codexBridgeError || "Bridge unreachable", 170), "bad");
          }
          lastBridgeState = bridgeNow;
        }
      } else {
        lastBridgeState = "unknown";
      }

      const serverTranscriptionReady = Boolean(json.transcriptionConfigured);
      const nextVoiceMode = serverTranscriptionReady ? "server" : hasBrowserSpeech() ? "browser" : "none";
      if (nextVoiceMode !== voiceMode) {
        updateVoiceModeUi(nextVoiceMode);

        if (nextVoiceMode === "server") {
          const providers = Array.isArray(json.transcriptionProviders)
            ? json.transcriptionProviders.join(", ")
            : "server";
          addTaskLog("voice.mode", `Server transcription (${providers})`, "ok");
        } else if (nextVoiceMode === "browser") {
          addTaskLog("voice.mode", "Browser speech fallback active", "warn");
        } else {
          addTaskLog("voice.mode", "Voice unavailable (no transcription backend)", "bad");
        }
      }

      if (lastHealthState !== true) {
        addTaskLog("health.ok", "API reachable", "ok");
      }
      lastHealthState = true;

      if (announce) {
        const voiceLabel =
          nextVoiceMode === "server"
            ? "server transcription"
            : nextVoiceMode === "browser"
            ? "browser speech fallback"
            : "voice unavailable";
        addMessage("system", `API health check passed. Voice mode: ${voiceLabel}.`);
      }

      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setNetworkState(false, message);
      lastBackendLabel = "";
      lastBridgeState = "unknown";

      if (lastHealthState !== false) {
        addTaskLog("health.error", shortText(message, 140), "bad");
      }
      lastHealthState = false;

      if (announce) {
        addMessage("system", `API health check failed: ${message}`);
      }

      return false;
    }
  };

  const askOpenMax = async (prompt) => {
    if (requestInFlight) {
      addMessage("system", "An OpenMax request is already running. Please wait.");
      addTaskLog("openmax.blocked", "Request already in flight", "warn");
      return;
    }

    requestInFlight = true;
    sendBtn.disabled = true;
    setLiveState("OpenMax thinking", "busy");
    addTaskLog("openmax.request", shortText(prompt, 180));
    const started = Date.now();

    try {
      const res = await fetch("./api/codex.php", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headersWithToken(),
        },
        body: JSON.stringify({ text: prompt }),
      });

      let json = null;
      try {
        json = await res.json();
      } catch (_error) {
        json = null;
      }

      if (!res.ok || !json.ok) {
        const error = new Error((json && json.error) || `OpenMax request failed (HTTP ${res.status})`);
        error.payload = json;
        throw error;
      }

      const reply = (json.reply || "").trim() || "(No response text returned.)";
      const metaParts = [];
      if (json.provider) metaParts.push(`via ${json.provider}`);
      if (json.model) metaParts.push(`model ${json.model}`);
      if (json.brainUsed && json.brainModel) metaParts.push(`brain ${json.brainModel}`);
      if (json.responseId) metaParts.push(`id ${json.responseId}`);
      addMessage("assistant", reply, metaParts.join(" | "));

      addTaskLog("openmax.response", shortText(reply, 170), "ok");
      addTaskLog(
        "openmax.done",
        `${json.provider || "unknown"} / ${json.model || "n/a"} in ${Date.now() - started}ms`,
        "ok"
      );

      if (json.bridgeProvider) {
        addTaskLog("backend.path", shortText(json.bridgeProvider, 150), "ok");
      }

      if (json.bridgeRequired) {
        addTaskLog("bridge.mode", "Bridge required", "ok");
      }

      if (json.bridgeAttemptError) {
        addTaskLog("bridge.error", shortText(json.bridgeAttemptError, 170), "warn");
      }

      if (json.codex && json.codex.threadId) {
        addTaskLog("codex.thread", shortText(json.codex.threadId, 150), "ok");
      }

      if (json.codex && Array.isArray(json.codex.events) && json.codex.events.length > 0) {
        const trail = json.codex.events.slice(-6).join(" -> ");
        addTaskLog("codex.events", shortText(trail, 170), "ok");
      }

      if (json.codex && json.codex.usage && typeof json.codex.usage === "object") {
        const inTokens = json.codex.usage.input_tokens ?? "-";
        const outTokens = json.codex.usage.output_tokens ?? "-";
        addTaskLog("codex.usage", `in:${inTokens} out:${outTokens}`, "ok");
      }

      if (json.brainUsed) {
        addTaskLog("brain.rewrite", shortText(json.finalPrompt || "", 170), "ok");
      } else if (json.brainError) {
        addTaskLog("brain.fallback", shortText(json.brainError, 170), "warn");
      }

      if (json.fallbackReason) {
        addTaskLog("openmax.fallback", shortText(json.fallbackReason, 170), "warn");
      }

      setLiveState("Idle", "ok");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const payload = error && typeof error === "object" && error.payload ? error.payload : null;
      addMessage("assistant", `OpenMax API error: ${message}`);
      addTaskLog("openmax.error", `${shortText(message, 170)} (${Date.now() - started}ms)`, "bad");

      if (payload && payload.bridgeRequired) {
        addTaskLog("bridge.mode", "Bridge required (fallback disabled)", "warn");
      }

      if (payload && payload.bridgeAttemptError) {
        addTaskLog("bridge.error", shortText(payload.bridgeAttemptError, 170), "bad");
      }

      if (payload && payload.codex && Array.isArray(payload.codex.events) && payload.codex.events.length > 0) {
        const trail = payload.codex.events.slice(-6).join(" -> ");
        addTaskLog("codex.events", shortText(trail, 170), "warn");
      }

      setLiveState("Error", "bad");
    } finally {
      requestInFlight = false;
      sendBtn.disabled = false;
    }
  };

  const runCommand = async (rawInput) => {
    const parsed = parseCommand(rawInput);
    if (!parsed.command) {
      return;
    }

    switch (parsed.command) {
      case "help":
        addMessage(
          "assistant",
          [
            "Commands:",
            "/openmax <prompt>  Send prompt to OpenMax (Codex alias)",
            "/codex <prompt>    Alias command (same behavior)",
            "/status          Check API health",
            "/clear           Clear chat and logs",
            "/help            Show command list",
            "",
            "Tip: plain text automatically routes to /openmax.",
          ].join("\n")
        );
        addTaskLog("command.help", "Displayed available commands", "ok");
        break;

      case "status":
        addTaskLog("command.status", "Running API health check");
        await checkApiHealth(true);
        break;

      case "clear":
        chatList.innerHTML = "";
        taskLogList.innerHTML = "";
        addMessage("system", "Chat and task logs cleared.");
        addTaskLog("command.clear", "Workspace reset", "ok");
        break;

      case "openmax":
      case "codex":
        if (!parsed.arg) {
          addMessage("assistant", "Usage: /openmax <your message>");
          addTaskLog("command.openmax", "Missing prompt", "warn");
          break;
        }
        if (parsed.command === "codex") {
          addTaskLog("command.alias", "/codex -> /openmax", "ok");
        }
        await askOpenMax(parsed.arg);
        break;

      default:
        addMessage("assistant", `Unknown command: /${parsed.command}\nUse /help for available commands.`);
        addTaskLog("command.unknown", `/${parsed.command}`, "warn");
        break;
    }
  };

  const sendComposer = async () => {
    const raw = composerInput.value.trim();
    if (!raw) {
      return;
    }

    const parsed = parseCommand(raw);
    const echo = parsed.implicit ? `/openmax ${parsed.arg}` : raw;
    addMessage("user", echo);

    composerInput.value = "";
    resizeComposer();

    await runCommand(raw);
  };

  const mmss = (ms) => {
    const total = Math.max(0, Math.floor(ms / 1000));
    const minutes = String(Math.floor(total / 60)).padStart(2, "0");
    const seconds = String(total % 60).padStart(2, "0");
    return `${minutes}:${seconds}`;
  };

  const updateTimer = () => {
    timerEl.textContent = mmss(Date.now() - startedAt);
  };

  const setRecordingUi = (recording) => {
    recordBtn.classList.toggle("is-recording", recording);
    recordBtn.textContent = recording ? "Stop Recording" : "Start Recording";
  };

  const startRecording = async () => {
    if (voiceMode === "browser") {
      await runBrowserVoiceFlow();
      return;
    }

    if (!navigator.mediaDevices || !window.MediaRecorder) {
      if (hasBrowserSpeech()) {
        addTaskLog("voice.fallback", "MediaRecorder unavailable, using browser speech", "warn");
        await runBrowserVoiceFlow();
      } else {
        addMessage("system", "This browser does not support recording.");
        addTaskLog("voice.unsupported", "MediaRecorder unavailable", "bad");
      }
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunks = [];
      audioBlob = null;
      audioPreview.hidden = true;
      transcribeBtn.disabled = true;

      mediaRecorder = new MediaRecorder(stream);
      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunks.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        audioBlob = new Blob(audioChunks, { type: mediaRecorder.mimeType || "audio/webm" });
        audioPreview.src = URL.createObjectURL(audioBlob);
        audioPreview.hidden = false;
        transcribeBtn.disabled = false;
        stream.getTracks().forEach((track) => track.stop());

        addTaskLog("voice.recorded", `${Math.round(audioBlob.size / 1024)} KB captured`, "ok");
        addMessage("system", "Voice captured. Tap Transcribe.");
      };

      mediaRecorder.start();
      startedAt = Date.now();
      timerId = window.setInterval(updateTimer, 250);
      updateTimer();
      setRecordingUi(true);
      addTaskLog("voice.start", "Recording started");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      addMessage("system", `Microphone access failed: ${message}`);
      addTaskLog("voice.error", shortText(message, 160), "bad");
    }
  };

  const stopRecording = () => {
    if (!mediaRecorder) {
      return;
    }

    mediaRecorder.stop();
    mediaRecorder = null;

    if (timerId) {
      window.clearInterval(timerId);
      timerId = null;
    }

    timerEl.textContent = "00:00";
    setRecordingUi(false);
    addTaskLog("voice.stop", "Recording stopped");
  };

  const submitTranscriptToCodex = async (transcript, meta = "voice") => {
    const clean = (transcript || "").trim();
    if (!clean) {
      addMessage("system", "No speech detected.");
      addTaskLog("transcribe.empty", "No text detected", "warn");
      return;
    }

    const command = `/openmax ${clean}`;
    addMessage("user", command, meta);

    if (autoSendVoiceEl.checked) {
      await runCommand(command);
    } else {
      composerInput.value = command;
      resizeComposer();
      composerInput.focus();
      addMessage("system", "Transcript inserted in composer.");
      addTaskLog("transcribe.inserted", "Placed in composer input", "ok");
    }
  };

  const captureBrowserSpeech = async () => {
    if (!SpeechRecognitionCtor) {
      throw new Error("Browser speech recognition is unavailable");
    }

    return new Promise((resolve, reject) => {
      const recognition = new SpeechRecognitionCtor();
      let done = false;
      let finalText = "";

      const finishResolve = (value) => {
        if (done) {
          return;
        }
        done = true;
        resolve(value);
      };

      const finishReject = (error) => {
        if (done) {
          return;
        }
        done = true;
        reject(error);
      };

      recognition.lang = "en-US";
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setLiveState("Listening", "busy");
        addTaskLog("voice.listen", "Browser speech recognition active");
      };

      recognition.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const chunk = event.results[i][0]?.transcript || "";
          if (event.results[i].isFinal) {
            finalText += `${chunk} `;
          } else {
            interim += chunk;
          }
        }

        const preview = `${finalText} ${interim}`.trim();
        if (preview) {
          composerInput.value = preview;
          resizeComposer();
        }
      };

      recognition.onerror = (event) => {
        finishReject(new Error(`Speech recognition failed: ${event.error || "unknown"}`));
      };

      recognition.onend = () => {
        const value = finalText.trim() || composerInput.value.trim();
        if (!value) {
          finishReject(new Error("No speech detected"));
          return;
        }
        finishResolve(value);
      };

      try {
        recognition.start();
      } catch (error) {
        finishReject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  };

  const runBrowserVoiceFlow = async () => {
    try {
      const transcript = await captureBrowserSpeech();
      addTaskLog("transcribe.done", "browser/webspeech", "ok");
      await submitTranscriptToCodex(transcript, "voice -> browser");
      setLiveState("Idle", "ok");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      addMessage("assistant", `Voice capture error: ${message}`);
      addTaskLog("voice.error", shortText(message, 170), "bad");
      setLiveState("Error", "bad");
    }
  };

  const shouldFallbackToBrowserSpeech = (message) => {
    const text = (message || "").toLowerCase();
    return (
      hasBrowserSpeech() &&
      (voiceMode === "browser" ||
        text.includes("no transcription api key configured") ||
        text.includes("deepgram") ||
        text.includes("openai transcription"))
    );
  };

  const transcribeAudio = async () => {
    if (!audioBlob || transcribeInFlight) {
      return;
    }

    transcribeInFlight = true;
    transcribeBtn.disabled = true;
    setLiveState("Transcribing", "busy");
    addTaskLog("transcribe.start", "Uploading audio");

    const form = new FormData();
    const ext = (audioBlob.type || "audio/webm").includes("mp4") ? "m4a" : "webm";
    form.append("audio", audioBlob, `recording.${ext}`);

    try {
      const res = await fetch("./api/transcribe.php", {
        method: "POST",
        body: form,
        headers: headersWithToken(),
      });

      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Transcription failed");
      }

      const transcript = (json.text || "").trim();
      if (!transcript) {
        addMessage("system", "No speech detected in recording.");
        addTaskLog("transcribe.empty", "No text detected", "warn");
        setLiveState("Idle", "ok");
        return;
      }

      const provider = json.provider || "unknown";
      const model = json.model || "n/a";
      addTaskLog("transcribe.done", `${provider}/${model}`, "ok");

      if (json.fallbackReason) {
        addTaskLog("transcribe.fallback", shortText(json.fallbackReason, 150), "warn");
      }

      await submitTranscriptToCodex(transcript, `voice -> ${provider}`);

      setLiveState("Idle", "ok");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (shouldFallbackToBrowserSpeech(message)) {
        addTaskLog("transcribe.fallback", "Switching to browser speech recognition", "warn");
        await runBrowserVoiceFlow();
      } else {
        addMessage("assistant", `Transcription error: ${message}`);
        addTaskLog("transcribe.error", shortText(message, 160), "bad");
        setLiveState("Error", "bad");
      }
    } finally {
      transcribeInFlight = false;
      transcribeBtn.disabled = voiceMode === "server" ? !audioBlob : true;
    }
  };

  sendBtn.addEventListener("click", () => {
    void sendComposer();
  });

  composerInput.addEventListener("input", resizeComposer);

  composerInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendComposer();
    }
  });

  quickButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const command = button.dataset.command || "";
      const action = button.dataset.action || "fill";

      if (!command) {
        return;
      }

      if (action === "run") {
        addMessage("user", command);
        addTaskLog("command.quick", command);
        void runCommand(command);
      } else {
        composerInput.value = command;
        resizeComposer();
        composerInput.focus();
        addTaskLog("command.prefill", command, "ok");
      }

      closeSidebarMobile();
    });
  });

  recordBtn.addEventListener("click", () => {
    if (mediaRecorder) {
      stopRecording();
    } else {
      void startRecording();
    }
  });

  transcribeBtn.addEventListener("click", () => {
    void transcribeAudio();
  });

  healthBtn.addEventListener("click", () => {
    void checkApiHealth(true);
  });

  clearLogsBtn.addEventListener("click", () => {
    taskLogList.innerHTML = "";
    addTaskLog("logs.cleared", "Task log cleared", "ok");
  });

  newChatBtn.addEventListener("click", () => {
    chatList.innerHTML = "";
    addMessage("assistant", "New chat started. Send /openmax <message> or record voice.");
    addTaskLog("chat.new", "Started a fresh chat", "ok");
    closeSidebarMobile();
  });

  toggleSidebarBtn.addEventListener("click", () => {
    if (appEl.classList.contains("sidebar-open")) {
      closeSidebarMobile();
    } else {
      openSidebarMobile();
    }
  });

  sidebarBackdrop.addEventListener("click", closeSidebarMobile);

  clientTokenEl.value = localStorage.getItem("codexVoiceClientToken") || "";
  clientTokenEl.addEventListener("change", () => {
    localStorage.setItem("codexVoiceClientToken", clientTokenEl.value.trim());
    addTaskLog("settings.token", "Client token updated", "ok");
  });

  autoSendVoiceEl.checked = (localStorage.getItem("codexVoiceAutoSend") || "1") === "1";
  autoSendVoiceEl.addEventListener("change", () => {
    localStorage.setItem("codexVoiceAutoSend", autoSendVoiceEl.checked ? "1" : "0");
    addTaskLog(
      "settings.autoSend",
      autoSendVoiceEl.checked ? "Enabled auto-send" : "Disabled auto-send",
      "ok"
    );
  });

  const welcome = [
    "OpenMax ready.",
    "Use /openmax for command prompts (/codex also works).",
    "Voice flow: Record -> Transcribe -> OpenMax.",
  ];
  addMessage("assistant", welcome.join("\n"));
  addTaskLog("ui.ready", "Chatbot UI initialized", "ok");

  updateVoiceModeUi(hasBrowserSpeech() ? "browser" : "none");
  resizeComposer();
  void checkApiHealth(false);
  window.setInterval(() => {
    void checkApiHealth(false);
  }, 90000);
})();
