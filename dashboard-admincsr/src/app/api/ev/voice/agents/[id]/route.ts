import { NextRequest } from "next/server";

import { prisma } from "@/lib/db";
import { runGatewayHandler, runGatewayOptions } from "@/lib/ev/handler";
import { serializeAgent } from "@/lib/ev/serializers";
import { buildAssistantTemplate } from "@/lib/ev/template";
import { agentInputSchema, rejectForbiddenKeys } from "@/lib/ev/validation";
import { upstream } from "@/lib/ev/vapi-client";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return runGatewayOptions(req);
}

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  return runGatewayHandler(req, "agents.list", async ({ tenant }) => {
    const { id } = await context.params;

    const agent = await prisma.agent.findFirst({
      where: { id, orgId: tenant.org.id },
      include: { voice: true },
    });

    if (!agent) {
      throw Object.assign(new Error("Agent not found."), { status: 404 });
    }

    return {
      payload: {
        agent: serializeAgent(agent),
      },
      resourceId: agent.id,
    };
  });
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  return runGatewayHandler(req, "agents.update", async ({ tenant }) => {
    const { id } = await context.params;
    const raw = (await req.json()) as Record<string, unknown>;
    rejectForbiddenKeys(raw);

    const parsed = agentInputSchema.parse(raw);

    const existing = await prisma.agent.findFirst({
      where: { id, orgId: tenant.org.id },
      include: { voice: true },
    });

    if (!existing) {
      throw Object.assign(new Error("Agent not found."), { status: 404 });
    }

    if (existing.isLocked && existing.status === "deployed") {
      throw Object.assign(new Error("This deployed agent is locked. Use redeploy workflow."), { status: 409 });
    }

    const voice = await prisma.voiceCatalog.findFirst({ where: { id: parsed.voiceId, isApproved: true } });

    if (!voice) {
      throw Object.assign(new Error("Selected voice is not approved."), { status: 400 });
    }

    if (existing.vapiAssistantId) {
      await upstream.updateAssistant(
        existing.vapiAssistantId,
        buildAssistantTemplate(
          {
            name: parsed.name,
            intro: parsed.intro,
            systemPrompt: parsed.systemPrompt,
          },
          voice,
        ),
      );
    }

    const updated = await prisma.agent.update({
      where: { id: existing.id },
      data: {
        name: parsed.name,
        intro: parsed.intro,
        systemPrompt: parsed.systemPrompt,
        voiceId: parsed.voiceId,
        vapiAssistantId: existing.vapiAssistantId,
      },
      include: { voice: true },
    });

    return {
      payload: {
        agent: serializeAgent(updated),
      },
      resourceId: updated.id,
    };
  });
}
