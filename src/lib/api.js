const API_URL = (import.meta.env.VITE_TICKETNI_API || "").replace(/\/+$/, "");
export const ORGANIZER_SLUG = (import.meta.env.VITE_ORGANIZER_SLUG || "mzm-records").trim();

const ORDER_TOKEN_KEY = "ticketni_order_access_token";

function buildApiUrl(path, params = {}, organizerOverride) {
    const searchParams = new URLSearchParams();
    const activeSlug = (organizerOverride ?? ORGANIZER_SLUG ?? "").trim();
    if (activeSlug) {
        searchParams.set("organizer_slug", activeSlug);
    }

    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null && value !== "") {
            searchParams.set(key, String(value));
        }
    }

    const query = searchParams.toString();
    return query ? `${API_URL}${path}?${query}` : `${API_URL}${path}`;
}

function matchesOrganizer(event, organizerOverride) {
    const activeSlug = (organizerOverride ?? ORGANIZER_SLUG ?? "").trim().toLowerCase();
    if (!activeSlug) {
        return true;
    }

    const slugCandidates = [];
    if (typeof event?.organizer_slug === "string" && event.organizer_slug.trim()) {
        slugCandidates.push(event.organizer_slug.trim().toLowerCase());
    }
    if (typeof event?.organizer?.slug === "string" && event.organizer.slug.trim()) {
        slugCandidates.push(event.organizer.slug.trim().toLowerCase());
    }
    if (Array.isArray(event?.organizer_slugs)) {
        for (const s of event.organizer_slugs) {
            if (typeof s === "string" && s.trim()) {
                slugCandidates.push(s.trim().toLowerCase());
            }
        }
    }

    if (slugCandidates.length === 0) {
        return true;
    }

    return slugCandidates.includes(activeSlug);
}

async function parseErrorDetail(response, fallbackMessage) {
    const errorData = await response.json().catch(() => null);
    const detail = Array.isArray(errorData?.detail)
        ? errorData.detail.map((item) => item.msg || item).join(", ")
        : errorData?.detail;
    const error = new Error(detail || fallbackMessage);
    error.status = response.status;
    error.detail = detail || null;
    return error;
}

export function saveOrderAccessToken(token, orderId) {
    if (typeof token !== "string" || token.trim().length === 0) {
        return;
    }
    const cleanToken = token.trim();
    try {
        window.sessionStorage.setItem(ORDER_TOKEN_KEY, cleanToken);
    } catch (storageError) {
        console.warn("Could not persist order access token in sessionStorage.", storageError);
    }
    try {
        window.localStorage.setItem(ORDER_TOKEN_KEY, cleanToken);
        if (orderId) {
            window.localStorage.setItem(`ticketni_token_${orderId}`, cleanToken);
        }
    } catch (storageError) {
        console.warn("Could not persist order access token in localStorage.", storageError);
    }
}

export function getOrderAccessToken(orderId, fallbackToken) {
    if (typeof fallbackToken === "string" && fallbackToken.trim()) {
        return fallbackToken.trim();
    }

    let storedToken = null;
    try {
        storedToken = window.sessionStorage.getItem(ORDER_TOKEN_KEY);
    } catch (storageError) {
        console.warn("Could not read session order authorization token.", storageError);
    }

    if (!storedToken) {
        try {
            storedToken = orderId
                ? window.localStorage.getItem(`ticketni_token_${orderId}`)
                : null;
            storedToken ||= window.localStorage.getItem(ORDER_TOKEN_KEY);
        } catch (storageError) {
            console.warn("Could not read local order authorization token.", storageError);
        }
    }

    return storedToken || null;
}

export async function getEvents(organizerSlug) {
    const response = await fetch(buildApiUrl("/api/events", {}, organizerSlug));

    if (!response.ok) {
        throw await parseErrorDetail(response, "Failed to fetch events");
    }

    const data = await response.json();
    return Array.isArray(data)
        ? data.filter((ev) => matchesOrganizer(ev, organizerSlug))
        : data;
}

