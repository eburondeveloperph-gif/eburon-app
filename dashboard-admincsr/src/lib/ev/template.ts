import type { Agent, VoiceCatalog } from "@prisma/client";

type AgentInputLike = Pick<Agent, "name" | "intro" | "systemPrompt">;

export function buildAssistantTemplate(agent: AgentInputLike, voice: VoiceCatalog) {
  return {
    name: agent.name,
    firstMessage: agent.intro,
    model: {
      provider: "openai",
      model: "gpt-4o-mini",
      messages: [{ role: "system", content: agent.systemPrompt }],
      temperature: 0.4,
    },
    transcriber: {
      provider: "deepgram",
      model: "nova-3",
      language: "en-US",
    },
    voice: {
      provider: voice.upstreamProvider,
      voiceId: voice.upstreamVoiceId,
    },
    endCallMessage: "Thanks for calling Eburon Voice. Goodbye.",
    recordingEnabled: true,
    maxDurationSeconds: 900,
  };
}
