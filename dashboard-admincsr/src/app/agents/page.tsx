"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Vapi from "@vapi-ai/web";

import { apiRequest } from "@/lib/client/api";
import {
  DEFAULT_AGENT,
  DEFAULT_AGENT_ID,
  DEFAULT_AGENT_PHONE,
} from "@/lib/defaultAgent";

import "./agents.css";

/* ═══════════════════════════════════════════
   Types
   ═══════════════════════════════════════════ */

interface AgentView {
  id: string;
  name: string;
  intro: string;
  description: string;
  voiceLabel: string;
  skills: string[];
  tools: string[];
  phone: string;
  phoneDirection: "inbound" | "outbound" | "both";
  status: "draft" | "deployed";
  updatedAt: string;
  kbFiles: KBFile[];
  isSample?: boolean;
}

interface KBFile {
  name: string;
  id: string;
}

interface TranscriptLine {
  role: "assistant" | "user";
  text: string;
  id: number;
}

/* ═══════════════════════════════════════════
   Prebuilt templates (mirrors Vapi quickstart)
   ═══════════════════════════════════════════ */

const PREBUILT_TEMPLATES = [
  {
    id: "customer-support",
    icon: "🎧",
    name: "Inbound Support",
    desc: "Build a technical support assistant that remembers where you left off between calls and resolves issues with empathy.",
    skills: ["Issue Resolution", "Product Knowledge", "Empathy", "Escalation"],
    tools: ["Knowledge Base Lookup", "Ticket Creator", "CRM Search"],
    voice: { provider: "vapi", voiceId: "Elliot" },
    systemPrompt:
      "You are an inbound support specialist. Help customers resolve technical issues with empathy and expertise. Track conversation context, confirm understanding, and escalate when needed.",
  },
  {
    id: "lead-qualification",
    icon: "📞",
    name: "Lead Qualification",
    desc: "Create an outbound sales agent that identifies qualified prospects, understands challenges, and schedules appointments automatically.",
    skills: ["Need Discovery", "Qualification", "Objection Handling", "Scheduling"],
    tools: ["Calendar Booking", "CRM Lookup", "Email Sender"],
    voice: { provider: "vapi", voiceId: "Elliot" },
    systemPrompt:
      "You are a lead qualification specialist. Identify business needs, qualify prospects using BANT criteria, and schedule follow-up meetings with the right sales representatives.",
  },
  {
    id: "appointment-scheduler",
    icon: "📅",
    name: "Appointment Scheduling",
    desc: "A specialized template for booking, confirming, rescheduling, or cancelling appointments with integrated calendar management.",
    skills: ["Scheduling", "Calendar Management", "Reminders", "Rescheduling"],
    tools: ["Calendar Check", "Appointment Creator", "SMS Reminder"],
    voice: { provider: "vapi", voiceId: "Elliot" },
    systemPrompt:
      "You are an appointment scheduling assistant. Help callers book, confirm, reschedule, or cancel appointments. Always confirm date, time, and contact information.",
  },
  {
    id: "medical-triage",
    icon: "🩺",
    name: "Medical Triage & Scheduling",
    desc: "Build a medical triage and scheduling assistant that can triage patients and schedule appointments for a clinic.",
    skills: ["Patient Triage", "Symptom Assessment", "Scheduling", "HIPAA Compliance"],
    tools: ["Triage Classifier", "Appointment Creator", "Patient Lookup"],
    voice: { provider: "vapi", voiceId: "Elliot" },
    systemPrompt:
      "You are a medical triage assistant. Assess patient symptoms, determine urgency levels, and schedule appropriate clinic appointments. Follow HIPAA guidelines and never provide medical diagnoses.",
  },
  {
    id: "ecommerce-orders",
    icon: "🛒",
    name: "E-commerce Order Management",
    desc: "Build an assistant that can track orders, process returns, handle exchanges, and manage customer inquiries for online stores.",
    skills: ["Order Tracking", "Returns Processing", "Exchanges", "Refunds"],
    tools: ["Order Lookup", "Return Processor", "Refund Initiator"],
    voice: { provider: "vapi", voiceId: "Elliot" },
    systemPrompt:
      "You are an e-commerce order management assistant. Help customers track orders, process returns, handle exchanges, and resolve order-related issues efficiently.",
  },
  {
    id: "property-management",
    icon: "🏢",
    name: "Property Management",
    desc: "Build a call routing workflow that dynamically routes tenant calls based on verification and inquiry type.",
    skills: ["Tenant Verification", "Call Routing", "Maintenance Requests", "Lease Inquiries"],
    tools: ["Tenant Verifier", "Maintenance Ticket", "Call Router"],
    voice: { provider: "vapi", voiceId: "Elliot" },
    systemPrompt:
      "You are a property management assistant. Verify tenant identity, handle maintenance requests, answer lease inquiries, and route calls to the appropriate department.",
  },
  {
    id: "multilingual-support",
    icon: "🌍",
    name: "Multilingual Agent",
    desc: "Build a dynamic agent with automatic language detection and real-time language switching for global customer support.",
    skills: ["Language Detection", "Real-time Translation", "Cultural Sensitivity", "Multi-region Support"],
    tools: ["Language Detector", "Translation API", "Region Lookup"],
    voice: { provider: "vapi", voiceId: "Elliot" },
    systemPrompt:
      "You are a multilingual support agent. Detect the caller's language automatically, respond in their preferred language, and provide seamless support across language barriers.",
  },
  {
    id: "support-escalation",
    icon: "⬆️",
    name: "Support Escalation",
    desc: "Build an intelligent escalation system with dynamic routing based on customer tier and issue complexity.",
    skills: ["Tier Assessment", "Dynamic Routing", "Priority Handling", "SLA Management"],
    tools: ["Customer Tier Lookup", "Escalation Router", "SLA Checker"],
    voice: { provider: "vapi", voiceId: "Elliot" },
    systemPrompt:
      "You are a support escalation agent. Assess issue complexity, determine customer tier, and route to the appropriate support level. High-priority issues should be escalated immediately.",
  },
  {
    id: "docs-agent",
    icon: "📚",
    name: "Docs Agent",
    desc: "Build a documentation agent that answers questions about your product docs, API references, and knowledge base content.",
    skills: ["Doc Search", "API Reference", "Code Examples", "Guided Walkthroughs"],
    tools: ["Knowledge Base Query", "Code Search", "Doc Linker"],
    voice: { provider: "vapi", voiceId: "Elliot" },
    systemPrompt:
      "You are a documentation assistant. Answer questions about the product using the knowledge base. Provide code examples when relevant and link to relevant documentation sections.",
  },
  {
    id: "info-collector",
    icon: "📋",
    name: "Info Collector",
    desc: "A methodical template for gathering accurate and complete information from callers through structured conversations.",
    skills: ["Data Collection", "Verification", "Form Filling", "Follow-up"],
    tools: ["Form Builder", "Data Validator", "Record Creator"],
    voice: { provider: "vapi", voiceId: "Elliot" },
    systemPrompt:
      "You are an information collection assistant. Gather required information methodically, verify accuracy, and ensure completeness before concluding the call.",
  },
];

