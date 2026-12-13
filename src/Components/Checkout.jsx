import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Calendar, Check, Copy, Landmark, MapPin, ShieldCheck, Ticket } from "lucide-react";
import { createOrder, getEvent } from "../lib/api";
import {
    copyToClipboard,
    extractBankOptions,
    formatCurrency,
    getTicketAvailability,
    resolveBankAccountsForSelection,
    resolveDualTotals,
    resolveEventDisplay,
} from "../lib/checkoutUtils";
import { useTranslation } from "../lib/useTranslation";

export default function Checkout() {
    const location = useLocation();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { language, t } = useTranslation();

    const eventId = searchParams.get("event_id") || location.state?.event?.id;
    const ticketId = searchParams.get("ticket_type_id") || location.state?.ticket?.id;
    const [event, setEvent] = useState(location.state?.event ?? null);
    const [ticket, setTicket] = useState(location.state?.ticket ?? null);
    const rawQuantity = Math.max(1, Number(location.state?.quantity ?? searchParams.get("quantity")) || 1);

    const [fullName, setFullName] = useState("");
    const [email, setEmail] = useState("");
    const [confirmEmail, setConfirmEmail] = useState("");
    const [selectedBank, setSelectedBank] = useState("lafise");
    const [copiedField, setCopiedField] = useState(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [formError, setFormError] = useState("");
    const [loading, setLoading] = useState(!location.state?.event || !location.state?.ticket);

    const bankOptions = useMemo(() => extractBankOptions(event, null, null), [event]);

    useEffect(() => {
        if (bankOptions.length > 0 && !bankOptions.includes(selectedBank)) {
            setSelectedBank(bankOptions[0]);
        }
    }, [bankOptions, selectedBank]);

    useEffect(() => {
        if (!eventId || !ticketId) {
            setLoading(false);
            return;
        }

        if (event?.ticket_types?.some((item) => String(item.id) === String(ticketId))) {
            setTicket(event.ticket_types.find((item) => String(item.id) === String(ticketId)));
            setLoading(false);
            return;
        }

        let cancelled = false;
        setLoading(true);

        getEvent(eventId)
            .then((data) => {
                if (cancelled) {
                    return;
                }

                const selectedTicket = data.ticket_types?.find(
                    (item) => String(item.id) === String(ticketId)
                );
                if (!selectedTicket) {
                    setFormError(t("eventDetail.ticketUnavailable"));
                    return;
                }

                setEvent(data);
                setTicket(selectedTicket);
            })
            .catch((error) => {
                console.error(error);
                if (!cancelled) {
                    setFormError(t("eventDetail.orderFailed"));
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [event, eventId, ticketId, t]);

    const availability = getTicketAvailability(ticket);
    const quantity = availability.maxSelectable
        ? Math.min(rawQuantity, availability.maxSelectable)
        : rawQuantity;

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
        if (!event || !ticket || availability.isSoldOut) {
            return;
        }

        if (email.trim().toLowerCase() !== confirmEmail.trim().toLowerCase()) {
            setFormError(t("eventDetail.emailMismatch"));
            return;
        }

        setFormError("");
        setIsSubmitting(true);

        try {
            const responseData = await createOrder({
                event_id: event.id || eventId,
                full_name: fullName,
                email,
                confirm_email: confirmEmail,
                items: [{ ticket_type_id: ticket.id, quantity }],
                payment_method: "bank_transfer",
                selected_bank: selectedBank,
            });

            const orderData = responseData.data ?? responseData;
            const orderId = orderData.id ?? orderData.order_id;
            if (!orderId) {
                throw new Error("Order response did not include an order ID");
            }

            const tokenFields = [
                responseData.customer_access_token,
                responseData.data?.customer_access_token,
                responseData.token,
                responseData.access_token,
                responseData.order_access_token,
                responseData.data?.token,
                responseData.data?.access_token,
                responseData.data?.order_access_token,
            ];
            const token = tokenFields.find(
                (value) => typeof value === "string" && value.trim().length > 0
            );
            if (token) {
                try {
                    window.localStorage.setItem("ticketni_order_access_token", token);
                    window.localStorage.setItem(`ticketni_token_${orderId}`, token);
                    window.sessionStorage.setItem("ticketni_order_access_token", token);
                    console.info("MZM order authorization token found and stored.");
                } catch (storageError) {
                    console.warn("Could not persist the MZM order authorization token.", storageError);
                }
            } else {
                console.warn("MZM order response did not include an authorization token.");
            }

            const params = new URLSearchParams({
                id: String(orderId),
                bank: selectedBank,
            });

            navigate(`/order?${params.toString()}`, {
                state: {
                    order: { ...orderData, token },
                    selectedBank,
                    event,
                    ticket,
                    quantity,
                },
            });
        } catch (error) {
            console.error(error);
            setFormError(t("eventDetail.orderFailed"));
        } finally {
            setIsSubmitting(false);
        }
    }

    if (loading) {
        return (
            <section className="max-w-5xl mx-auto px-3 sm:px-6 pt-32 sm:pt-40 pb-20 text-white">
                <div className="border border-white/15 bg-white/[0.02] p-6 text-base text-white/70">
                    {t("eventDetail.loading")}
                </div>
            </section>
        );
    }

    if (!event || !ticket || availability.isSoldOut) {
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

    const display = resolveEventDisplay(event, language, t("eventDetail.secretLocation"));
    const totals = resolveDualTotals({ event, ticket, quantity });
    const previewBankAccounts = resolveBankAccountsForSelection({ selectedBank, event });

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
        <section className="max-w-5xl mx-auto px-3 sm:px-6 pt-28 sm:pt-36 pb-16 sm:pb-24 text-white">
            <div className="mb-6 flex items-center justify-between gap-4">
                <Link
                    to={`/events/${encodeURIComponent(event.id || eventId)}`}
                    className="inline-flex items-center gap-2 text-sm uppercase tracking-[0.18em] text-white/60 transition hover:text-white"
                >
                    <ArrowLeft size={16} />
                    {t("eventDetail.backToEvents")}
                </Link>
                <span className="text-xs uppercase tracking-[0.25em] text-white/40">
                    MZM RECORDS
                </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-start">
                {/* Left Column: Event & Ticket Summary */}
                <aside className="lg:col-span-5 lg:sticky lg:top-28 space-y-5">
                    <div className="border border-white/15 bg-white/[0.02] overflow-hidden">
                        <div className="p-4 sm:p-6 border-b border-white/10">
                            <p className="text-xs uppercase tracking-[0.25em] text-white/50 mb-4">
                                {t("eventDetail.orderSummary")}
                            </p>

                            <div className="flex items-start gap-4">
                                {display.imageUrl && (
                                    <div className="h-20 w-20 shrink-0 overflow-hidden border border-white/15 bg-black">
                                        <img
                                            src={display.imageUrl}
                                            alt={display.name}
                                            className="h-full w-full object-cover"
                                        />
                                    </div>
                                )}
                                <div className="min-w-0 flex-1">
                                    <h2 className="text-xl sm:text-2xl font-bold leading-tight text-white">
                                        {display.name}
                                    </h2>
                                    <div className="mt-2.5 space-y-1.5 text-sm text-white/65">
                                        {display.formattedDate && (
                                            <p className="flex items-center gap-2">
                                                <Calendar size={14} className="shrink-0 text-white/45" />
                                                <span>{display.formattedDate}</span>
                                            </p>
                                        )}
                                        {display.location && (
                                            <p className="flex items-center gap-2">
                                                <MapPin size={14} className="shrink-0 text-white/45" />
                                                <span className="truncate">{display.location}</span>
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="p-4 sm:p-6 border-b border-white/10 space-y-2.5 text-sm">
                            <div className="flex items-center justify-between gap-3">
                                <span className="flex items-center gap-2 text-white/70">
                                    <Ticket size={15} className="text-white/45" />
                                    <span className="font-medium text-white">{ticket.name}</span>
                                </span>
                                <span className="font-mono tabular-nums text-white/80">
                                    {quantity} × {totals.unitPrimaryFormatted ?? "—"}
                                </span>
                            </div>

                            {totals.subtotal !== null && totals.serviceFee !== null && totals.serviceFee > 0 && (
                                <>
                                    <div className="flex items-center justify-between gap-3 text-white/60">
                                        <span>{t("eventDetail.subtotal")}</span>
                                        <span className="font-mono tabular-nums">
                                            {formatCurrency(totals.subtotal, totals.primaryCurrency)}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-3 text-white/60">
                                        <span>{t("eventDetail.serviceFee")}</span>
                                        <span className="font-mono tabular-nums">
                                            {formatCurrency(totals.serviceFee, totals.primaryCurrency)}
                                        </span>
                                    </div>
                                </>
                            )}
                        </div>

                        {/* Prominent Dual-Currency Total (Primary & Secondary) */}
                        <div className="p-4 sm:p-6 bg-white/[0.04]">
                            <p className="text-xs uppercase tracking-[0.25em] text-white/55 mb-2">
                                {t("eventDetail.totalToPay")}
                            </p>
                            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
                                <p className="font-mono text-3xl sm:text-4xl font-extrabold tracking-tight text-white tabular-nums">
                                    {totals.primaryFormatted ?? "—"}
                                </p>
                                {totals.secondaryFormatted && (
                                    <p className="font-mono text-lg sm:text-xl font-bold text-white/85 tabular-nums">
                                        {totals.secondaryFormatted}
                                    </p>
                                )}
                            </div>
                            <p className="mt-2.5 text-sm text-white/55">
                                {t("eventDetail.dualCurrencyNote")}
                            </p>
                        </div>
                    </div>

                    {/* 3-Step Payment Overview */}
                    <div className="border border-white/15 bg-white/[0.02] p-4 sm:p-6">
                        <p className="text-xs uppercase tracking-[0.25em] text-white/50 mb-4">
                            {t("eventDetail.howItWorks")}
                        </p>
                        <ol className="space-y-4">
                            {steps.map((step) => (
                                <li key={step.num} className="flex items-start gap-3.5">
                                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center border border-white/30 bg-black font-mono text-xs font-bold text-white">
                                        {step.num}
                                    </span>
                                    <div className="min-w-0">
                                        <p className="text-sm font-bold text-white leading-snug">
                                            {step.title}
                                        </p>
                                        <p className="mt-1 text-sm text-white/65 leading-relaxed">
                                            {step.desc}
                                        </p>
                                    </div>
                                </li>
                            ))}
                        </ol>
                    </div>
                </aside>

                {/* Right Column: Attendee Form & Bank Selection */}
                <div className="lg:col-span-7">
                    <div className="border border-white/15 bg-white/[0.02] p-4 sm:p-7 md:p-8">
                        <div className="mb-6 pb-5 border-b border-white/10">
                            <p className="text-xs uppercase tracking-[0.28em] text-white/45 mb-2">
                                {t("eventDetail.attendeeDetails")}
                            </p>
                            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
                                {t("eventDetail.checkout")}
                            </h1>
                        </div>

                        <form onSubmit={handleSubmit} className="space-y-6">
                            <div className="space-y-4">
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
                                        onChange={(inputEvent) => setFullName(inputEvent.target.value)}
                                        required
                                        className="w-full border border-white/20 bg-black px-4 py-3.5 text-base text-white placeholder:text-white/35 transition focus:border-white focus:outline-none"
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
                                            onChange={(inputEvent) => setEmail(inputEvent.target.value)}
                                            required
                                            className="w-full border border-white/20 bg-black px-4 py-3.5 text-base text-white placeholder:text-white/35 transition focus:border-white focus:outline-none"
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
                                            autoComplete="email"
                                            placeholder="you@email.com"
                                            value={confirmEmail}
                                            onChange={(inputEvent) => setConfirmEmail(inputEvent.target.value)}
                                            required
                                            className="w-full border border-white/20 bg-black px-4 py-3.5 text-base text-white placeholder:text-white/35 transition focus:border-white focus:outline-none"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="pt-2 border-t border-white/10">
                                <div className="flex items-center gap-2 mb-1.5">
                                    <Landmark size={16} className="text-white/60" />
                                    <h2 className="text-sm font-bold uppercase tracking-[0.16em] text-white">
                                        {t("eventDetail.paymentMethod")}
                                    </h2>
                                </div>
                                <p className="text-sm text-white/60 mb-4">
                                    {t("eventDetail.selectBankPrompt")}
                                </p>

                                <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                                    {bankOptions.map((bank) => {
                                        const isSelected = selectedBank === bank;
                                        return (
                                            <button
                                                key={bank}
                                                type="button"
                                                onClick={() => setSelectedBank(bank)}
                                                aria-pressed={isSelected}
                                                className={`border px-3 py-3.5 text-sm font-bold uppercase tracking-[0.14em] transition cursor-pointer ${
                                                    isSelected
                                                        ? "border-white bg-white text-black"
                                                        : "border-white/20 bg-black text-white hover:border-white/50"
                                                }`}
                                            >
                                                {bank.toUpperCase()}
                                            </button>
                                        );
                                    })}
                                </div>

                                {previewBankAccounts.length > 0 && (
                                    <div className="mt-4 space-y-3">
                                        {previewBankAccounts.map((acct, index) => {
                                            if (!acct.accountNumber) {
                                                return null;
                                            }
                                            const copyKey = `preview-account-${index}`;
                                            const labelSuffix = acct.currency ? ` (${acct.currency})` : "";

                                            return (
                                                <div
                                                    key={copyKey}
                                                    className="border border-white/15 bg-black/80 divide-y divide-white/10"
                                                >
                                                    {acct.accountHolder && (
                                                        <div className="flex items-center justify-between gap-3 px-4 py-3">
                                                            <div className="min-w-0">
                                                                <p className="text-xs uppercase tracking-[0.16em] text-white/50">
                                                                    {t("eventDetail.accountHolder")}
                                                                </p>
                                                                <p className="text-sm font-semibold text-white truncate">
                                                                    {acct.accountHolder}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    )}
                                                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                                                        <div className="min-w-0">
                                                            <p className="text-xs uppercase tracking-[0.16em] text-white/50">
                                                                {t("eventDetail.account")}{labelSuffix}
                                                            </p>
                                                            <p className="font-mono text-sm font-bold text-white tabular-nums">
                                                                {acct.accountNumber}
                                                            </p>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleCopy(copyKey, acct.accountNumber)}
                                                            className={`inline-flex shrink-0 items-center gap-1.5 border px-3 py-1.5 text-xs font-bold uppercase tracking-[0.12em] transition cursor-pointer ${
                                                                copiedField === copyKey
                                                                    ? "border-white bg-white text-black"
                                                                    : "border-white/25 bg-white/[0.06] text-white hover:bg-white hover:text-black"
                                                            }`}
                                                        >
                                                            {copiedField === copyKey ? (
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
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            {formError && (
                                <div
                                    role="alert"
                                    className="border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm font-medium text-red-300"
                                >
                                    {formError}
                                </div>
                            )}

                            <div className="pt-2">
                                <button
                                    type="submit"
                                    disabled={isSubmitting}
                                    className="w-full bg-white px-6 py-4 text-sm sm:text-base font-extrabold uppercase tracking-[0.18em] text-black transition hover:bg-white/90 disabled:opacity-50 cursor-pointer"
                                >
                                    {isSubmitting
                                        ? t("eventDetail.processing")
                                        : t("eventDetail.reserveOrder")}
                                </button>
                                <p className="mt-3 flex items-center justify-center gap-2 text-xs text-white/50">
                                    <ShieldCheck size={14} />
                                    <span>{t("eventDetail.checkoutStep1Title")} · 20:00 min</span>
                                </p>
                            </div>
                        </form>
                    </div>
                </div>
            </div>
        </section>
    );
}
