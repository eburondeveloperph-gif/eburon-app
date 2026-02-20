(() => {
  const chatEl = document.getElementById("chat");
  const logsEl = document.getElementById("logs");
  const composerEl = document.getElementById("composer");
  const inputEl = document.getElementById("messageInput");
  const sendBtnEl = document.getElementById("sendBtn");
  const voiceBtnEl = document.getElementById("voiceBtn");
  const statusTextEl = document.getElementById("statusText");
  const statusDotEl = document.getElementById("statusDot");
  const messageTemplate = document.getElementById("messageTemplate");

  const sessionKey = "eburon_codex_session_id";
  let sessionId = localStorage.getItem(sessionKey);
  if (!sessionId) {
    sessionId = `web-${crypto.randomUUID()}`;
    localStorage.setItem(sessionKey, sessionId);
  }

  let running = false;
  let recognition = null;
  let listening = false;

  addMessage("assistant", "Codex is ready. Ask a coding or ops task.", false);
  appendLog(`session: ${sessionId}`);

  function setStatus(text, busy) {
    statusTextEl.textContent = text;
    statusDotEl.classList.toggle("busy", Boolean(busy));
  }

  function appendLog(line) {
    const stamp = new Date().toLocaleTimeString();
    logsEl.textContent += `[${stamp}] ${line}\n`;
    logsEl.scrollTop = logsEl.scrollHeight;
  }

  function addMessage(role, text, streaming) {
    const node = messageTemplate.content.firstElementChild.cloneNode(true);
    const roleEl = node.querySelector(".role");
    const bubbleEl = node.querySelector(".bubble");

    node.classList.add(role);
    roleEl.textContent = role === "user" ? "You" : "Codex";
    bubbleEl.textContent = text;
    if (streaming) {
      node.classList.add("streaming");
    }
    chatEl.appendChild(node);
    chatEl.scrollTop = chatEl.scrollHeight;
    return {
      element: node,
      setText(value) {
        bubbleEl.textContent = value;
        chatEl.scrollTop = chatEl.scrollHeight;
      },
      setStreaming(enabled) {
        node.classList.toggle("streaming", Boolean(enabled));
      },
    };
  }

  async function sendMessage(rawMessage) {
    const message = String(rawMessage || "").trim();
    if (!message || running) {
      return;
    }

    running = true;
    setStatus("Running", true);
    sendBtnEl.disabled = true;
    addMessage("user", message, false);
    inputEl.value = "";

    const assistant = addMessage("assistant", "Thinking...", true);
    let finalText = "";
    let exitCode = null;

    try {
      const response = await fetch("/api/codex/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ sessionId, message }),
      });

      if (!response.ok || !response.body) {
        const errorPayload = await response.json().catch(() => ({}));
        throw new Error(errorPayload.error || `HTTP ${response.status}`);
      }

      const streamSession = response.headers.get("x-session-id");
      if (streamSession && streamSession !== sessionId) {
        sessionId = streamSession;
        localStorage.setItem(sessionKey, sessionId);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        while (true) {
          const newlineIndex = buffer.indexOf("\n");
          if (newlineIndex === -1) {
            break;
          }

          const line = buffer.slice(0, newlineIndex).trim();
          buffer = buffer.slice(newlineIndex + 1);
          if (!line) {
            continue;
          }

          let packet;
          try {
            packet = JSON.parse(line);
          } catch (_error) {
            appendLog(`invalid packet: ${line}`);
            continue;
          }

          if (packet.type === "assistant_delta") {
            finalText = packet.text || "";
            assistant.setText(finalText);
            continue;
          }

          if (packet.type === "stderr") {
            appendLog(`stderr: ${packet.text}`);
            continue;
          }

          if (packet.type === "event") {
            const type = packet.event && packet.event.type ? packet.event.type : "event";
            appendLog(`event: ${type}`);
            continue;
          }

          if (packet.type === "done") {
            exitCode = packet.exitCode;
            if (!finalText && packet.text) {
              finalText = packet.text;
            }
            continue;
          }

          appendLog(JSON.stringify(packet));
        }
      }

      if (!finalText) {
        finalText = "Codex finished without a text reply.";
      }
      assistant.setText(finalText);
      assistant.setStreaming(false);
      appendLog(`done: exit=${exitCode}`);
      setStatus("Idle", false);
    } catch (error) {
      assistant.setText(`Error: ${error.message}`);
      assistant.setStreaming(false);
      appendLog(`error: ${error.message}`);
      setStatus("Error", false);
    } finally {
      running = false;
      sendBtnEl.disabled = false;
      inputEl.focus();
    }
  }

  composerEl.addEventListener("submit", (event) => {
    event.preventDefault();
    void sendMessage(inputEl.value);
  });

  inputEl.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage(inputEl.value);
    }
  });

  function setupSpeech() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      voiceBtnEl.disabled = true;
      voiceBtnEl.textContent = "Voice N/A";
      appendLog("voice: browser speech recognition unavailable");
      return;
    }

    recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.interimResults = true;
    recognition.continuous = false;

    let finalTranscript = "";

    recognition.onstart = () => {
      listening = true;
      voiceBtnEl.classList.add("listening");
      voiceBtnEl.textContent = "Stop";
      setStatus("Listening", true);
    };

    recognition.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const transcript = event.results[i][0].transcript || "";
        if (event.results[i].isFinal) {
          finalTranscript += transcript;
        } else {
          interim += transcript;
        }
      }
      inputEl.value = `${finalTranscript} ${interim}`.trim();
    };

    recognition.onerror = (event) => {
      appendLog(`voice error: ${event.error || "unknown"}`);
    };

    recognition.onend = () => {
      listening = false;
      voiceBtnEl.classList.remove("listening");
      voiceBtnEl.textContent = "Voice";
      if (!running) {
        setStatus("Idle", false);
      }
      const text = inputEl.value.trim();
      if (text) {
        void sendMessage(text);
      }
      finalTranscript = "";
    };

    voiceBtnEl.addEventListener("click", () => {
      if (running) {
        return;
      }
      if (!listening) {
        finalTranscript = "";
        recognition.start();
      } else {
        recognition.stop();
      }
    });
  }

  setupSpeech();
  setStatus("Idle", false);
})();