/* ═══════════════════════════════════════════
   Map default agent to view model
   ═══════════════════════════════════════════ */

function extractSkills(prompt: string): string[] {
  const skills: string[] = [];
  if (prompt.includes("Need Discovery")) skills.push("Need Discovery");
  if (prompt.includes("Solution Alignment")) skills.push("Solution Alignment");
  if (prompt.includes("Qualification")) skills.push("Qualification Assessment");
  if (prompt.includes("Skeptical")) skills.push("Objection Handling");
  if (prompt.includes("Next Steps")) skills.push("Closing & Next Steps");
  if (prompt.includes("Scenario Handling")) skills.push("Scenario Handling");
  return skills.length > 0 ? skills : ["General Conversation"];
}

function extractTools(agent: typeof DEFAULT_AGENT): string[] {
  const tools: string[] = [];
  if (agent.backgroundDenoisingEnabled) tools.push("Background Denoising");
  if (agent.backgroundSound) tools.push(`Ambient: ${agent.backgroundSound}`);
  if (agent.transcriber) tools.push(`Transcriber: ${agent.transcriber.provider}`);
  return tools;
}

const STEPHEN_AGENT: AgentView = {
  id: DEFAULT_AGENT.id,
  name: DEFAULT_AGENT.name,
  intro: DEFAULT_AGENT.firstMessage,
  description:
    "Business development voice assistant for Eburon Tech. Identifies qualified leads, understands business challenges, and connects prospects with appropriate sales representatives.",
  voiceLabel: DEFAULT_AGENT.voice.voiceId,
  skills: extractSkills(DEFAULT_AGENT.model.messages[0].content),
  tools: extractTools(DEFAULT_AGENT),
  phone: DEFAULT_AGENT_PHONE,
  phoneDirection: "both",
  status: "deployed",
  updatedAt: DEFAULT_AGENT.updatedAt,
  kbFiles: [],
  isSample: true,
};