export async function getEvent(id, organizerSlug) {
    const response = await fetch(
        buildApiUrl(`/api/events/${encodeURIComponent(id)}`, {}, organizerSlug)
    );

    if (!response.ok) {
        throw await parseErrorDetail(response, "Failed to fetch event");
    }

    const data = await response.json();
    if (!matchesOrganizer(data, organizerSlug)) {
        const error = new Error("Event not found");
        error.status = 404;
        throw error;
    }

    return data;
}

export async function preregisterEvent(id, payload, organizerSlug) {
    const response = await fetch(
        buildApiUrl(`/api/events/${encodeURIComponent(id)}/preregister`, {}, organizerSlug),
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        }
    );

    if (!response.ok) {
        throw await parseErrorDetail(response, "Failed to preregister for event");
    }

    return response.json().catch(() => null);
}

export async function createOrder(orderData, existingToken) {
    const accessToken = getOrderAccessToken(null, existingToken);
    const headers = {
        "Content-Type": "application/json",
        ...(accessToken ? { "X-Order-Access-Token": accessToken } : {}),
    };

    const response = await fetch(buildApiUrl("/api/orders"), {
        method: "POST",
        headers,
        body: JSON.stringify(orderData),
    });

    if (!response.ok) {
        throw await parseErrorDetail(response, "Failed to create order");
    }

    return response.json();
}

export async function getPaymentInfo(token) {
    const accessToken = getOrderAccessToken(null, token);
    const response = await fetch(buildApiUrl("/api/payment-info"), {
        headers: accessToken ? { "X-Order-Access-Token": accessToken } : {},
    });

    if (!response.ok) {
        throw await parseErrorDetail(response, "Failed to fetch payment info");
    }

    return response.json();
}

export async function getOrder(orderId, token) {
    const accessToken = getOrderAccessToken(orderId, token);
    const response = await fetch(
        buildApiUrl(`/api/orders/${encodeURIComponent(orderId)}`),
        {
            headers: accessToken ? { "X-Order-Access-Token": accessToken } : {},
        }
    );

    if (!response.ok) {
        throw await parseErrorDetail(response, "Failed to fetch order");
    }

    return response.json();
}

export async function uploadReceipt(orderId, file, token) {
    const formData = new FormData();
    formData.append("file", file);

    const accessToken = getOrderAccessToken(orderId, token);
    const response = await fetch(
        buildApiUrl(`/api/orders/${encodeURIComponent(orderId)}/upload-receipt`),
        {
            method: "POST",
            headers: accessToken ? { "X-Order-Access-Token": accessToken } : {},
            body: formData,
        }
    );

    if (!response.ok) {
        throw await parseErrorDetail(response, "Failed to upload receipt");
    }

    return response.json();
}

export async function getOrderTickets(orderId, token) {
    const accessToken = getOrderAccessToken(orderId, token);
    const response = await fetch(
        buildApiUrl(`/api/orders/${encodeURIComponent(orderId)}/tickets`),
        {
            headers: accessToken ? { "X-Order-Access-Token": accessToken } : {},
        }
    );

    if (!response.ok) {
        throw await parseErrorDetail(response, "Failed to fetch order tickets");
    }

    return response.json();
}

export async function getTicketQrBlob(orderId, ticketId, token) {
    const accessToken = getOrderAccessToken(orderId, token);
    const response = await fetch(
        buildApiUrl(
            `/api/orders/${encodeURIComponent(orderId)}/tickets/${encodeURIComponent(ticketId)}/qr.png`
        ),
        {
            headers: accessToken ? { "X-Order-Access-Token": accessToken } : {},
        }
    );

    if (!response.ok) {
        throw await parseErrorDetail(response, "Failed to fetch ticket QR");
    }

    return response.blob();
}

export async function getTicketPdfBlob(orderId, ticketId, token) {
    const accessToken = getOrderAccessToken(orderId, token);
    const response = await fetch(
        buildApiUrl(
            `/api/orders/${encodeURIComponent(orderId)}/tickets/${encodeURIComponent(ticketId)}/pdf`
        ),
        {
            headers: accessToken ? { "X-Order-Access-Token": accessToken } : {},
        }
    );

    if (!response.ok) {
        throw await parseErrorDetail(response, "Failed to download ticket PDF");
    }

    return response.blob();
}