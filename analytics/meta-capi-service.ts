import crypto from 'crypto';

/**
 * Meta Conversions API (CAPI) Service
 * Implements server-side event tracking and Advanced Matching.
 */

const API_VERSION = "v25.0";

/**
 * Hash data using SHA-256 as required by Meta for Advanced Matching.
 */
function hashData(data: string): string {
    if (!data) return "";
    return crypto.createHash('sha256').update(data.trim().toLowerCase()).digest('hex');
}

/**
 * Unified method to send server-side events to Meta.
 */
export async function sendMetaCapiEvent(
    eventName: string,
    userData: {
        email?: string;
        phone?: string;
        firstName?: string;
        lastName?: string;
        city?: string;
        clientUserAgent?: string;
        clientIpAddress?: string;
    },
    eventData: {
        value?: number;
        currency?: string;
        orderId?: string;
        contents?: any[];
    }
) {
    const pixelId = process.env.META_PIXEL_ID;
    const accessToken = process.env.META_CAPI_TOKEN;
    if (!pixelId || !accessToken) return { success: false, reason: "missing_configuration" };
    if (!/^[A-Za-z0-9_.-]{1,100}$/.test(eventName)) return { success: false, reason: "invalid_event_name" };
    if (eventData.value !== undefined && (!Number.isFinite(eventData.value) || eventData.value < 0)) {
        return { success: false, reason: "invalid_event_value" };
    }

    try {
        const payload = {
            data: [
                {
                    event_name: eventName,
                    event_time: Math.floor(Date.now() / 1000),
                    action_source: "website",
                    user_data: {
                        em: userData.email ? [hashData(userData.email)] : [],
                        ph: userData.phone ? [hashData(userData.phone)] : [],
                        fn: userData.firstName ? [hashData(userData.firstName)] : [],
                        ln: userData.lastName ? [hashData(userData.lastName)] : [],
                        ct: userData.city ? [hashData(userData.city)] : [],
                        client_user_agent: userData.clientUserAgent,
                        client_ip_address: userData.clientIpAddress,
                    },
                    custom_data: {
                        value: eventData.value,
                        currency: eventData.currency || "PLN",
                        order_id: eventData.orderId,
                        contents: eventData.contents || [],
                    }
                }
            ]
        };

        const response = await fetch(`https://graph.facebook.com/${API_VERSION}/${encodeURIComponent(pixelId)}/events`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${accessToken}` },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(15_000),
        });
        if (!response.ok) return { success: false, reason: "meta_api_error", status: response.status };
        const result = await response.json() as { events_received?: number; error?: unknown };
        if (result.error) return { success: false, reason: "meta_api_error", status: response.status };
        return { success: true, eventsReceived: result.events_received ?? 0 };

    } catch {
        return { success: false, reason: "network_error" };
    }
}