/* ═══════════════════════════════════════════
   Component
   ═══════════════════════════════════════════ */

export default function AgentsPage() {
  const [apiAgents, setApiAgents] = useState<AgentView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [callAgent, setCallAgent] = useState<AgentView | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => {
    apiRequest<{ agents: AgentView[] }>("/api/ev/voice/agents?sync=true")
      .then((p) => setApiAgents(p.agents))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoaded(true));
  }, []);

  const allAgents: AgentView[] = [
    STEPHEN_AGENT,
    ...apiAgents.filter((a) => a.id !== STEPHEN_AGENT.id),
  ];

  return (
    <div className="agentsPage">
      <header className="agentsHead">
        <div>
          <h1 className="agentsTitle">Agents</h1>
          <p className="agentsSubtitle">Manage draft and live agents for this org.</p>
        </div>
        <button className="createAgentBtn" onClick={() => setShowCreate(true)}>
          + Create Agent
        </button>
      </header>

      {error && <div className="agentsError">{error}</div>}

      <div className="agentsGrid">
        {allAgents.map((agent) => {
          const isExpanded = expandedId === agent.id;
          const isSample = agent.id === STEPHEN_AGENT.id || agent.isSample === true;

          return (
            <div
              key={agent.id}
              className={`agentCard${isExpanded ? " expanded" : ""}${isSample ? " sampleCard" : ""}`}
              onClick={() => !isExpanded && setExpandedId(agent.id)}
            >
              <div className="agentCardTop">
                <div>
                  <h3 className="agentCardName">{agent.name}</h3>
                  <p className="agentCardVoice">{agent.voiceLabel}</p>
                </div>
                <span className={`badge ${agent.status === "deployed" ? "live" : "draft"}`}>
                  {agent.status === "deployed" ? "● live" : agent.status}
                </span>
              </div>

              {isExpanded && (
                <AgentExpandedDetails
                  agent={agent}
                  onTryNow={() => setCallAgent(agent)}
                  onDuplicate={() => handleDuplicate(agent)}
                  onCollapse={() => setExpandedId(null)}
                />
              )}
            </div>
          );
        })}

        {loaded && allAgents.length === 0 && (
          <p className="noItems">No agents yet. Create one to get started.</p>
        )}
      </div>

      {callAgent && (
        <WebCallModal agent={callAgent} onClose={() => setCallAgent(null)} />
      )}

      {showCreate && (
        <CreateAgentModal onClose={() => setShowCreate(false)} />
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════
   Expanded agent details (sub-component)
   ═══════════════════════════════════════════ */

function AgentExpandedDetails({
  agent,
  onTryNow,
  onDuplicate,
  onCollapse,
}: {
  agent: AgentView;
  onTryNow: () => void;
  onDuplicate: () => void;
  onCollapse: () => void;
}) {
  const [kbFiles, setKbFiles] = useState<KBFile[]>(agent.kbFiles);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    Array.from(files).forEach((file) => {
      setKbFiles((prev) => [
        ...prev,
        { name: file.name, id: `local-${Date.now()}-${file.name}` },
      ]);
    });

    // Reset so same file can be re-selected
    e.target.value = "";
  };

  const removeFile = (id: string) => {
    setKbFiles((prev) => prev.filter((f) => f.id !== id));
  };

  return (
    <>
      <div className="agentDetails" onClick={(e) => e.stopPropagation()}>
        {/* Name */}
        <div className="agentDetailSection">
          <span className="agentDetailLabel">Agent Name</span>
          <span className="agentDetailValue">{agent.name}</span>
        </div>

        {/* Voice */}
        <div className="agentDetailSection">
          <span className="agentDetailLabel">Voice</span>
          <span className="agentDetailValue">{agent.voiceLabel}</span>
        </div>

        {/* Intro */}
        <div className="agentDetailSection agentDetailFull">
          <span className="agentDetailLabel">Intro / First Message</span>
          <span className="agentDetailValue">&ldquo;{agent.intro}&rdquo;</span>
        </div>

        {/* Description */}
        <div className="agentDetailSection agentDetailFull">
          <span className="agentDetailLabel">Description</span>
          <span className="agentDetailValue description">{agent.description}</span>
        </div>

        {/* Skills */}
        <div className="agentDetailSection agentDetailFull">
          <span className="agentDetailLabel">Skills</span>
          <div className="agentSkills">
            {agent.skills.length > 0
              ? agent.skills.map((s) => (
                <span key={s} className="skillPill">{s}</span>
              ))
              : <span className="noItems">No skills configured</span>}
          </div>
        </div>

        {/* Tools */}
        <div className="agentDetailSection agentDetailFull">
          <span className="agentDetailLabel">Function Tools</span>
          <div className="agentTools">
            {agent.tools.length > 0
              ? agent.tools.map((t) => (
                <span key={t} className="toolChip">{t}</span>
              ))
              : <span className="noItems">No tools added</span>}
          </div>
        </div>

        {/* Phone */}
        <div className="agentDetailSection">
          <span className="agentDetailLabel">Phone Number</span>
          <span className="agentDetailValue">
            {agent.phone || <span className="noItems">Not assigned</span>}
          </span>
        </div>

        {/* Direction */}
        <div className="agentDetailSection">
          <span className="agentDetailLabel">Call Direction</span>
          <span className="agentDetailValue capitalize">{agent.phoneDirection}</span>
        </div>

        {/* Knowledge Base */}
        <div className="agentDetailSection kbSection">
          <span className="agentDetailLabel">Knowledge Base</span>

          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.pdf,.docx,.doc,.csv,.md,.tsv,.yaml,.json,.xml,.log"
            multiple
            hidden
            onChange={handleFileUpload}
          />

          <div
            className="kbUploadZone"
            onClick={() => fileInputRef.current?.click()}
          >
            <div className="kbUploadIcon">📂</div>
            <p className="kbUploadText">Click to upload knowledge base files</p>
            <p className="kbUploadHint">.txt, .pdf, .docx, .csv, .md, .json, .xml — max 300KB each</p>
          </div>

          {kbFiles.length > 0 && (
            <div className="kbFileList">
              {kbFiles.map((f) => (
                <span key={f.id} className="kbFile">
                  📄 {f.name}
                  <button
                    className="kbFileRemove"
                    onClick={() => removeFile(f.id)}
                    title="Remove file"
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="agentActions" onClick={(e) => e.stopPropagation()}>
        <button className="tryBtn" onClick={onTryNow}>
          🎙 Try Now
        </button>
        <button className="dupBtn" onClick={onDuplicate}>
          ⧉ Duplicate
        </button>
        <button className="collapseBtn" onClick={onCollapse}>
          ▲ Collapse
        </button>
      </div>
    </>
  );
}

/* ═══════════════════════════════════════════
   Duplicate handler
   ═══════════════════════════════════════════ */

function handleDuplicate(agent: AgentView) {
  const name = prompt("Name for the duplicated agent:", `${agent.name} (Copy)`);
  if (!name) return;

  apiRequest<{ agent: AgentView }>("/api/ev/voice/agents", {
    method: "POST",
    body: JSON.stringify({
      name,
      intro: agent.intro,
      systemPrompt: agent.description,
      autoCreateRemote: true,
    }),
  })
    .then(() => window.location.reload())
    .catch((e: Error) => alert(`Duplicate failed: ${e.message}`));
}

/* ═══════════════════════════════════════════
   Web Call Modal — uses @vapi-ai/web
   ═══════════════════════════════════════════ */

function WebCallModal({ agent, onClose }: { agent: AgentView; onClose: () => void }) {
  const [status, setStatus] = useState<"idle" | "connecting" | "active">("idle");
  const [volume, setVolume] = useState(0);
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);
  const vapiRef = useRef<Vapi | null>(null);
  const txIdRef = useRef(0);
  const txContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    txContainerRef.current?.scrollTo({ top: txContainerRef.current.scrollHeight, behavior: "smooth" });
  }, [transcript]);

  const startCall = useCallback(() => {
    const pubKey = process.env.NEXT_PUBLIC_EV_WEB_KEY;
    if (!pubKey) {
      alert("Public API key (NEXT_PUBLIC_EV_WEB_KEY) is not configured.");
      return;
    }

    const vapi = new Vapi(pubKey);
    vapiRef.current = vapi;
    setStatus("connecting");

    vapi.on("call-start", () => setStatus("active"));
    vapi.on("call-end", () => {
      setStatus("idle");
      vapiRef.current = null;
    });
    vapi.on("volume-level", (v) => setVolume(v));
    vapi.on("error", (err) => {
      console.error("Vapi error:", err);
      setStatus("idle");
    });

    vapi.on("message", (msg: Record<string, unknown>) => {
      if (msg.type === "transcript" && typeof msg.transcript === "string" && msg.transcriptType === "final") {
        const role = (msg.role as string) === "assistant" ? "assistant" : "user";
        setTranscript((prev) => [
          ...prev,
          { role, text: msg.transcript as string, id: ++txIdRef.current },
        ]);
      }
    });

    const assistantId = agent.id === DEFAULT_AGENT_ID ? DEFAULT_AGENT_ID : agent.id;
    vapi.start(assistantId);
  }, [agent]);

  const endCall = useCallback(() => {
    vapiRef.current?.stop();
    setStatus("idle");
  }, []);

  useEffect(() => {
    return () => {
      vapiRef.current?.stop();
    };
  }, []);

  return (
    <div className="modalOverlay" onClick={onClose}>
      <div className="callModal" onClick={(e) => e.stopPropagation()}>
        <div className="callModalHead">
          <h2 className="callModalTitle">🎙 Try &ldquo;{agent.name}&rdquo;</h2>
          <button className="callModalClose" onClick={onClose}>✕</button>
        </div>

        <div className="callStatus">
          <span className={`callStatusDot ${status}`} />
          <span className="callStatusLabel">
            {status === "idle" && "Ready to call"}
            {status === "connecting" && "Connecting…"}
            {status === "active" && "Call in progress"}
          </span>
          {status === "active" && (
            <div className="volumeBar">
              <div className="volumeFill" data-volume={Math.min(volume * 100, 100)} />
            </div>
          )}
        </div>

        <div className="callTranscript" ref={txContainerRef}>
          {transcript.length === 0 && (
            <p className="noItems">Transcript will appear here during the call…</p>
          )}
          {transcript.map((line) => (
            <div key={line.id} className={`txLine ${line.role}`}>
              <div className="txRole">{line.role}</div>
              {line.text}
            </div>
          ))}
        </div>

        <div className="callActions">
          {status === "idle" && (
            <button className="startCallBtn" onClick={startCall}>
              Start Call
            </button>
          )}
          {status === "connecting" && (
            <button className="startCallBtn" disabled>
              Connecting…
            </button>
          )}
          {status === "active" && (
            <button className="endCallBtn" onClick={endCall}>
              End Call
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════
   Create Agent Modal — template picker
   ═══════════════════════════════════════════ */

function CreateAgentModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("New Assistant");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const handleCreate = async () => {
    if (!name.trim()) return;
    setCreating(true);

    const template = PREBUILT_TEMPLATES.find((t) => t.id === selectedId);

    try {
      await apiRequest("/api/ev/voice/agents", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          intro: template
            ? `Hello, this is ${name.trim()}. How can I help you today?`
            : "Hello! How can I assist you?",
          systemPrompt: template?.systemPrompt ?? "You are a helpful voice assistant.",
          autoCreateRemote: true,
        }),
      });
      window.location.reload();
    } catch (e) {
      alert(`Failed to create agent: ${(e as Error).message}`);
      setCreating(false);
    }
  };

  return (
    <div className="modalOverlay" onClick={onClose}>
      <div className="templateModal" onClick={(e) => e.stopPropagation()}>
        <h2 className="templateModalTitle">Choose a template</h2>
        <p className="templateModalSub">
          Pick a quickstart template or start from scratch. You can customize everything after creation.
        </p>

        <div className="templateNameField">
          <span className="templateNameLabel">
            Assistant Name{" "}
            <span className="templateNameHint">(This can be adjusted at any time after creation.)</span>
          </span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Support Bot"
          />
        </div>

        <button
          className={`templateBlank${selectedId === null ? " selected" : ""}`}
          onClick={() => setSelectedId(null)}
        >
          <span className="templateBlankIcon">⊕</span>
          <div>
            <p className="templateBlankName">Blank Template</p>
            <p className="templateBlankDesc">
              A blank slate with minimal configuration. It&apos;s a starting point for creating your custom assistant.
            </p>
          </div>
        </button>

        <p className="templateSectionLabel">Quickstart</p>
        <div className="templateGrid">
          {PREBUILT_TEMPLATES.map((t) => (
            <button
              key={t.id}
              className={`templateCard${selectedId === t.id ? " selected" : ""}`}
              onClick={() => setSelectedId(t.id)}
            >
              <div className="templateIcon">{t.icon}</div>
              <p className="templateCardName">{t.name}</p>
              <p className="templateCardDesc">{t.desc}</p>
            </button>
          ))}
        </div>

        <div className="templateActions">
          <button className="templateCloseBtn" onClick={onClose}>
            Close
          </button>
          <button
            className="templateCreateBtn"
            disabled={creating || !name.trim()}
            onClick={handleCreate}
          >
            {creating ? "Creating…" : "Create Assistant"}
          </button>
        </div>
      </div>
    </div>
  );
}
