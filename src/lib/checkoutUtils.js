export const DEFAULT_BANKS = ["lafise", "bac", "banpro"];
export const DEFAULT_NIO_PER_USD = 36.6243;

function toFiniteNumber(value) {
    if (value === null || value === undefined || value === "") {
        return null;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

export function formatCurrency(amount, currency = "NIO") {
    const value = toFiniteNumber(amount);
    if (value === null) {
        return "—";
    }

    const formatted = value.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });

    if (currency === "USD") {
        return `$${formatted} USD`;
    }

    return `C$${formatted}`;
}

export function resolveExchangeRate(event, order) {
    const candidates = [
        order?.exchange_rate,
        order?.usd_exchange_rate,
        order?.nio_per_usd,
        event?.exchange_rate,
        event?.usd_exchange_rate,
        event?.nio_per_usd,
    ];

    for (const candidate of candidates) {
        const rate = toFiniteNumber(candidate);
        if (rate && rate > 0) {
            return { rate, isEstimated: false };
        }
    }

    return { rate: DEFAULT_NIO_PER_USD, isEstimated: true };
}

export function resolveDualTotals({ event, ticket, quantity = 1, order } = {}) {
    const safeQuantity = Math.max(1, Number(quantity) || 1);
    const { rate, isEstimated } = resolveExchangeRate(event, order);

    const rawCurrency = String(
        order?.currency ?? ticket?.currency ?? event?.currency ?? "NIO"
    ).toUpperCase();

    let totalNio = toFiniteNumber(
        order?.total_nio ?? order?.total_amount_nio ?? order?.amount_nio
    );
    let totalUsd = toFiniteNumber(
        order?.total_usd ?? order?.total_amount_usd ?? order?.amount_usd
    );

    const genericOrderTotal = toFiniteNumber(
        order?.total_amount ?? order?.total ?? order?.amount
    );

    if (totalNio === null && totalUsd === null && genericOrderTotal !== null) {
        if (rawCurrency === "USD") {
            totalUsd = genericOrderTotal;
        } else {
            totalNio = genericOrderTotal;
        }
    }

    if (totalNio === null && totalUsd === null && ticket) {
        const unitNio = toFiniteNumber(ticket.price_nio ?? (rawCurrency === "USD" ? null : ticket.price));
        const unitUsd = toFiniteNumber(ticket.price_usd ?? (rawCurrency === "USD" ? ticket.price : null));

        if (unitNio !== null) {
            totalNio = unitNio * safeQuantity;
        }
        if (unitUsd !== null) {
            totalUsd = unitUsd * safeQuantity;
        }
    }

    let usdEstimated = false;
    let nioEstimated = false;

    if (totalNio !== null && totalUsd === null) {
        totalUsd = totalNio / rate;
        usdEstimated = isEstimated;
    } else if (totalUsd !== null && totalNio === null) {
        totalNio = totalUsd * rate;
        nioEstimated = isEstimated;
    }

    const subtotal = toFiniteNumber(order?.subtotal ?? order?.subtotal_amount);
    const serviceFee = toFiniteNumber(
        order?.service_fee ?? order?.commission ?? order?.fee
    );

    return {
        baseCurrency: rawCurrency === "USD" ? "USD" : "NIO",
        totalNio,
        totalUsd,
        usdEstimated,
        nioEstimated,
        exchangeRate: rate,
        subtotal,
        serviceFee,
    };
}

function normalizeBankKey(value) {
    return String(value || "").trim().toLowerCase();
}

export function extractBankOptions(event, order, paymentInfo) {
    const dynamicSources = [
        event?.bank_accounts,
        order?.bank_accounts,
        paymentInfo?.banks,
    ];

    for (const source of dynamicSources) {
        if (Array.isArray(source) && source.length > 0) {
            const keys = source
                .map((item) => normalizeBankKey(item?.code ?? item?.id ?? item?.bank ?? item?.bank_name))
                .filter(Boolean);
            if (keys.length > 0) {
                return [...new Set(keys)];
            }
        }

        if (source && typeof source === "object" && !Array.isArray(source)) {
            const keys = Object.keys(source)
                .map((key) => normalizeBankKey(key))
                .filter(Boolean);
            if (keys.length > 0) {
                return [...new Set(keys)];
            }
        }
    }

    return DEFAULT_BANKS;
}

function findInBankCollection(collection, selectedBank) {
    if (!collection) {
        return null;
    }

    const target = normalizeBankKey(selectedBank);

    if (Array.isArray(collection)) {
        return (
            collection.find((item) => {
                const candidates = [
                    item?.code,
                    item?.id,
                    item?.key,
                    item?.bank,
                    item?.bank_name,
                ].map(normalizeBankKey);
                return candidates.includes(target);
            }) ?? null
        );
    }

    if (typeof collection === "object") {
        const directMatch =
            collection[selectedBank]
            ?? collection[target]
            ?? collection[target.toUpperCase()];
        if (directMatch) {
            return directMatch;
        }

        const matchedKey = Object.keys(collection).find(
            (key) => normalizeBankKey(key) === target
        );
        return matchedKey ? collection[matchedKey] : null;
    }

    return null;
}

export function resolveBankDetails({ selectedBank, paymentInfo, order, event }) {
    return (
        findInBankCollection(event?.bank_accounts, selectedBank)
        ?? findInBankCollection(order?.bank_accounts, selectedBank)
        ?? findInBankCollection(paymentInfo?.banks, selectedBank)
        ?? order?.bank_details
        ?? order?.bank_info
        ?? order?.payment_details
        ?? null
    );
}

export async function copyToClipboard(text) {
    const value = String(text ?? "").trim();
    if (!value) {
        return false;
    }

    if (navigator?.clipboard?.writeText) {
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
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        const copied = document.execCommand("copy");
        document.body.removeChild(textarea);
        return copied;
    } catch {
        return false;
    }
}
