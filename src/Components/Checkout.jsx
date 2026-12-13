import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Calendar, Check, ChevronDown, Copy, Landmark, MapPin, ShieldCheck, Ticket } from "lucide-react";
import { createOrder, getEvent, getOrderAccessToken, saveOrderAccessToken } from "../lib/api";
import {
    clearCart,
    copyToClipboard,
    DEFAULT_BANK_ACCOUNTS,
    extractEnabledBankAccounts,
    formatBankCurrency,
    formatDate,
    formatMoney,
    formatNioEquivalent,
    getCart,
    normalizeEmail,
} from "../lib/checkoutUtils";
import { useTranslation } from "../lib/useTranslation";

export default function Checkout() {
    const location = useLocation();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { language, t } = useTranslation();

    const [cart, setCart] = useState(() => location.state?.cart ?? getCart());
    const [event, setEvent] = useState(location.state?.event ?? null);
    const [bankOptions, setBankOptions] = useState([]);
    const [loadingBanks, setLoadingBanks] = useState(true);
    const [selectedBank, setSelectedBank] = useState("");
    const [fullName, setFullName] = useState("");
    const [email, setEmail] = useState("");
    const [confirmEmail, setConfirmEmail] = useState("");
    const [acceptedTerms, setAcceptedTerms] = useState(false);
    const [stepsOpen, setStepsOpen] = useState(false);
    const [copiedField, setCopiedField] = useState(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [formError, setFormError] = useState("");

    const legacyEventId = searchParams.get("event_id") || location.state?.event?.id;
    const legacyTicketId = searchParams.get("ticket_type_id") || location.state?.ticket?.id;
    const legacyQuantity = Math.max(1, Number(location.state?.quantity ?? searchParams.get("quantity")) || 1);

    const activeEventId = cart?.event_id || legacyEventId;

    useEffect(() => {
        if (!activeEventId) {
            navigate("/events", { replace: true });
            return;
        }

        let cancelled = false;
        setLoadingBanks(true);

        getEvent(activeEventId, cart?.organizer_slug)
            .then((eventData) => {
                if (cancelled) {
                    return;
                }

                setEvent(eventData);
                const enabledBanks = extractEnabledBankAccounts(eventData);
                setBankOptions(enabledBanks);
                setSelectedBank((current) =>
                    current && enabledBanks.some((b) => b.id === current)
                        ? current
                        : (enabledBanks[0]?.id || "")
                );

                // Hydrate cart from legacy query params if sessionStorage cart wasn't set
                if (!cart && legacyTicketId) {
                    const matchedTicket = (eventData.ticket_types || []).find(
                        (tt) => String(tt.id) === String(legacyTicketId) && tt.is_active !== false
                    );
                    if (matchedTicket) {
                        const hydratedCart = {
                            event_id: eventData.id || activeEventId,
                            event_name: eventData.name || eventData.title || "",
                            organizer_slug: eventData.organizer_slug || "mzm-records",
                            currency: eventData.currency === "USD" ? "USD" : "NIO",
                            exchange_rate:
                                eventData.currency === "USD" && Number(eventData.exchange_rate) > 0
                                    ? Number(eventData.exchange_rate)
                                    : null,
                            gated_early_bird: Boolean(eventData.gated_early_bird),
                            items: [
                                {
                                    ticket_type_id: matchedTicket.id,
                                    quantity: legacyQuantity,
                                    name: matchedTicket.name,
                                    price: matchedTicket.price,
                                    requires_preregistration: Boolean(matchedTicket.requires_preregistration),
                                },
                            ],
                        };
                        setCart(hydratedCart);
                    }
                }
            })
            .catch((error) => {
                console.error(error);
                if (!cancelled) {
                    setBankOptions(DEFAULT_BANK_ACCOUNTS);
                    setSelectedBank((current) => current || DEFAULT_BANK_ACCOUNTS[0].id);
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setLoadingBanks(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [activeEventId, cart, legacyQuantity, legacyTicketId, navigate]);

    const selectedBankObj = useMemo(
        () => bankOptions.find((b) => b.id === selectedBank) ?? null,
        [bankOptions, selectedBank]
    );

    async function handleCopy(fieldKey, value) {
        const ok = await copyToClipboard(value);
        if (ok) {
            setCopiedField(fieldKey);
            window.setTimeout(() => {
                setCopiedField((current) => (current === fieldKey ? null : current));
            }, 1800);
        }
    }

    async function handleSubmit(submitEvent) {
        submitEvent.preventDefault();
        if (!cart || !cart.items?.length) {
            return;
        }

        const cleanName = fullName.trim();
        const cleanEmail = normalizeEmail(email);
        const cleanConfirmEmail = normalizeEmail(confirmEmail);

        // Exact §4.4 validation order
        if (!cleanName || !cleanEmail || !cleanConfirmEmail) {
            setFormError(t("eventDetail.orderFailed"));
            return;
        }
        if (cleanEmail !== cleanConfirmEmail) {
            setFormError(t("eventDetail.emailMismatch"));
            return;
        }
        if (!selectedBank) {
            setFormError(t("eventDetail.noBanksAvailable"));
            return;
        }
        if (!acceptedTerms) {
            setFormError(t("eventDetail.termsRequired"));
            return;
        }

        setFormError("");
        setIsSubmitting(true);

        try {
            const existingAccessToken = getOrderAccessToken(null, null);
            const responseData = await createOrder(
                {
                    event_id: cart.event_id,
                    full_name: cleanName,
                    email: cleanEmail,
                    confirm_email: cleanConfirmEmail,
                    payment_method: "bank_transfer",
                    selected_bank: selectedBank,
                    items: cart.items.map((item) => ({
                        ticket_type_id: item.ticket_type_id,
                        quantity: item.quantity,
                    })),
                },
                existingAccessToken
            );

            const orderData = responseData.order ?? responseData.data ?? responseData;
            const orderId = responseData.id ?? orderData?.id ?? orderData?.order_id;
            if (!orderId) {
                throw new Error("Order response did not include an order ID");
            }

            const returnedToken =
                responseData.customer_access_token
                || orderData?.customer_access_token
                || responseData.token
                || responseData.access_token
                || responseData.order_access_token;

            if (returnedToken) {
                saveOrderAccessToken(returnedToken, orderId);
            }

            const gatedEarlyBird =
                Boolean(cart.gated_early_bird)
                && cart.items.some((item) => item.requires_preregistration);

            if (!gatedEarlyBird) {
                clearCart();
            }

            navigate(`/order/${encodeURIComponent(orderId)}`, {
                state: {
                    order: {
                        ...orderData,
                        token: returnedToken || existingAccessToken || undefined,
                    },
                    event,
                },
            });
        } catch (error) {
            console.error(error);
            setFormError(error?.detail || error?.message || t("eventDetail.orderFailed"));
        } finally {
            setIsSubmitting(false);
        }
    }

    if (loadingBanks && !cart) {
        return (
            <section className="max-w-5xl mx-auto px-3 sm:px-6 pt-32 sm:pt-40 pb-20 text-white">
                <div className="border border-white/15 bg-white/[0.02] p-6 text-base text-white/70">
                    {t("eventDetail.loading")}
                </div>
            </section>
        );
    }

    if (!cart || !cart.items?.length) {
        return (
            <section className="max-w-5xl mx-auto px-3 sm:px-6 pt-32 sm:pt-40 pb-20 text-white">
                <div className="border border-white/15 bg-white/[0.02] p-6 sm:p-8">
                    <p className="mb-6 text-base text-white/80">
                        {formError || t("eventDetail.ticketUnavailable")}
                    </p>
                    <Link
                        to="/events"
                        className="inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.15em] text-white underline underline-offset-4 hover:text-white/80"
                    >
                        <ArrowLeft size={16} />
                        {t("eventDetail.backToEvents")}
                    </Link>
                </div>
            </section>
        );
    }

    const eventCurrency = (event?.currency ?? cart.currency) === "USD" ? "USD" : "NIO";
    const rawRate = Number(event?.exchange_rate ?? cart.exchange_rate ?? 0);
    const exchangeRate = eventCurrency === "USD" && rawRate > 0 ? rawRate : null;
    const bankCurrency = selectedBankObj ? formatBankCurrency(selectedBankObj.currency) : eventCurrency;

    const totalAmount = cart.items.reduce(
        (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0),
        0
    );
    const nioEquivalent = exchangeRate ? formatNioEquivalent(totalAmount, exchangeRate) : null;

    const isNioToUsd = eventCurrency === "NIO" && bankCurrency === "USD";
    const isUsdToNio = eventCurrency === "USD" && bankCurrency === "NIO";

    const eventName = event?.name || event?.title || cart.event_name;
    const eventImage = event?.image_url || event?.flyer_url || event?.flyer;
    const organizerSlugParam = encodeURIComponent(
        event?.organizer_slug || cart.organizer_slug || "mzm-records"
    );

    const steps = [
        {
            num: "01",
            title: t("eventDetail.checkoutStep1Title"),
            desc: t("eventDetail.checkoutStep1Desc"),
        },
        {
            num: "02",
            title: t("eventDetail.checkoutStep2Title"),
            desc: t("eventDetail.checkoutStep2Desc"),
        },
        {
            num: "03",
            title: t("eventDetail.checkoutStep3Title"),
            desc: t("eventDetail.checkoutStep3Desc"),
        },
    ];

    return (
        <section className="max-w-5xl mx-auto px-3 sm:px-6 pt-20 sm:pt-28 lg:pt-36 pb-12 sm:pb-20 text-white">
            <div className="mb-3 sm:mb-6 flex items-center justify-between gap-3">
                <Link
                    to={`/events/${encodeURIComponent(cart.event_id)}`}
                    className="inline-flex items-center gap-2 min-h-[40px] text-sm uppercase tracking-[0.16em] text-white/60 transition hover:text-white"
                >
                    <ArrowLeft size={16} className="shrink-0" />
                    <span>{t("eventDetail.backToEvents")}</span>
                </Link>
                <span className="text-xs uppercase tracking-[0.22em] text-white/40 shrink-0">
                    MZM RECORDS
                </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-8 items-start">
                {/* Left Column: Event & Ticket Summary */}
                <aside className="lg:col-span-5 lg:sticky lg:top-28 space-y-3 sm:space-y-5 min-w-0">
                    <div className="border border-white/15 bg-white/[0.02] overflow-hidden">
                        <div className="p-3.5 sm:p-5 border-b border-white/10">
                            <p className="text-[11px] uppercase tracking-[0.25em] text-white/50 mb-2.5 sm:mb-3.5">
                                {t("eventDetail.orderSummary")}
                            </p>

                            <div className="flex items-start gap-3 sm:gap-4">
                                {eventImage && (
                                    <div className="h-14 w-14 sm:h-20 sm:w-20 shrink-0 overflow-hidden border border-white/15 bg-black">
                                        <img
                                            src={eventImage}
                                            alt={eventName}
                                            className="h-full w-full object-cover"
                                        />
                                    </div>
                                )}
                                <div className="min-w-0 flex-1">
                                    <h2 className="text-base sm:text-2xl font-bold leading-tight text-white break-words">
                                        {eventName}
                                    </h2>
                                    <div className="mt-1.5 sm:mt-2 space-y-1 text-xs sm:text-sm text-white/65">
                                        {event?.show_date !== false && event?.date && (
                                            <p className="flex items-start gap-1.5 font-mono text-xs">
                                                <Calendar size={13} className="shrink-0 mt-0.5 text-white/45" />
                                                <span className="break-words">{formatDate(event.date, language)}</span>
                                            </p>
                                        )}
                                        {event?.location && (
                                            <p className="flex items-start gap-1.5">
                                                <MapPin size={13} className="shrink-0 mt-0.5 text-white/45" />
                                                <span className="break-words">{event.location}</span>
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="px-3.5 py-3 sm:p-5 border-b border-white/10 space-y-2 text-sm">
                            {cart.items.map((item) => (
                                <div
                                    key={item.ticket_type_id}
                                    className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"
                                >
                                    <span className="flex items-center gap-2 text-white/75 min-w-0">
                                        <Ticket size={14} className="shrink-0 text-white/45" />
                                        <span className="font-medium text-white break-words">
                                            {item.name}
                                        </span>
                                    </span>
                                    <span className="font-mono tabular-nums text-white/85 shrink-0">
                                        {item.quantity} × {formatMoney(item.price, eventCurrency)}
                                    </span>
                                </div>
                            ))}
                        </div>

                        {/* Prominent Total (with §5.2 Currency Pairing) */}
                        <div className="px-3.5 py-3.5 sm:p-5 bg-white/[0.04]">
                            <p className="text-[11px] uppercase tracking-[0.25em] text-white/55 mb-1.5">
                                {t("eventDetail.totalToPay")}
                            </p>
                            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                                <p className="font-mono text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight text-white tabular-nums">
                                    {formatMoney(totalAmount, eventCurrency)}
                                </p>
                                {nioEquivalent && (
                                    <p className="font-mono text-sm sm:text-lg font-bold text-white/85 tabular-nums">
                                        {nioEquivalent}
                                    </p>
                                )}
                            </div>
                            {nioEquivalent && (
                                <p className="mt-1.5 text-xs sm:text-sm text-white/60 leading-snug">
                                    {t("eventDetail.referenceTransferAmount")}:{" "}
                                    <span className="font-mono font-semibold text-white/90">
                                        {nioEquivalent} ({t("eventDetail.rateLabel")} {exchangeRate})
                                    </span>
                                </p>
                            )}
                        </div>
                    </div>

                    {/* 3-Step Payment Overview — compact collapsible on mobile, always expanded on desktop */}
                    <div className="border border-white/15 bg-white/[0.02]">
                        <button
                            type="button"
                            onClick={() => setStepsOpen((open) => !open)}
                            aria-expanded={stepsOpen}
                            className="lg:hidden w-full flex items-center justify-between gap-3 min-h-[44px] px-3.5 py-3 text-left cursor-pointer"
                        >
                            <span className="text-xs font-bold uppercase tracking-[0.2em] text-white/75">
                                {t("eventDetail.howItWorks")} · 01 / 02 / 03
                            </span>
                            <ChevronDown
                                size={16}
                                className={`shrink-0 text-white/60 transition-transform duration-200 ${
                                    stepsOpen ? "rotate-180" : ""
                                }`}
                            />
                        </button>

                        <div className={`${stepsOpen ? "block" : "hidden"} lg:block px-3.5 pb-3.5 pt-1 lg:p-5`}>
                            <p className="hidden lg:block text-xs uppercase tracking-[0.25em] text-white/50 mb-3.5">
                                {t("eventDetail.howItWorks")}
                            </p>
                            <ol className="space-y-3">
                                {steps.map((step) => (
                                    <li key={step.num} className="flex items-start gap-3">
                                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center border border-white/30 bg-black font-mono text-[11px] font-bold text-white">
                                            {step.num}
                                        </span>
                                        <div className="min-w-0">
                                            <p className="text-sm font-bold text-white leading-snug">
                                                {step.title}
                                            </p>
                                            <p className="mt-0.5 text-sm text-white/65 leading-snug">
                                                {step.desc}
                                            </p>
                                        </div>
                                    </li>
                                ))}
                            </ol>
                        </div>
                    </div>
                </aside>

                {/* Right Column: Attendee Form, Dynamic Bank Selector & Terms */}
                <div className="lg:col-span-7 min-w-0">
                    <div className="border border-white/15 bg-white/[0.02] p-4 sm:p-7 md:p-8">
                        <div className="mb-4 sm:mb-6 pb-3.5 sm:pb-5 border-b border-white/10">
                            <p className="text-[11px] uppercase tracking-[0.28em] text-white/45 mb-1.5">
                                {t("eventDetail.attendeeDetails")}
                            </p>
                            <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight text-white">
                                {t("eventDetail.checkout")}
                            </h1>
                        </div>

                        <form onSubmit={handleSubmit} className="space-y-5 sm:space-y-6">
                            <div className="space-y-3.5 sm:space-y-4">
                                <div>
                                    <label
                                        htmlFor="checkout-full-name"
                                        className="block text-sm font-medium text-white/80 mb-2"
                                    >
                                        {t("eventDetail.fullName")}
                                    </label>
                                    <input
                                        id="checkout-full-name"
                                        type="text"
                                        autoComplete="name"
                                        placeholder={t("eventDetail.fullName")}
                                        value={fullName}
                                        onChange={(e) => setFullName(e.target.value)}
                                        required
                                        className="w-full min-h-[48px] border border-white/20 bg-black px-4 py-3 text-base text-white placeholder:text-white/35 transition focus:border-white focus:outline-none"
                                    />
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label
                                            htmlFor="checkout-email"
                                            className="block text-sm font-medium text-white/80 mb-2"
                                        >
                                            {t("eventDetail.email")}
                                        </label>
                                        <input
                                            id="checkout-email"
                                            type="email"
                                            autoComplete="email"
                                            placeholder="you@email.com"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            required
                                            className="w-full min-h-[48px] border border-white/20 bg-black px-4 py-3 text-base text-white placeholder:text-white/35 transition focus:border-white focus:outline-none"
                                        />
                                    </div>

                                    <div>
                                        <label
                                            htmlFor="checkout-confirm-email"
                                            className="block text-sm font-medium text-white/80 mb-2"
                                        >
                                            {t("eventDetail.confirmEmail")}
                                        </label>
                                        <input
                                            id="checkout-confirm-email"
                                            type="email"
                                            autoComplete="off"
                                            placeholder="you@email.com"
                                            value={confirmEmail}
                                            onChange={(e) => setConfirmEmail(e.target.value)}
                                            required
                                            className="w-full min-h-[48px] border border-white/20 bg-black px-4 py-3 text-base text-white placeholder:text-white/35 transition focus:border-white focus:outline-none"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Dynamic Per-Event Bank Selector */}
                            <div className="pt-2 border-t border-white/10">
                                <div className="flex items-center gap-2 mb-1.5">
                                    <Landmark size={16} className="shrink-0 text-white/60" />
                                    <h2 className="text-sm font-bold uppercase tracking-[0.16em] text-white">
                                        {t("eventDetail.paymentMethod")}
                                    </h2>
                                </div>
                                <p className="text-sm text-white/60 mb-4">
                                    {t("eventDetail.selectBankPrompt")}
                                </p>

                                {loadingBanks ? (
                                    <p className="text-sm text-white/55">{t("eventDetail.loading")}</p>
                                ) : bankOptions.length === 0 ? (
                                    <p className="border border-white/15 bg-black/60 p-4 text-sm text-white/70">
                                        {t("eventDetail.noBanksAvailable")}
                                    </p>
                                ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                        {bankOptions.map((bank) => {
                                            const isSelected = selectedBank === bank.id;
                                            return (
                                                <button
                                                    key={bank.id}
                                                    type="button"
                                                    onClick={() => setSelectedBank(bank.id)}
                                                    aria-pressed={isSelected}
                                                    className={`flex items-center justify-between sm:block min-h-[52px] border px-3.5 py-3 text-left transition cursor-pointer ${
                                                        isSelected
                                                            ? "border-white bg-white text-black"
                                                            : "border-white/20 bg-black text-white hover:border-white/50"
                                                    }`}
                                                >
                                                    <span className="block text-sm font-extrabold uppercase tracking-[0.1em] truncate">
                                                        {bank.name}
                                                    </span>
                                                    <span
                                                        className={`sm:mt-0.5 block font-mono text-xs shrink-0 ${
                                                            isSelected ? "text-black/70" : "text-white/55"
                                                        }`}
                                                    >
                                                        {bank.currency}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}

                                {/* Currency Pairing Notice (§5.2) */}
                                {(isNioToUsd || isUsdToNio) && (
                                    <div className="mt-4 border border-white/25 bg-white/[0.04] px-4 py-3 text-sm text-white/85 leading-relaxed">
                                        {isNioToUsd && t("eventDetail.nioToUsdNotice")}
                                        {isUsdToNio && (
                                            nioEquivalent ? (
                                                <>
                                                    {t("eventDetail.usdToNioNoticeWithRate")}{" "}
                                                    <strong className="font-mono text-white">
                                                        {nioEquivalent} ({t("eventDetail.rateLabel")} {exchangeRate})
                                                    </strong>
                                                </>
                                            ) : (
                                                t("eventDetail.usdToNioNoticeNoRate")
                                            )
                                        )}
                                    </div>
                                )}

                                {selectedBankObj?.account_number && (
                                    <div className="mt-4 border border-white/15 bg-black/80 divide-y divide-white/10">
                                        {selectedBankObj.account_holder && (
                                            <div className="px-4 py-3">
                                                <p className="text-xs uppercase tracking-[0.16em] text-white/50">
                                                    {t("eventDetail.accountHolder")}
                                                </p>
                                                <p className="text-sm font-semibold text-white break-words">
                                                    {selectedBankObj.account_holder}
                                                </p>
                                            </div>
                                        )}
                                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5 px-4 py-3">
                                            <div className="min-w-[160px] flex-1">
                                                <p className="text-xs uppercase tracking-[0.16em] text-white/50">
                                                    {t("eventDetail.account")} ({selectedBankObj.currency})
                                                </p>
                                                <p className="font-mono text-sm font-bold text-white tabular-nums break-all">
                                                    {selectedBankObj.account_number}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => handleCopy("preview-account", selectedBankObj.account_number)}
                                                className={`inline-flex shrink-0 items-center justify-center gap-1.5 min-h-[40px] border px-3.5 py-2 text-xs font-bold uppercase tracking-[0.12em] transition cursor-pointer ${
                                                    copiedField === "preview-account"
                                                        ? "border-white bg-white text-black"
                                                        : "border-white/25 bg-white/[0.06] text-white hover:bg-white hover:text-black"
                                                }`}
                                            >
                                                {copiedField === "preview-account" ? (
                                                    <>
                                                        <Check size={14} />
                                                        {t("eventDetail.copied")}
                                                    </>
                                                ) : (
                                                    <>
                                                        <Copy size={14} />
                                                        {t("eventDetail.copy")}
                                                    </>
                                                )}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Mandatory Terms & Privacy Consent (§4.4) */}
                            <div className="pt-2 border-t border-white/10">
                                <label className="flex items-start gap-3 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={acceptedTerms}
                                        onChange={(e) => setAcceptedTerms(e.target.checked)}
                                        className="mt-0.5 h-5 w-5 shrink-0 accent-white cursor-pointer"
                                    />
                                    <span className="text-sm text-white/75 leading-relaxed">
                                        {t("eventDetail.termsPrefix")}{" "}
                                        <Link
                                            to={`/terminos?organizer_slug=${organizerSlugParam}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-white underline underline-offset-4 hover:text-white/80"
                                        >
                                            {t("eventDetail.termsLink")}
                                        </Link>{" "}
                                        {t("eventDetail.and")}{" "}
                                        <Link
                                            to={`/privacidad?organizer_slug=${organizerSlugParam}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-white underline underline-offset-4 hover:text-white/80"
                                        >
                                            {t("eventDetail.privacyLink")}
                                        </Link>
                                        .
                                    </span>
                                </label>
                            </div>

                            {formError && (
                                <div
                                    role="alert"
                                    className="border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm font-medium text-red-300 break-words"
                                >
                                    {formError}
                                </div>
                            )}

                            <div className="pt-1">
                                <button
                                    type="submit"
                                    disabled={
                                        isSubmitting
                                        || loadingBanks
                                        || bankOptions.length === 0
                                        || !acceptedTerms
                                    }
                                    className="w-full min-h-[48px] bg-white px-6 py-4 text-sm sm:text-base font-extrabold uppercase tracking-[0.18em] text-black transition hover:bg-white/90 disabled:opacity-40 cursor-pointer"
                                >
                                    {isSubmitting
                                        ? t("eventDetail.processing")
                                        : t("eventDetail.reserveOrder")}
                                </button>
                                <p className="mt-3 flex items-center justify-center gap-2 text-xs text-white/50 text-center">
                                    <ShieldCheck size={14} className="shrink-0" />
                                    <span>
                                        {cart.gated_early_bird
                                            ? t("eventDetail.earlyBirdLimit")
                                            : `${t("eventDetail.checkoutStep1Title")} · 60:00 min`}
                                    </span>
                                </p>
                            </div>
                        </form>
                    </div>
                </div>
            </div>
        </section>
    );
}
