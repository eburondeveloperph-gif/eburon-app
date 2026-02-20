import { NextRequest } from "next/server";
import { runGatewayHandler, runGatewayOptions } from "@/lib/ev/handler";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
    return runGatewayOptions(req);
}

export async function POST(req: NextRequest) {
    return runGatewayHandler(req, "calls.outbound", async () => {
        const { assistantId, phoneNumberId, customerNumber } = await req.json();

        if (!assistantId || !phoneNumberId || !customerNumber) {
            throw new Error("Missing required call parameters: assistantId, phoneNumberId, customerNumber");
        }

        const token = env.EV_PRIVATE_TOKEN;
        if (!token) {
            throw new Error("Vapi private token is not configured.");
        }

        const response = await fetch("https://api.vapi.ai/call", {
            method: "POST",
            headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                assistantId,
                phoneNumberId,
                customer: {
                    number: customerNumber,
                },
            }),
        });

        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(`Vapi Outbound Call Error: ${JSON.stringify(errorData)}`);
        }

        const callResult = await response.json();

        return {
            payload: {
                success: true,
                callId: callResult.id,
                status: callResult.status,
            },
        };
    });
}
