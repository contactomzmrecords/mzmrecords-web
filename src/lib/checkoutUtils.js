export const DEFAULT_BANKS = ["lafise", "bac", "banpro"];
export const DEFAULT_NIO_PER_USD = 36.6243;

function toFiniteNumber(value) {
    if (value === null || value === undefined || value === "") {
        return null;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeCurrency(rawCurrency) {
    if (typeof rawCurrency !== "string") {
        return null;
    }

    const normalized = rawCurrency.trim().toUpperCase();
    if (!normalized) {
        return null;
    }

    if (["USD", "US$", "$", "DOLLAR", "DOLLARS", "DOLARES", "DÓLARES"].includes(normalized)) {
        return "USD";
    }

    if (["NIO", "C$", "CORDOBA", "CORDOBAS", "CÓRDOBA", "CÓRDOBAS"].includes(normalized)) {
        return "NIO";
    }

    return null;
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

    if (normalizeCurrency(currency) === "USD") {
        return `$${formatted} USD`;
    }

    return `C$${formatted}`;
}

export function resolveExchangeRate(event, order) {
    const candidates = [
        order?.exchange_rate,
        order?.usd_exchange_rate,
        order?.nio_per_usd,
        order?.rate_usd_nio,
        order?.currency_rate,
        event?.exchange_rate,
        event?.usd_exchange_rate,
        event?.nio_per_usd,
        event?.rate_usd_nio,
        event?.currency_rate,
    ];

    for (const candidate of candidates) {
        const rate = toFiniteNumber(candidate);
        if (rate && rate > 0) {
            return { rate, isEstimated: false };
        }
    }

    return { rate: DEFAULT_NIO_PER_USD, isEstimated: true };
}

export function resolveBaseCurrency({ event, ticket, order } = {}) {
    const explicit =
        normalizeCurrency(order?.currency)
        ?? normalizeCurrency(ticket?.currency)
        ?? normalizeCurrency(event?.currency);

    if (explicit) {
        return explicit;
    }

    const hasExplicitUsd =
        toFiniteNumber(order?.total_usd ?? order?.total_amount_usd ?? order?.amount_usd ?? ticket?.price_usd) !== null;
    const hasExplicitNio =
        toFiniteNumber(order?.total_nio ?? order?.total_amount_nio ?? order?.amount_nio ?? ticket?.price_nio) !== null;

    if (hasExplicitUsd && !hasExplicitNio) {
        return "USD";
    }

    return "NIO";
}

export function resolveDualTotals({ event, ticket, quantity = 1, order } = {}) {
    const safeQuantity = Math.max(1, Number(quantity) || 1);
    const { rate, isEstimated } = resolveExchangeRate(event, order);
    const baseCurrency = resolveBaseCurrency({ event, ticket, order });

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
        if (baseCurrency === "USD") {
            totalUsd = genericOrderTotal;
        } else {
            totalNio = genericOrderTotal;
        }
    }

    let unitNio = null;
    let unitUsd = null;
    if (ticket) {
        unitNio = toFiniteNumber(
            ticket.price_nio ?? (baseCurrency === "USD" ? null : ticket.price)
        );
        unitUsd = toFiniteNumber(
            ticket.price_usd ?? (baseCurrency === "USD" ? ticket.price : null)
        );

        if (totalNio === null && unitNio !== null) {
            totalNio = unitNio * safeQuantity;
        }
        if (totalUsd === null && unitUsd !== null) {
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
        order?.service_fee ?? order?.commission ?? order?.platform_fee ?? order?.fee
    );

    const primaryCurrency = baseCurrency;
    const secondaryCurrency = baseCurrency === "USD" ? "NIO" : "USD";
    const primaryAmount = primaryCurrency === "USD" ? totalUsd : totalNio;
    const secondaryAmount = secondaryCurrency === "USD" ? totalUsd : totalNio;
    const secondaryEstimated = secondaryCurrency === "USD" ? usdEstimated : nioEstimated;

    const unitPrimaryAmount = primaryCurrency === "USD"
        ? (unitUsd ?? (unitNio !== null ? unitNio / rate : null))
        : (unitNio ?? (unitUsd !== null ? unitUsd * rate : null));
    const unitSecondaryAmount = secondaryCurrency === "USD"
        ? (unitUsd ?? (unitNio !== null ? unitNio / rate : null))
        : (unitNio ?? (unitUsd !== null ? unitUsd * rate : null));

    const primaryFormatted = primaryAmount !== null
        ? formatCurrency(primaryAmount, primaryCurrency)
        : null;
    const secondaryFormatted = secondaryAmount !== null
        ? `${secondaryEstimated ? "≈ " : ""}${formatCurrency(secondaryAmount, secondaryCurrency)}`
        : null;

    const unitPrimaryFormatted = unitPrimaryAmount !== null
        ? formatCurrency(unitPrimaryAmount, primaryCurrency)
        : null;
    const unitSecondaryFormatted = unitSecondaryAmount !== null
        ? `${secondaryEstimated ? "≈ " : ""}${formatCurrency(unitSecondaryAmount, secondaryCurrency)}`
        : null;

    return {
        baseCurrency,
        primaryCurrency,
        secondaryCurrency,
        primaryAmount,
        secondaryAmount,
        primaryFormatted,
        secondaryFormatted,
        unitPrimaryFormatted,
        unitSecondaryFormatted,
        totalNio,
        totalUsd,
        usdEstimated,
        nioEstimated,
        secondaryEstimated,
        exchangeRate: rate,
        subtotal,
        serviceFee,
    };
}

export function getTicketAvailability(ticket) {
    if (!ticket) {
        return { isSoldOut: true, remaining: 0, maxSelectable: 0 };
    }

    const remaining = toFiniteNumber(
        ticket.available_quantity
        ?? ticket.remaining_quantity
        ?? ticket.quantity_available
        ?? ticket.remaining
        ?? ticket.available
        ?? ticket.stock
    );

    const maxPerOrder = toFiniteNumber(
        ticket.max_per_order ?? ticket.max_quantity ?? ticket.purchase_limit
    );

    const explicitSoldOut =
        ticket.is_sold_out === true
        || ticket.sold_out === true
        || ticket.is_active === false
        || String(ticket.status || "").toLowerCase() === "sold_out";

    const isSoldOut = explicitSoldOut || (remaining !== null && remaining <= 0);

    let maxSelectable = null;
    if (remaining !== null && remaining > 0) {
        maxSelectable = remaining;
    }
    if (maxPerOrder !== null && maxPerOrder > 0) {
        maxSelectable = maxSelectable !== null
            ? Math.min(maxSelectable, maxPerOrder)
            : maxPerOrder;
    }

    return {
        isSoldOut,
        remaining,
        maxSelectable,
    };
}

export function resolveEventDisplay(event, language = "en", secretLocationLabel = "Secret location") {
    if (!event) {
        return {
            id: null,
            name: "",
            imageUrl: null,
            formattedDate: null,
            location: "",
            isSecretLocation: false,
            isTeaser: false,
        };
    }

    const id = event.id || event._id || event.slug || null;
    const name = event.name || event.title || "";
    const imageUrl = event.image_url || event.flyer_url || event.flyer || null;

    const hasDate =
        event.show_date !== false
        && event.date != null
        && String(event.date).trim() !== ""
        && !Number.isNaN(Date.parse(event.date));

    const formattedDate = hasDate
        ? new Date(event.date).toLocaleDateString(language === "es" ? "es-NI" : "en-US", {
            year: "numeric",
            month: "short",
            day: "numeric",
        })
        : null;

    const isSecretLocation =
        event.is_secret_location === true
        || event.secret_location === true
        || event.hide_location === true;

    const rawLocation = typeof event.location === "string" ? event.location.trim() : "";
    const location = rawLocation || (isSecretLocation ? secretLocationLabel : "");

    return {
        id,
        name,
        imageUrl,
        formattedDate,
        location,
        isSecretLocation,
        isTeaser: event.is_teaser === true,
    };
}

function normalizeBankKey(value) {
    return String(value || "").trim().toLowerCase();
}

function normalizeBankAccountRecord(record, fallbackBankKey = "") {
    if (!record || typeof record !== "object") {
        return null;
    }

    const bankKey = normalizeBankKey(
        record.code ?? record.key ?? record.bank ?? record.bank_name ?? fallbackBankKey
    );
    const bankName =
        record.bank_name
        ?? record.bank
        ?? (bankKey ? bankKey.toUpperCase() : "");
    const accountHolder =
        record.account_name
        ?? record.account_holder
        ?? record.holder_name
        ?? record.beneficiary
        ?? null;
    const accountNumber =
        record.account_number
        ?? record.account
        ?? record.number
        ?? null;
    const accountType =
        record.account_type
        ?? record.type
        ?? null;
    const currency =
        normalizeCurrency(record.currency)
        ?? (typeof record.currency === "string" && record.currency.trim()
            ? record.currency.trim().toUpperCase()
            : null);

    return {
        bankKey,
        bankName,
        accountHolder,
        accountNumber,
        accountType,
        currency,
    };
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
                .map((item) => normalizeBankKey(item?.code ?? item?.key ?? item?.bank ?? item?.bank_name ?? item?.id))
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

function findAllInBankCollection(collection, selectedBank) {
    if (!collection) {
        return [];
    }

    const target = normalizeBankKey(selectedBank);

    if (Array.isArray(collection)) {
        return collection
            .filter((item) => {
                const candidates = [
                    item?.code,
                    item?.id,
                    item?.key,
                    item?.bank,
                    item?.bank_name,
                ].map(normalizeBankKey);
                return candidates.includes(target);
            })
            .map((item) => normalizeBankAccountRecord(item, selectedBank))
            .filter(Boolean);
    }

    if (typeof collection === "object") {
        const matchedKey = Object.keys(collection).find(
            (key) => normalizeBankKey(key) === target
        );
        const value = matchedKey ? collection[matchedKey] : null;
        if (!value) {
            return [];
        }

        if (Array.isArray(value)) {
            return value
                .map((item) => normalizeBankAccountRecord(item, selectedBank))
                .filter(Boolean);
        }

        const single = normalizeBankAccountRecord(value, selectedBank);
        return single ? [single] : [];
    }

    return [];
}

export function resolveBankAccountsForSelection({ selectedBank, paymentInfo, order, event }) {
    const sources = [
        event?.bank_accounts,
        order?.bank_accounts,
        paymentInfo?.banks,
    ];

    for (const source of sources) {
        const matches = findAllInBankCollection(source, selectedBank);
        if (matches.length > 0) {
            return matches;
        }
    }

    const fallback = normalizeBankAccountRecord(
        order?.bank_details ?? order?.bank_info ?? order?.payment_details,
        selectedBank
    );

    return fallback ? [fallback] : [];
}

export function resolveBankDetails({ selectedBank, paymentInfo, order, event }) {
    const accounts = resolveBankAccountsForSelection({
        selectedBank,
        paymentInfo,
        order,
        event,
    });
    return accounts[0] ?? null;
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
