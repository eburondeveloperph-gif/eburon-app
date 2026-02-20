import { NextRequest } from "next/server";
import { runGatewayHandler, runGatewayOptions } from "@/lib/ev/handler";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
    return runGatewayOptions(req);
}

export async function POST(req: NextRequest) {
    return runGatewayHandler(req, "calls.bulk", async () => {
        const { phoneNumberId, defaultAssistantId, jobs } = await req.json();

        if (!jobs || !Array.isArray(jobs) || jobs.length === 0) {
            throw new Error("No jobs provided for bulk processing.");
        }

        const token = env.EV_PRIVATE_TOKEN;
        if (!token) {
            throw new Error("Vapi private token is not configured.");
        }

        const results = [];

        // In a production app, we would use a queue/worker (e.g., BullMQ)
        // For this dashboard, we process them sequentially for simplicity
        for (const job of jobs) {
            try {
                const response = await fetch("https://api.vapi.ai/call", {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${token}`,
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        assistantId: job.assistantId || defaultAssistantId,
                        phoneNumberId: phoneNumberId,
                        customer: {
                            number: job.number,
                            name: job.name,
                        },
                    }),
                });

                const data = await response.json();
                results.push({ number: job.number, success: response.ok, id: data.id });
            } catch (err) {
                results.push({ number: job.number, success: false, error: "Network error" });
            }
        }

        return {
            payload: {
                success: true,
                results
            },
        };
    });
}
