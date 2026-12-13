import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
    ArrowLeft,
    Calendar,
    Check,
    Clock,
    Copy,
    FileCheck2,
    Landmark,
    MapPin,
    Ticket,
    Upload,
} from "lucide-react";
import { getEvent, getOrder, getPaymentInfo, uploadReceipt } from "../lib/api";
import {
    copyToClipboard,
    extractBankOptions,
    formatCurrency,
    resolveBankAccountsForSelection,
    resolveDualTotals,
    resolveEventDisplay,
} from "../lib/checkoutUtils";
import { useTranslation } from "../lib/useTranslation";

function CopyDetailRow({ label, value, copyValue, fieldKey, copiedField, onCopy, t, mono = false }) {
    const canCopy = Boolean(copyValue && String(copyValue).trim() !== "" && copyValue !== "—");
    const isCopied = copiedField === fieldKey;

    return (
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 bg-black/75">
            <div className="min-w-0 flex-1">
                <p className="text-xs uppercase tracking-[0.18em] text-white/50">
                    {label}
                </p>
                <p
                    className={`mt-1 text-base font-bold text-white break-words ${
                        mono ? "font-mono tabular-nums tracking-tight" : ""
                    }`}
                >
                    {value || "—"}
                </p>
            </div>

            {canCopy && (
                <button
                    type="button"
                    onClick={() => onCopy(fieldKey, copyValue)}
                    className={`inline-flex shrink-0 items-center gap-1.5 border px-3 py-2 text-xs font-bold uppercase tracking-[0.12em] transition cursor-pointer ${
                        isCopied
                            ? "border-white bg-white text-black"
                            : "border-white/25 bg-white/[0.06] text-white hover:bg-white hover:text-black"
                    }`}
                >
                    {isCopied ? (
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
            )}
        </div>
    );
}

export default function Order() {
    const location = useLocation();
    const [searchParams] = useSearchParams();
    const { language, t } = useTranslation();

    const orderId = searchParams.get("id")
        || location.state?.order?.id
        || location.state?.order?.order_id;
    const token = searchParams.get("token")
        || location.state?.order?.token
        || location.state?.order?.access_token
        || location.state?.order?.order_token
        || location.state?.order?.order_access_token;

    const initialBank = (
        searchParams.get("bank")
        || location.state?.selectedBank
        || location.state?.order?.selected_bank
        || "lafise"
    ).toLowerCase();

    const [order, setOrder] = useState(() => (
        location.state?.order ? { ...location.state.order, token } : null
    ));
    const [hydratedEvent, setHydratedEvent] = useState(
        () => location.state?.event ?? location.state?.order?.event ?? null
    );
    const [paymentInfo, setPaymentInfo] = useState(null);
    const [selectedBank, setSelectedBank] = useState(initialBank);
    const [receipt, setReceipt] = useState(null);
    const [receiptUploaded, setReceiptUploaded] = useState(false);
    const [orderStatus, setOrderStatus] = useState(location.state?.order?.status ?? null);
    const [reservationSeconds, setReservationSeconds] = useState(null);
    const [copiedField, setCopiedField] = useState(null);
    const [error, setError] = useState("");
    const [isUploading, setIsUploading] = useState(false);

    const stateEvent = hydratedEvent ?? order?.event ?? null;
    const stateTicket = location.state?.ticket ?? order?.items?.[0]?.ticket_type ?? null;
    const stateQuantity = useMemo(() => {
        if (Array.isArray(order?.items) && order.items.length > 0) {
            const sum = order.items.reduce(
                (acc, item) => acc + (Number(item?.quantity) || 0),
                0
            );
            if (sum > 0) {
                return sum;
            }
        }
        return Number(location.state?.quantity ?? order?.quantity) || 1;
    }, [location.state?.quantity, order]);

    const bankOptions = useMemo(
        () => extractBankOptions(stateEvent, order, paymentInfo),
        [stateEvent, order, paymentInfo]
    );

    useEffect(() => {
        if (bankOptions.length > 0 && !bankOptions.includes(selectedBank)) {
            setSelectedBank(bankOptions[0]);
        }
    }, [bankOptions, selectedBank]);

    useEffect(() => {
        let cancelled = false;

        if (!orderId) {
            setError(t("eventDetail.orderNotFound"));
            return () => {
                cancelled = true;
            };
        }

        if (!order) {
            getOrder(orderId, token)
                .then((data) => {
                    if (!cancelled) {
                        setOrder({
                            ...data,
                            token: token
                                || data.token
                                || data.access_token
                                || data.order_token
                                || data.order_access_token,
                        });
                        if (data.event) {
                            setHydratedEvent(data.event);
                        }
                        if (data.status) {
                            setOrderStatus(data.status);
                        }
                        if (data.selected_bank) {
                            setSelectedBank(String(data.selected_bank).toLowerCase());
                        }
                    }
                })
                .catch((loadError) => {
                    console.error(loadError);
                    if (!cancelled) {
                        setError(t("eventDetail.orderNotFound"));
                    }
                });
        }

        return () => {
            cancelled = true;
        };
    }, [order, orderId, t, token]);

    useEffect(() => {
        const eventIdToLoad = order?.event_id;
        if (hydratedEvent || !eventIdToLoad) {
            return;
        }

        let cancelled = false;
        getEvent(eventIdToLoad)
            .then((eventData) => {
                if (!cancelled && eventData) {
                    setHydratedEvent(eventData);
                }
            })
            .catch(() => {
                // Non-blocking enrichment for direct /order?id=... loads
            });

        return () => {
            cancelled = true;
        };
    }, [hydratedEvent, order?.event_id]);

    useEffect(() => {
        let cancelled = false;

        getPaymentInfo(token)
            .then((data) => {
                if (!cancelled) {
                    setPaymentInfo(data);
                }
            })
            .catch((loadError) => {
                console.error(loadError);
                if (!cancelled) {
                    setError(t("eventDetail.orderFailed"));
                }
            });

        return () => {
            cancelled = true;
        };
    }, [t, token]);

    useEffect(() => {
        if (!order) {
            setReservationSeconds(null);
            return;
        }

        const expiration = order.expires_at ?? order.reservation_expires_at;
        const expirationTime = expiration
            ? Date.parse(expiration)
            : Date.parse(order.created_at) + 20 * 60 * 1000;

        if (!Number.isFinite(expirationTime)) {
            setReservationSeconds(null);
            return;
        }

        const updateRemainingTime = () => {
            setReservationSeconds(Math.max(0, Math.ceil((expirationTime - Date.now()) / 1000)));
        };

        updateRemainingTime();
        const intervalId = window.setInterval(updateRemainingTime, 1000);
        return () => window.clearInterval(intervalId);
    }, [order]);

    async function handleCopy(fieldKey, value) {
        const ok = await copyToClipboard(value);
        if (ok) {
            setCopiedField(fieldKey);
            window.setTimeout(() => {
                setCopiedField((current) => (current === fieldKey ? null : current));
            }, 1800);
        }
    }

    async function handleReceiptUpload() {
        if (!receipt) {
            setError(t("eventDetail.selectReceiptFirst"));
            return;
        }

        setIsUploading(true);
        setError("");

        try {
            const orderToken = token
                || order.token
                || order.access_token
                || order.order_token
                || order.order_access_token;
            await uploadReceipt(orderId, receipt, orderToken);
            const updatedOrder = await getOrder(orderId, orderToken);
            setOrder({ ...updatedOrder, token: orderToken });
            setOrderStatus(updatedOrder.status);
            setReceiptUploaded(true);
        } catch (uploadError) {
            console.error(uploadError);
            setError(t("eventDetail.receiptUploadFailed"));
        } finally {
            setIsUploading(false);
        }
    }

    const bankAccounts = resolveBankAccountsForSelection({
        selectedBank,
        paymentInfo,
        order,
        event: stateEvent,
    });
    const fallbackBankAccount = {
        bankName: selectedBank.toUpperCase(),
        accountHolder: null,
        accountNumber: null,
        accountType: null,
        currency: null,
    };
    const accountsToRender = bankAccounts.length > 0 ? bankAccounts : [fallbackBankAccount];

    const referenceCode =
        order?.order_number
        || order?.reference_code
        || order?.id
        || order?.order_id;

    const totals = resolveDualTotals({
        event: stateEvent,
        ticket: stateTicket,
        quantity: stateQuantity,
        order,
    });

    const eventDisplay = resolveEventDisplay(
        stateEvent,
        language,
        t("eventDetail.secretLocation")
    );
    const eventName = eventDisplay.name || order?.event_name;
    const eventImage = eventDisplay.imageUrl || order?.event_image_url;
    const ticketName = stateTicket?.name || order?.items?.[0]?.ticket_name || order?.ticket_name;

    const reservationTime = reservationSeconds === null
        ? null
        : `${String(Math.floor(reservationSeconds / 60)).padStart(2, "0")}:${String(reservationSeconds % 60).padStart(2, "0")}`;
    const isUrgent = reservationSeconds !== null && reservationSeconds <= 300;

    const guideSteps = [
        {
            num: "01",
            title: t("eventDetail.step1Title"),
            desc: t("eventDetail.step1Desc"),
        },
        {
            num: "02",
            title: t("eventDetail.step2Title"),
            desc: t("eventDetail.step2Desc"),
        },
        {
            num: "03",
            title: t("eventDetail.step3Title"),
            desc: t("eventDetail.step3Desc"),
        },
    ];

    if (!order) {
        return (
            <section className="max-w-5xl mx-auto px-3 sm:px-6 pt-32 sm:pt-40 pb-20 text-white">
                <div className="border border-white/15 bg-white/[0.02] p-6 sm:p-8">
                    <p className="mb-6 text-base text-white/80">
                        {error || t("eventDetail.loading")}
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

    return (
        <section className="max-w-5xl mx-auto px-3 sm:px-6 pt-28 sm:pt-36 pb-16 sm:pb-24 text-white">
            <div className="mb-6 flex items-center justify-between gap-4">
                <Link
                    to="/events"
                    className="inline-flex items-center gap-2 text-sm uppercase tracking-[0.18em] text-white/60 transition hover:text-white"
                >
                    <ArrowLeft size={16} />
                    {t("eventDetail.backToEvents")}
                </Link>
                <span className="text-xs uppercase tracking-[0.25em] text-white/45">
                    {t("eventDetail.orderReservation")}
                </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-start">
                {/* Left Column: Event Summary, Dual-Currency Total, Timer & Reference */}
                <aside className="lg:col-span-5 lg:sticky lg:top-28 space-y-5">
                    <div className="border border-white/15 bg-white/[0.02] overflow-hidden">
                        {(eventName || ticketName) && (
                            <div className="p-4 sm:p-6 border-b border-white/10">
                                <p className="text-xs uppercase tracking-[0.25em] text-white/50 mb-4">
                                    {t("eventDetail.orderSummary")}
                                </p>
                                <div className="flex items-start gap-4">
                                    {eventImage && (
                                        <div className="h-16 w-16 shrink-0 overflow-hidden border border-white/15 bg-black">
                                            <img
                                                src={eventImage}
                                                alt={eventName || t("eventDetail.order")}
                                                className="h-full w-full object-cover"
                                            />
                                        </div>
                                    )}
                                    <div className="min-w-0 flex-1">
                                        {eventName && (
                                            <h2 className="text-xl font-bold leading-tight text-white">
                                                {eventName}
                                            </h2>
                                        )}
                                        <div className="mt-2 space-y-1 text-sm text-white/65">
                                            {ticketName && (
                                                <p className="flex items-center gap-2 text-white/80">
                                                    <Ticket size={14} className="shrink-0 text-white/45" />
                                                    <span>
                                                        {ticketName} × {stateQuantity}
                                                    </span>
                                                </p>
                                            )}
                                            {eventDisplay.formattedDate && (
                                                <p className="flex items-center gap-2">
                                                    <Calendar size={14} className="shrink-0 text-white/45" />
                                                    <span>{eventDisplay.formattedDate}</span>
                                                </p>
                                            )}
                                            {eventDisplay.location && (
                                                <p className="flex items-center gap-2">
                                                    <MapPin size={14} className="shrink-0 text-white/45" />
                                                    <span className="truncate">{eventDisplay.location}</span>
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {totals.subtotal !== null && totals.serviceFee !== null && totals.serviceFee > 0 && (
                            <div className="px-4 py-3.5 sm:px-6 border-b border-white/10 space-y-2 text-sm">
                                <div className="flex items-center justify-between gap-3 text-white/65">
                                    <span>{t("eventDetail.subtotal")}</span>
                                    <span className="font-mono tabular-nums">
                                        {formatCurrency(totals.subtotal, totals.primaryCurrency)}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between gap-3 text-white/65">
                                    <span>{t("eventDetail.serviceFee")}</span>
                                    <span className="font-mono tabular-nums">
                                        {formatCurrency(totals.serviceFee, totals.primaryCurrency)}
                                    </span>
                                </div>
                            </div>
                        )}

                        {/* Prominent Dual-Currency Total (Primary & Secondary) */}
                        {(totals.primaryFormatted || totals.secondaryFormatted) && (
                            <div className="p-4 sm:p-6 border-b border-white/10 bg-white/[0.04]">
                                <p className="text-xs uppercase tracking-[0.25em] text-white/55 mb-2">
                                    {t("eventDetail.totalToPay")}
                                </p>
                                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
                                    {totals.primaryFormatted && (
                                        <p className="font-mono text-3xl sm:text-4xl font-extrabold tracking-tight text-white tabular-nums">
                                            {totals.primaryFormatted}
                                        </p>
                                    )}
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
                        )}

                        {/* Reference Code with One-Tap Copy */}
                        <div className="divide-y divide-white/10">
                            <CopyDetailRow
                                label={t("eventDetail.referenceCode")}
                                value={referenceCode}
                                copyValue={referenceCode}
                                fieldKey="reference"
                                copiedField={copiedField}
                                onCopy={handleCopy}
                                t={t}
                                mono
                            />
                        </div>
                    </div>

                    {/* Reservation Countdown Timer */}
                    {reservationTime !== null && (
                        <div
                            className={`border px-4 py-4 sm:px-6 sm:py-5 ${
                                isUrgent
                                    ? "border-red-500/50 bg-red-950/35 text-red-200"
                                    : "border-white/15 bg-white/[0.02] text-white"
                            }`}
                            role="timer"
                            aria-live="off"
                        >
                            <div className="flex items-center justify-between gap-3">
                                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] opacity-80">
                                    <Clock size={15} />
                                    {reservationSeconds === 0
                                        ? t("eventDetail.reservationExpired")
                                        : t("eventDetail.reservationTimeRemaining")}
                                </p>
                            </div>
                            <p className="mt-2 font-mono text-4xl sm:text-5xl font-extrabold tracking-tight tabular-nums">
                                {reservationTime}
                            </p>
                        </div>
                    )}
                </aside>

                {/* Right Column: 3-Step Guide + High-Contrast Bank Details + Receipt Upload */}
                <div className="lg:col-span-7 space-y-5">
                    {/* Crisp 3-Step Payment Guide (>= 14px font size) */}
                    <div className="border border-white/15 bg-white/[0.02] p-4 sm:p-7">
                        <p className="text-xs uppercase tracking-[0.25em] text-white/50 mb-2">
                            {t("eventDetail.paymentInstructions")}
                        </p>
                        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white mb-6">
                            {t("eventDetail.paymentGuideTitle")}
                        </h1>

                        <ol className="space-y-3.5">
                            {guideSteps.map((step) => (
                                <li
                                    key={step.num}
                                    className="flex items-start gap-3.5 border border-white/10 bg-black/60 p-4"
                                >
                                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center border border-white/30 bg-black font-mono text-xs font-bold text-white">
                                        {step.num}
                                    </span>
                                    <div className="min-w-0">
                                        <p className="text-base font-bold text-white leading-snug">
                                            {step.title}
                                        </p>
                                        <p className="mt-1 text-sm text-white/70 leading-relaxed">
                                            {step.desc}
                                        </p>
                                    </div>
                                </li>
                            ))}
                        </ol>
                    </div>

                    {/* High-Contrast Bank Account Details with One-Tap Copy */}
                    <div className="border border-white/15 bg-white/[0.02] p-4 sm:p-7">
                        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                            <div className="flex items-center gap-2">
                                <Landmark size={18} className="text-white/70" />
                                <h2 className="text-base font-bold uppercase tracking-[0.15em] text-white">
                                    {t("eventDetail.bankDetailsTitle")}
                                </h2>
                            </div>

                            {bankOptions.length > 1 && (
                                <div className="flex flex-wrap gap-1.5">
                                    {bankOptions.map((bank) => {
                                        const isActive = selectedBank === bank;
                                        return (
                                            <button
                                                key={bank}
                                                type="button"
                                                onClick={() => setSelectedBank(bank)}
                                                aria-pressed={isActive}
                                                className={`border px-3 py-1.5 text-xs font-bold uppercase tracking-[0.14em] transition cursor-pointer ${
                                                    isActive
                                                        ? "border-white bg-white text-black"
                                                        : "border-white/20 bg-black text-white/75 hover:border-white/50 hover:text-white"
                                                }`}
                                            >
                                                {bank.toUpperCase()}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        <div className="space-y-4">
                            {accountsToRender.map((acct, index) => {
                                const keyPrefix = `acct-${index}`;
                                const typeValue = [acct.accountType, acct.currency]
                                    .filter(Boolean)
                                    .join(" · ");

                                return (
                                    <div
                                        key={keyPrefix}
                                        className="border border-white/15 divide-y divide-white/15"
                                    >
                                        <CopyDetailRow
                                            label={t("eventDetail.bank")}
                                            value={acct.bankName || selectedBank.toUpperCase()}
                                            copyValue={acct.bankName || selectedBank.toUpperCase()}
                                            fieldKey={`${keyPrefix}-bank`}
                                            copiedField={copiedField}
                                            onCopy={handleCopy}
                                            t={t}
                                        />
                                        <CopyDetailRow
                                            label={t("eventDetail.accountHolder")}
                                            value={acct.accountHolder}
                                            copyValue={acct.accountHolder}
                                            fieldKey={`${keyPrefix}-holder`}
                                            copiedField={copiedField}
                                            onCopy={handleCopy}
                                            t={t}
                                        />
                                        <CopyDetailRow
                                            label={
                                                acct.currency
                                                    ? `${t("eventDetail.account")} (${acct.currency})`
                                                    : t("eventDetail.account")
                                            }
                                            value={acct.accountNumber}
                                            copyValue={acct.accountNumber}
                                            fieldKey={`${keyPrefix}-account`}
                                            copiedField={copiedField}
                                            onCopy={handleCopy}
                                            t={t}
                                            mono
                                        />
                                        {typeValue && (
                                            <CopyDetailRow
                                                label={t("eventDetail.accountType")}
                                                value={typeValue}
                                                copyValue={null}
                                                fieldKey={`${keyPrefix}-type`}
                                                copiedField={copiedField}
                                                onCopy={handleCopy}
                                                t={t}
                                            />
                                        )}
                                    </div>
                                );
                            })}

                            {(totals.totalNio !== null || totals.totalUsd !== null) && (
                                <div className="border border-white/15 divide-y divide-white/15">
                                    {totals.primaryCurrency === "USD" ? (
                                        <>
                                            {totals.totalUsd !== null && (
                                                <CopyDetailRow
                                                    label={t("eventDetail.amountUsd")}
                                                    value={formatCurrency(totals.totalUsd, "USD")}
                                                    copyValue={totals.totalUsd.toFixed(2)}
                                                    fieldKey="amount-usd"
                                                    copiedField={copiedField}
                                                    onCopy={handleCopy}
                                                    t={t}
                                                    mono
                                                />
                                            )}
                                            {totals.totalNio !== null && (
                                                <CopyDetailRow
                                                    label={t("eventDetail.amountNio")}
                                                    value={`${totals.nioEstimated ? "≈ " : ""}${formatCurrency(totals.totalNio, "NIO")}`}
                                                    copyValue={totals.totalNio.toFixed(2)}
                                                    fieldKey="amount-nio"
                                                    copiedField={copiedField}
                                                    onCopy={handleCopy}
                                                    t={t}
                                                    mono
                                                />
                                            )}
                                        </>
                                    ) : (
                                        <>
                                            {totals.totalNio !== null && (
                                                <CopyDetailRow
                                                    label={t("eventDetail.amountNio")}
                                                    value={formatCurrency(totals.totalNio, "NIO")}
                                                    copyValue={totals.totalNio.toFixed(2)}
                                                    fieldKey="amount-nio"
                                                    copiedField={copiedField}
                                                    onCopy={handleCopy}
                                                    t={t}
                                                    mono
                                                />
                                            )}
                                            {totals.totalUsd !== null && (
                                                <CopyDetailRow
                                                    label={t("eventDetail.amountUsd")}
                                                    value={`${totals.usdEstimated ? "≈ " : ""}${formatCurrency(totals.totalUsd, "USD")}`}
                                                    copyValue={totals.totalUsd.toFixed(2)}
                                                    fieldKey="amount-usd"
                                                    copiedField={copiedField}
                                                    onCopy={handleCopy}
                                                    t={t}
                                                    mono
                                                />
                                            )}
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Step 3: Receipt Upload Card */}
                    <div className="border border-white/15 bg-white/[0.02] p-4 sm:p-7">
                        <h2 className="text-base font-bold uppercase tracking-[0.15em] text-white mb-4">
                            {t("eventDetail.selectReceipt")}
                        </h2>

                        <label
                            htmlFor="receipt"
                            className="flex flex-col items-center justify-center gap-2.5 border border-dashed border-white/30 bg-black/60 px-4 py-8 text-center transition hover:border-white hover:bg-white/[0.04] cursor-pointer"
                        >
                            {receipt ? (
                                <>
                                    <FileCheck2 size={28} className="text-white" />
                                    <span className="text-base font-semibold text-white break-all">
                                        {receipt.name}
                                    </span>
                                    <span className="text-sm text-white/55 underline underline-offset-4">
                                        {t("eventDetail.changeReceipt")}
                                    </span>
                                </>
                            ) : (
                                <>
                                    <Upload size={26} className="text-white/65" />
                                    <span className="text-base font-semibold text-white">
                                        {t("eventDetail.selectReceipt")}
                                    </span>
                                    <span className="text-sm text-white/55">
                                        {t("eventDetail.receiptDropzoneHint")}
                                    </span>
                                </>
                            )}
                        </label>
                        <input
                            id="receipt"
                            type="file"
                            accept="image/*,.pdf"
                            onChange={(inputEvent) => setReceipt(inputEvent.target.files?.[0] ?? null)}
                            className="sr-only"
                        />

                        <button
                            type="button"
                            onClick={handleReceiptUpload}
                            disabled={isUploading}
                            className="mt-5 w-full bg-white px-6 py-4 text-sm sm:text-base font-extrabold uppercase tracking-[0.18em] text-black transition hover:bg-white/90 disabled:opacity-50 cursor-pointer"
                        >
                            {isUploading ? t("eventDetail.processing") : t("eventDetail.sendReceipt")}
                        </button>

                        {error && (
                            <div
                                role="alert"
                                className="mt-4 border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm font-medium text-red-300"
                            >
                                {error}
                            </div>
                        )}

                        {receiptUploaded && (
                            <div className="mt-4 border border-white/25 bg-white/[0.04] px-4 py-3 text-sm font-medium text-white">
                                {t("eventDetail.receiptSent")}
                            </div>
                        )}

                        {orderStatus === "review" && (
                            <p className="mt-3 text-sm font-bold text-yellow-400">
                                {t("eventDetail.paymentReview")}
                            </p>
                        )}
                        {orderStatus === "approved" && (
                            <p className="mt-3 text-sm font-bold text-green-400">
                                {t("eventDetail.paymentApproved")}
                            </p>
                        )}
                        {orderStatus === "rejected" && (
                            <p className="mt-3 text-sm font-bold text-red-400">
                                {t("eventDetail.paymentRejected")}
                            </p>
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
}
