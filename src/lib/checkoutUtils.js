export const CART_STORAGE_KEY = "ticketni_cart";
export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;
export const ALLOWED_RECEIPT_MIME = ["image/jpeg", "image/png", "application/pdf"];
export const ALLOWED_RECEIPT_EXT = [".jpg", ".jpeg", ".png", ".pdf"];

export const DEFAULT_BANK_ACCOUNTS = [
    {
        id: "lafise",
        name: "Lafise Bank",
        enabled: true,
        account_holder: "ILYAR MUNOZ",
        account_number: "134227062",
        account_type: "Cuenta corriente",
        currency: "USD",
    },
    {
        id: "bac",
        name: "BAC Credomatic",
        enabled: true,
        account_holder: "ILYAR MUNOZ",
        account_number: "372810804",
        account_type: "Cuenta corriente",
        currency: "NIO",
    },
    {
        id: "banpro",
        name: "Banpro",
        enabled: true,
        account_holder: "ILYAR MUNOZ",
        account_number: "10020100112233",
        account_type: "Cuenta de ahorro",
        currency: "NIO",
    },
];

export const BANKS = DEFAULT_BANK_ACCOUNTS.reduce((acc, bank) => {
    acc[bank.id] = bank;
    return acc;
}, {});

export function normalizeEmail(email) {
    return String(email || "").trim().toLowerCase();
}

export function formatBankCurrency(currency) {
    const normalized = String(currency || "NIO").trim().toUpperCase();
    if (normalized === "USD" || normalized === "UDS") {
        return "USD";
    }
    return "NIO";
}

export function normalizeBankAccount(raw, fallbackId = "") {
    if (!raw || typeof raw !== "object") {
        return null;
    }

    const id = String(raw.id ?? raw.code ?? raw.key ?? raw.bank ?? fallbackId)
        .trim()
        .toLowerCase();
    if (!id) {
        return null;
    }

    const name = raw.name ?? raw.bank_name ?? raw.bank ?? id.toUpperCase();
    const account_holder = raw.account_holder ?? raw.account_name ?? raw.owner ?? raw.holder_name ?? "";
    const account_number = raw.account_number ?? raw.account ?? raw.number ?? "";
    const account_type = raw.account_type ?? raw.type ?? "";
    const currency = formatBankCurrency(raw.currency);
    const enabled = raw.enabled !== false;

    return {
        id,
        name,
        enabled,
        account_holder,
        account_number,
        account_type,
        currency,
    };
}

export function extractEnabledBankAccounts(eventData) {
    if (Array.isArray(eventData?.bank_accounts)) {
        return eventData.bank_accounts
            .map((item) => normalizeBankAccount(item))
            .filter((b) => b && b.enabled);
    }

    if (eventData?.bank_accounts && typeof eventData.bank_accounts === "object") {
        return Object.entries(eventData.bank_accounts)
            .map(([key, item]) => normalizeBankAccount(item, key))
            .filter((b) => b && b.enabled);
    }

    return DEFAULT_BANK_ACCOUNTS;
}

export function formatMoney(amount, currency = "NIO") {
    const num = Number(amount || 0);
    const cur = String(currency || "NIO").trim().toUpperCase();
    if (cur === "USD") {
        const formatted = new Intl.NumberFormat("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        }).format(num);
        return `$${formatted} USD`;
    }

    const hasDecimals = Math.abs(num - Math.round(num)) > 0.001;
    return new Intl.NumberFormat("es-NI", {
        style: "currency",
        currency: "NIO",
        minimumFractionDigits: hasDecimals ? 2 : 0,
        maximumFractionDigits: 2,
    }).format(num);
}

export function formatNioEquivalent(usdAmount, exchangeRate) {
    const rate = Number(exchangeRate || 0);
    if (!Number.isFinite(rate) || rate <= 0) {
        return null;
    }

    const nio = Number(usdAmount || 0) * rate;
    const formatted = new Intl.NumberFormat("es-NI", {
        style: "currency",
        currency: "NIO",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(nio);
    return `≈ ${formatted}`;
}

export function formatDate(iso, lang = "es") {
    if (!iso) {
        return "";
    }
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) {
        return "";
    }
    return parsed.toLocaleString(lang === "es" ? "es-NI" : "en-US", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

export function resolveEventOrganizers(event) {
    if (Array.isArray(event?.organizers)) {
        const valid = event.organizers.filter((o) => o && o.name);
        if (valid.length > 0) {
            return valid;
        }
    }
    if (event?.organizer?.name) {
        return [event.organizer];
    }
    return [];
}

export function getInitials(name) {
    const clean = String(name || "").trim();
    if (!clean) {
        return "MZ";
    }
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
        return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
}

export function getCart() {
    try {
        const raw = window.sessionStorage.getItem(CART_STORAGE_KEY);
        if (!raw) {
            return null;
        }
        const parsed = JSON.parse(raw);
        if (!parsed || !parsed.event_id || !Array.isArray(parsed.items) || parsed.items.length === 0) {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

export function saveCart(cart) {
    try {
        window.sessionStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch (storageError) {
        console.warn("Could not persist cart in sessionStorage.", storageError);
    }
}

export function clearCart() {
    try {
        window.sessionStorage.removeItem(CART_STORAGE_KEY);
    } catch (storageError) {
        console.warn("Could not clear cart from sessionStorage.", storageError);
    }
}

export function validateReceiptFile(file) {
    if (!file) {
        return { valid: false, reason: "missing" };
    }

    const name = String(file.name || "").toLowerCase();
    const type = String(file.type || "").toLowerCase();
    const hasAllowedExt = ALLOWED_RECEIPT_EXT.some((ext) => name.endsWith(ext));
    const hasAllowedMime = ALLOWED_RECEIPT_MIME.includes(type);

    if (!hasAllowedExt && !hasAllowedMime) {
        return { valid: false, reason: "type" };
    }

    if (file.size > MAX_RECEIPT_BYTES) {
        return { valid: false, reason: "size" };
    }

    return { valid: true, reason: null };
}

export async function copyToClipboard(text) {
    const value = String(text ?? "").trim();
    if (!value) {
        return false;
    }

    if (window.isSecureContext && navigator?.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(value);
            return true;
        } catch {
            // Fallback below
        }
    }

    try {
        const textarea = document.createElement("textarea");
        textarea.value = value;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.left = "-9999px";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        textarea.setSelectionRange(0, value.length);
        const copied = document.execCommand("copy");
        document.body.removeChild(textarea);
        return copied;
    } catch {
        return false;
    }
}
