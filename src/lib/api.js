const API_URL = (import.meta.env.VITE_TICKETNI_API || "").replace(/\/+$/, "");
export const ORGANIZER_SLUG = (import.meta.env.VITE_ORGANIZER_SLUG || "mzm-records").trim();

function buildApiUrl(path, params = {}) {
    const searchParams = new URLSearchParams();
    searchParams.set("organizer_slug", ORGANIZER_SLUG);

    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null && value !== "") {
            searchParams.set(key, String(value));
        }
    }

    return `${API_URL}${path}?${searchParams.toString()}`;
}

function matchesOrganizer(event) {
    const slug = event?.organizer_slug ?? event?.organizer?.slug;
    if (typeof slug !== "string" || slug.trim() === "") {
        return true;
    }

    return slug.trim().toLowerCase() === ORGANIZER_SLUG.toLowerCase();
}

function getOrderAccessToken(orderId, fallbackToken) {
    let storedToken = null;
    try {
        storedToken = orderId
            ? window.localStorage.getItem(`ticketni_token_${orderId}`)
            : null;
        storedToken ||= window.localStorage.getItem("ticketni_order_access_token");
    } catch (storageError) {
        console.warn("Could not read the saved local order authorization token.", storageError);
    }

    if (!storedToken) {
        try {
            storedToken = window.sessionStorage.getItem("ticketni_order_access_token");
        } catch (storageError) {
            console.warn("Could not read the saved session order authorization token.", storageError);
        }
    }

    const token = storedToken || fallbackToken;
    if (!token) {
        console.warn("Order access token is missing; sending the request with its order identifier only.");
    }

    return token;
}

export async function getEvents() {
    const response = await fetch(buildApiUrl("/api/events"));

    if (!response.ok) {
        throw new Error("Failed to fetch events");
    }

    const data = await response.json();
    return Array.isArray(data) ? data.filter(matchesOrganizer) : data;
}

export async function getEvent(id) {
    const response = await fetch(buildApiUrl(`/api/events/${encodeURIComponent(id)}`));

    if (!response.ok) {
        throw new Error("Failed to fetch event");
    }

    const data = await response.json();
    if (!matchesOrganizer(data)) {
        throw new Error("Event not found");
    }

    return data;
}

export async function preregisterEvent(id, payload) {
    const response = await fetch(
        buildApiUrl(`/api/events/${encodeURIComponent(id)}/preregister`),
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        }
    );

    if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        const detail = Array.isArray(errorData?.detail)
            ? errorData.detail.map((item) => item.msg).join(", ")
            : errorData?.detail;
        throw new Error(detail || "Failed to preregister for event");
    }

    return response.json().catch(() => null);
}

export async function createOrder(orderData) {
    const response = await fetch(buildApiUrl("/api/orders"), {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(orderData),
    });

    if (!response.ok) {
        throw new Error("Failed to create order");
    }

    return response.json();
}

export async function getPaymentInfo(token) {
    const accessToken = getOrderAccessToken(null, token);
    const response = await fetch(buildApiUrl("/api/payment-info"), {
        headers: accessToken ? { "X-Order-Access-Token": accessToken } : {},
    });

    if (!response.ok) {
        throw new Error("Failed to fetch payment info");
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
        throw new Error("Failed to upload receipt");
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
        throw new Error("Failed to fetch order");
    }

    return response.json();
}