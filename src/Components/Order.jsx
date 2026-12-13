import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import {
    AlertTriangle,
    ArrowLeft,
    Calendar,
    Check,
    Clock,
    Copy,
    Download,
    ExternalLink,
    FileCheck2,
    Landmark,
    Lock,
    MapPin,
    Ticket,
    Upload,
} from "lucide-react";
import {
    getEvent,
    getOrder,
    getOrderTickets,
    getPaymentInfo,
    getTicketPdfBlob,
    getTicketQrBlob,
    saveOrderAccessToken,
    uploadReceipt,
} from "../lib/api";
import {
    BANKS,
    clearCart,
    copyToClipboard,
    extractEnabledBankAccounts,
    formatBankCurrency,
    formatDate,
    formatMoney,
    formatNioEquivalent,
    normalizeBankAccount,
    validateReceiptFile,
} from "../lib/checkoutUtils";
import { useTranslation } from "../lib/useTranslation";

function CopyDetailRow({ label, value, copyValue, fieldKey, copiedField, onCopy, t, mono = false }) {
    const canCopy = Boolean(copyValue && String(copyValue).trim() !== "" && copyValue !== "—");
    const isCopied = copiedField === fieldKey;

    return (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5 px-4 py-3.5 bg-black/75">
            <div className="min-w-[160px] flex-1">
                <p className="text-xs uppercase tracking-[0.18em] text-white/50">
                    {label}
                </p>
                <p
                    className={`mt-1 text-base font-bold text-white ${
                        mono ? "font-mono tabular-nums tracking-tight break-all" : "break-words"
                    }`}
                >
                    {value || "—"}
                </p>
            </div>

            {canCopy && (
                <button
                    type="button"
                    onClick={() => onCopy(fieldKey, copyValue)}
                    className={`inline-flex shrink-0 items-center justify-center gap-1.5 min-h-[40px] border px-3.5 py-2 text-xs font-bold uppercase tracking-[0.12em] transition cursor-pointer ${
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

function formatCountdown(remainingSeconds) {
    if (remainingSeconds === null) {
        return null;
    }
    const clamped = Math.max(0, remainingSeconds);
    const hours = Math.floor(clamped / 3600);
    const minutes = Math.floor((clamped % 3600) / 60);
    const seconds = clamped % 60;

    if (hours > 0) {
        return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    }
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export default function Order() {
    const { id: routeOrderId } = useParams();
    const location = useLocation();
    const [searchParams] = useSearchParams();
    const { language, t } = useTranslation();

    const orderId =
        routeOrderId
        || searchParams.get("id")
        || location.state?.order?.id
        || location.state?.order?.order_id;

    const initialTokenRef = useRef(
        searchParams.get("token")
        || location.state?.order?.token
        || location.state?.order?.customer_access_token
        || null
    );

    const [order, setOrder] = useState(() => location.state?.order ?? null);
    const [eventBankFallback, setEventBankFallback] = useState(null);
    const [paymentInfo, setPaymentInfo] = useState(null);
    const [tickets, setTickets] = useState([]);
    const [ticketMedia, setTicketMedia] = useState({});
    const [downloadingPdfId, setDownloadingPdfId] = useState(null);

    const [receipt, setReceipt] = useState(null);
    const [isDragging, setIsDragging] = useState(false);
    const [receiptUploaded, setReceiptUploaded] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const [uploadError, setUploadError] = useState("");

    const [reservationSeconds, setReservationSeconds] = useState(null);
    const [copiedField, setCopiedField] = useState(null);
    const [accessDenied, setAccessDenied] = useState(false);
    const [loadError, setLoadError] = useState("");

    // Scrub ?token= from URL & save into sessionStorage immediately (§4.5 & §7.1 #1)
    useEffect(() => {
        const urlToken = searchParams.get("token");
        if (urlToken && orderId) {
            initialTokenRef.current = urlToken;
            saveOrderAccessToken(urlToken, orderId);
            window.history.replaceState({}, "", `/order/${encodeURIComponent(orderId)}`);
        }
    }, [orderId, searchParams]);

    const loadOrderData = useCallback(async () => {
        if (!orderId) {
            setLoadError(t("eventDetail.orderNotFound"));
            return;
        }

        try {
            const data = await getOrder(orderId, initialTokenRef.current);
            setOrder(data);
            setAccessDenied(false);
            setLoadError("");

            if (data.status === "approved") {
                clearCart();
                try {
                    const ticketRes = await getOrderTickets(orderId, initialTokenRef.current);
                    setTickets(Array.isArray(ticketRes?.tickets) ? ticketRes.tickets : []);
                } catch (ticketErr) {
                    console.error("Failed to fetch approved tickets:", ticketErr);
                }
            }
        } catch (err) {
            console.error(err);
            if (err?.status === 401) {
                setAccessDenied(true);
            } else {
                setLoadError(err?.detail || t("eventDetail.orderNotFound"));
            }
        }
    }, [orderId, t]);

    // Initial fetch + 10-second polling (§4.5)
    useEffect(() => {
        loadOrderData();
        const intervalId = window.setInterval(loadOrderData, 10000);
        return () => window.clearInterval(intervalId);
    }, [loadOrderData]);

    // Fetch payment-info once on mount (§4.5)
    useEffect(() => {
        let cancelled = false;
        getPaymentInfo(initialTokenRef.current)
            .then((data) => {
                if (!cancelled) {
                    setPaymentInfo(data);
                }
            })
            .catch(() => {
                // Non-blocking
            });

        return () => {
            cancelled = true;
        };
    }, []);

    // Level-2 bank details fallback: if order.bank_details is missing on legacy orders, fetch event banks (§4.5)
    useEffect(() => {
        if (!order || order.bank_details || !order.event_id) {
            return;
        }

        let cancelled = false;
        getEvent(order.event_id, order.organizer_slug)
            .then((evData) => {
                if (cancelled) {
                    return;
                }
                const enabled = extractEnabledBankAccounts(evData);
                const selectedKey = String(order.selected_bank || "").toLowerCase();
                const match = enabled.find((b) => b.id === selectedKey) ?? enabled[0] ?? null;
                if (match) {
                    setEventBankFallback(match);
                }
            })
            .catch(() => {
                // Falls through to static BANKS fallback
            });

        return () => {
            cancelled = true;
        };
    }, [order]);

    // Reservation countdown timer — active ONLY when status === "pending" (§4.5)
    useEffect(() => {
        if (!order || order.status !== "pending") {
            setReservationSeconds(null);
            return;
        }

        const expiration = order.reserved_until ?? order.expires_at ?? order.reservation_expires_at;
        const expirationTime = expiration
            ? Date.parse(expiration)
            : Date.parse(order.created_at) + 60 * 60 * 1000;

        if (!Number.isFinite(expirationTime)) {
            setReservationSeconds(null);
            return;
        }

        const tick = () => {
            setReservationSeconds(Math.max(0, Math.ceil((expirationTime - Date.now()) / 1000)));
        };

        tick();
        const intervalId = window.setInterval(tick, 1000);
        return () => window.clearInterval(intervalId);
    }, [order]);

    // Authenticated QR Blob fetching with strict ObjectURL cleanup (§4.5 & §7.1 #7)
    useEffect(() => {
        if (!orderId || order?.status !== "approved" || tickets.length === 0) {
            return;
        }

        let cancelled = false;
        const createdUrls = [];

        async function loadQrs() {
            const nextMedia = {};
            for (const ticket of tickets) {
                try {
                    const blob = await getTicketQrBlob(orderId, ticket.id, initialTokenRef.current);
                    if (cancelled) {
                        return;
                    }
                    const url = URL.createObjectURL(blob);
                    createdUrls.push(url);
                    nextMedia[ticket.id] = url;
                } catch (qrErr) {
                    console.error(`Failed to load QR for ticket ${ticket.id}:`, qrErr);
                }
            }
            if (!cancelled) {
                setTicketMedia(nextMedia);
            }
        }

        loadQrs();

        return () => {
            cancelled = true;
            for (const url of createdUrls) {
                URL.revokeObjectURL(url);
            }
        };
    }, [order?.status, orderId, tickets]);

    async function handleCopy(fieldKey, value) {
        const ok = await copyToClipboard(value);
        if (ok) {
            setCopiedField(fieldKey);
            window.setTimeout(() => {
                setCopiedField((current) => (current === fieldKey ? null : current));
            }, 2000);
        }
    }

    function handleSelectFile(file) {
        if (!file) {
            return;
        }
        const check = validateReceiptFile(file);
        if (!check.valid) {
            setUploadError(
                check.reason === "size"
                    ? t("eventDetail.receiptTooLarge")
                    : t("eventDetail.receiptInvalidType")
            );
            return;
        }
        setUploadError("");
        setReceipt(file);
    }

    async function handleReceiptUpload() {
        if (!receipt) {
            setUploadError(t("eventDetail.selectReceiptFirst"));
            return;
        }

        const check = validateReceiptFile(receipt);
        if (!check.valid) {
            setUploadError(
                check.reason === "size"
                    ? t("eventDetail.receiptTooLarge")
                    : t("eventDetail.receiptInvalidType")
            );
            return;
        }

        setIsUploading(true);
        setUploadError("");

        try {
            await uploadReceipt(orderId, receipt, initialTokenRef.current);
            setReceipt(null);
            setReceiptUploaded(true);
            await loadOrderData();
        } catch (err) {
            console.error(err);
            setUploadError(err?.detail || err?.message || t("eventDetail.receiptUploadFailed"));
        } finally {
            setIsUploading(false);
        }
    }

    async function handleDownloadPdf(ticket) {
        setDownloadingPdfId(ticket.id);
        try {
            const blob = await getTicketPdfBlob(orderId, ticket.id, initialTokenRef.current);
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = `ticket-${ticket.ticket_code || ticket.id}.pdf`;
            document.body.appendChild(anchor);
            anchor.click();
            document.body.removeChild(anchor);
            URL.revokeObjectURL(url);
        } catch (err) {
            console.error("Failed to download ticket PDF:", err);
        } finally {
            setDownloadingPdfId(null);
        }
    }

    // 401 Access Link Required State (§7.1 #2)
    if (accessDenied) {
        return (
            <section className="max-w-5xl mx-auto px-3 sm:px-6 pt-32 sm:pt-40 pb-20 text-white">
                <div className="border border-white/15 bg-white/[0.02] p-6 sm:p-8 max-w-xl">
                    <div className="flex items-center gap-2.5 text-white mb-3">
                        <Lock size={18} />
                        <h1 className="text-xl font-bold">
                            {t("eventDetail.accessLinkRequired")}
                        </h1>
                    </div>
                    <p className="mb-6 text-sm sm:text-base text-white/70 leading-relaxed">
                        {t("eventDetail.accessLinkDesc")}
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

    if (!order) {
        return (
            <section className="max-w-5xl mx-auto px-3 sm:px-6 pt-32 sm:pt-40 pb-20 text-white">
                <div className="border border-white/15 bg-white/[0.02] p-6 sm:p-8">
                    <p className="mb-6 text-base text-white/80">
                        {loadError || t("eventDetail.loading")}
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

    // 4-Level Bank Details Fallback Chain (§4.5)
    const selectedBankKey = String(order.selected_bank || "lafise").toLowerCase();
    const bankDetails =
        normalizeBankAccount(order.bank_details, selectedBankKey)
        ?? eventBankFallback
        ?? BANKS[selectedBankKey]
        ?? BANKS.lafise;

    const orderCurrency = order.currency === "USD" ? "USD" : "NIO";
    const exchangeRate =
        orderCurrency === "USD" && Number(order.exchange_rate) > 0
            ? Number(order.exchange_rate)
            : null;
    const bankCurrency = formatBankCurrency(bankDetails.currency);

    const totalAmount = Number(order.total_amount ?? order.total ?? 0);
    const nioEquivalent = exchangeRate ? formatNioEquivalent(totalAmount, exchangeRate) : null;
    const isNioToUsd = orderCurrency === "NIO" && bankCurrency === "USD";
    const isUsdToNio = orderCurrency === "USD" && bankCurrency === "NIO";

    const referenceCode = order.order_number || order.reference_code || order.id;
    const reservationTime = formatCountdown(reservationSeconds);
    const isUrgent = reservationSeconds !== null && reservationSeconds <= 300;
    const canUploadReceipt = ["pending", "review", "needs_correction"].includes(order.status);

    const correctionReasonKey = order.correction_reason_code || "other";
    const correctionReasonText =
        t(`eventDetail.correctionReasons.${correctionReasonKey}`)
        || t("eventDetail.correctionReasons.other");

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

    return (
        <section className="max-w-5xl mx-auto px-3 sm:px-6 pt-24 sm:pt-32 lg:pt-36 pb-16 sm:pb-24 text-white">
            <div className="mb-5 sm:mb-6 flex items-center justify-between gap-3">
                <Link
                    to="/events"
                    className="inline-flex items-center gap-2 min-h-[40px] text-sm uppercase tracking-[0.16em] text-white/60 transition hover:text-white"
                >
                    <ArrowLeft size={16} className="shrink-0" />
                    <span>{t("eventDetail.backToEvents")}</span>
                </Link>
                <span className="text-xs uppercase tracking-[0.22em] text-white/45 shrink-0">
                    {t("eventDetail.orderReservation")}
                </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-start">
                {/* Left Column: Summary, Total, Reference, Timer */}
                <aside className="lg:col-span-5 lg:sticky lg:top-28 space-y-5 min-w-0">
                    <div className="border border-white/15 bg-white/[0.02] overflow-hidden">
                        <div className="p-4 sm:p-6 border-b border-white/10">
                            <p className="text-xs uppercase tracking-[0.25em] text-white/50 mb-3">
                                {t("eventDetail.orderSummary")}
                            </p>
                            {order.event_name && (
                                <h2 className="text-lg sm:text-xl font-bold leading-tight text-white break-words">
                                    {order.event_name}
                                </h2>
                            )}
                            <div className="mt-2.5 space-y-1.5 text-sm text-white/65">
                                {order.event_date && (
                                    <p className="flex items-start gap-2 font-mono text-xs">
                                        <Calendar size={14} className="shrink-0 mt-0.5 text-white/45" />
                                        <span className="break-words">{formatDate(order.event_date, language)}</span>
                                    </p>
                                )}
                                {order.event_location && (
                                    <p className="flex items-start gap-2">
                                        <MapPin size={14} className="shrink-0 mt-0.5 text-white/45" />
                                        <span className="break-words">{order.event_location}</span>
                                    </p>
                                )}
                            </div>

                            {Array.isArray(order.items) && order.items.length > 0 && (
                                <div className="mt-4 pt-4 border-t border-white/10 space-y-2 text-sm">
                                    {order.items.map((item, idx) => (
                                        <div
                                            key={`${item.ticket_type_id}-${idx}`}
                                            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"
                                        >
                                            <span className="flex items-center gap-2 text-white/80 min-w-0">
                                                <Ticket size={14} className="shrink-0 text-white/45" />
                                                <span className="break-words">
                                                    {item.ticket_type_name || item.name} × {item.quantity}
                                                </span>
                                            </span>
                                            <span className="font-mono tabular-nums text-white/80 shrink-0">
                                                {formatMoney(
                                                    Number(item.unit_price ?? item.price ?? 0) * Number(item.quantity || 1),
                                                    orderCurrency
                                                )}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Prominent Total */}
                        <div className="p-4 sm:p-6 border-b border-white/10 bg-white/[0.04]">
                            <p className="text-xs uppercase tracking-[0.25em] text-white/55 mb-2">
                                {t("eventDetail.totalToPay")}
                            </p>
                            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
                                <p className="font-mono text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight text-white tabular-nums">
                                    {formatMoney(totalAmount, orderCurrency)}
                                </p>
                                {nioEquivalent && (
                                    <p className="font-mono text-base sm:text-lg font-bold text-white/85 tabular-nums">
                                        {nioEquivalent}
                                    </p>
                                )}
                            </div>
                            {nioEquivalent && (
                                <p className="mt-2 text-sm text-white/60 leading-snug">
                                    {t("eventDetail.referenceTransferAmount")}:{" "}
                                    <span className="font-mono font-semibold text-white/90">
                                        {nioEquivalent} ({t("eventDetail.rateLabel")} {exchangeRate})
                                    </span>
                                </p>
                            )}
                        </div>

                        {/* Copyable Reference Code */}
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

                    {/* Reservation Countdown Timer (ONLY when status === "pending") */}
                    {order.status === "pending" && reservationTime !== null && (
                        <div
                            className={`border px-4 py-4 sm:px-6 sm:py-5 ${
                                isUrgent
                                    ? "border-red-500/50 bg-red-950/35 text-red-200"
                                    : "border-white/15 bg-white/[0.02] text-white"
                            }`}
                            role="timer"
                            aria-live="off"
                        >
                            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] opacity-80">
                                <Clock size={15} className="shrink-0" />
                                <span>
                                    {reservationSeconds === 0
                                        ? t("eventDetail.reservationExpired")
                                        : t("eventDetail.reservationTimeRemaining")}
                                </span>
                            </p>
                            <p className="mt-2 font-mono text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight tabular-nums">
                                {reservationTime}
                            </p>
                        </div>
                    )}
                </aside>

                {/* Right Column: Status Notices, Approved Tickets/Location, Payment Guide, Bank Details, Receipt Upload */}
                <div className="lg:col-span-7 min-w-0 space-y-5">
                    {/* Status Banners */}
                    {order.status === "needs_correction" && (
                        <div className="border border-orange-400/50 bg-orange-950/25 p-4 sm:p-5 space-y-3">
                            <div className="flex items-center gap-2 text-orange-300">
                                <AlertTriangle size={18} className="shrink-0" />
                                <h2 className="text-base font-bold uppercase tracking-[0.12em]">
                                    {t("eventDetail.correctionTitle")}
                                </h2>
                            </div>
                            <p className="text-sm text-white/90 leading-relaxed">
                                {correctionReasonText}
                            </p>
                            {Number(order.balance_due) > 0 && (
                                <p className="text-sm font-mono font-bold text-orange-200">
                                    {t("eventDetail.correctionBalanceDue")}:{" "}
                                    {formatMoney(order.balance_due, orderCurrency)}
                                </p>
                            )}
                            {order.correction_note && (
                                <p className="border-l-2 border-orange-400/60 pl-3 text-sm text-white/80 break-words">
                                    {order.correction_note}
                                </p>
                            )}
                            <p className="text-sm text-white/65">
                                {t("eventDetail.correctionTicketsReserved")}
                            </p>
                        </div>
                    )}

                    {order.status === "review" && (
                        <div className="border border-yellow-500/40 bg-yellow-950/20 px-4 sm:px-5 py-4 text-sm text-yellow-200 leading-relaxed">
                            <p className="font-bold uppercase tracking-[0.12em] mb-1">
                                {t("eventDetail.paymentReview")}
                            </p>
                            <p className="text-yellow-100/80">{t("eventDetail.waitingApproval")}</p>
                        </div>
                    )}

                    {order.status === "rejected" && (
                        <div className="border border-red-500/40 bg-red-950/30 px-4 sm:px-5 py-4 text-sm text-red-200 space-y-1 break-words">
                            <p className="font-bold uppercase tracking-[0.12em]">
                                {t("eventDetail.paymentRejected")}
                            </p>
                            <p>{order.rejection_reason || t("eventDetail.rejectedMsg")}</p>
                        </div>
                    )}

                    {order.status === "expired" && (
                        <div className="border border-white/25 bg-white/[0.03] px-4 sm:px-5 py-4 text-sm text-white/80">
                            <p className="font-bold uppercase tracking-[0.12em] mb-1">
                                {t("eventDetail.reservationExpired")}
                            </p>
                            <p className="text-white/65">{t("eventDetail.expiredNotice")}</p>
                        </div>
                    )}

                    {/* Approved State: Protected / Revealed Venue + QR & PDF Tickets (§4.5) */}
                    {order.status === "approved" && (
                        <>
                            <div className="border border-green-500/40 bg-green-950/20 px-4 sm:px-5 py-4 text-sm font-bold uppercase tracking-[0.14em] text-green-300">
                                {t("eventDetail.paymentApproved")}
                            </div>

                            {order.location_mode === "secret_day_of" && !order.location_revealed && (
                                <div className="border border-white/20 bg-white/[0.03] p-4 sm:p-5 space-y-2">
                                    <div className="flex items-center gap-2 text-white">
                                        <Lock size={16} className="shrink-0" />
                                        <h2 className="text-base font-bold uppercase tracking-[0.14em]">
                                            {t("eventDetail.protectedLocationTitle")}
                                        </h2>
                                    </div>
                                    <p className="text-sm text-white/70 leading-relaxed">
                                        {t("eventDetail.protectedLocationDesc")}
                                    </p>
                                </div>
                            )}

                            {order.revealed_location && (
                                <div className="border border-white/25 bg-white/[0.04] p-4 sm:p-5 space-y-3">
                                    <div className="flex items-center gap-2 text-white">
                                        <MapPin size={16} className="shrink-0" />
                                        <h2 className="text-base font-bold uppercase tracking-[0.14em]">
                                            {t("eventDetail.confirmedLocationTitle")}
                                        </h2>
                                    </div>
                                    <p className="text-base font-semibold text-white break-words">
                                        {order.revealed_location}
                                    </p>
                                    {order.revealed_map_url && (
                                        <a
                                            href={order.revealed_map_url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex w-full sm:w-auto items-center justify-center gap-2 min-h-[44px] bg-white px-4 py-2.5 text-xs font-extrabold uppercase tracking-[0.15em] text-black transition hover:bg-white/90"
                                        >
                                            <span>{t("eventDetail.openGoogleMaps")}</span>
                                            <ExternalLink size={14} className="shrink-0" />
                                        </a>
                                    )}
                                </div>
                            )}

                            {tickets.length > 0 && (
                                <div className="border border-white/15 bg-white/[0.02] p-4 sm:p-7 space-y-5">
                                    <h2 className="text-base font-bold uppercase tracking-[0.18em] text-white">
                                        {t("eventDetail.yourTickets")} ({tickets.length})
                                    </h2>

                                    <div className="space-y-4">
                                        {tickets.map((ticket) => (
                                            <div
                                                key={ticket.id}
                                                className="border border-white/15 bg-black/75 p-4 sm:p-5 flex flex-col sm:flex-row items-center gap-5"
                                            >
                                                <div className="h-36 w-36 shrink-0 border border-white/20 bg-white p-2 flex items-center justify-center">
                                                    {ticketMedia[ticket.id] ? (
                                                        <img
                                                            src={ticketMedia[ticket.id]}
                                                            alt={ticket.ticket_code}
                                                            className="h-full w-full object-contain"
                                                        />
                                                    ) : (
                                                        <span className="text-xs font-mono text-black/50">QR</span>
                                                    )}
                                                </div>

                                                <div className="min-w-0 w-full flex-1 text-center sm:text-left space-y-2">
                                                    <p className="text-lg font-bold text-white break-words">
                                                        {ticket.ticket_type_name}
                                                    </p>
                                                    <p className="text-sm text-white/70 break-words">
                                                        {ticket.customer_name}
                                                    </p>
                                                    <p className="font-mono text-xs uppercase tracking-[0.14em] text-white/55 break-all">
                                                        {t("eventDetail.ticketCode")}:{" "}
                                                        <span className="text-white font-bold">
                                                            {ticket.ticket_code}
                                                        </span>
                                                    </p>
                                                    <div className="pt-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDownloadPdf(ticket)}
                                                            disabled={downloadingPdfId === ticket.id}
                                                            className="inline-flex w-full sm:w-auto items-center justify-center gap-2 min-h-[44px] bg-white px-4 py-2.5 text-xs font-extrabold uppercase tracking-[0.15em] text-black transition hover:bg-white/90 disabled:opacity-50 cursor-pointer"
                                                        >
                                                            <Download size={14} className="shrink-0" />
                                                            <span>
                                                                {downloadingPdfId === ticket.id
                                                                    ? t("eventDetail.downloadingPdf")
                                                                    : t("eventDetail.downloadPdf")}
                                                            </span>
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </>
                    )}

                    {/* Payment Instructions & Bank Details (shown while payment is pending/review/needs_correction) */}
                    {canUploadReceipt && (
                        <>
                            <div className="border border-white/15 bg-white/[0.02] p-4 sm:p-7">
                                <p className="text-xs uppercase tracking-[0.25em] text-white/50 mb-1.5">
                                    {t("eventDetail.paymentInstructions")}
                                </p>
                                <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-white mb-4 sm:mb-6">
                                    {t("eventDetail.paymentGuideTitle")}
                                </h1>

                                <ol className="space-y-2.5 sm:space-y-3.5">
                                    {guideSteps.map((step) => (
                                        <li
                                            key={step.num}
                                            className="flex items-start gap-3 border border-white/10 bg-black/60 p-3 sm:p-4"
                                        >
                                            <span className="mt-0.5 flex h-6 w-6 sm:h-7 sm:w-7 shrink-0 items-center justify-center border border-white/30 bg-black font-mono text-xs font-bold text-white">
                                                {step.num}
                                            </span>
                                            <div className="min-w-0">
                                                <p className="text-sm sm:text-base font-bold text-white leading-snug">
                                                    {step.title}
                                                </p>
                                                <p className="mt-0.5 sm:mt-1 text-sm text-white/70 leading-snug sm:leading-relaxed">
                                                    {step.desc}
                                                </p>
                                            </div>
                                        </li>
                                    ))}
                                </ol>

                                {Array.isArray(paymentInfo?.instructions) && paymentInfo.instructions.length > 0 && (
                                    <ul className="mt-5 pt-4 border-t border-white/10 space-y-2 text-sm text-white/60 list-disc pl-5 break-words leading-relaxed">
                                        {paymentInfo.instructions.map((line, idx) => (
                                            <li key={idx}>{line}</li>
                                        ))}
                                    </ul>
                                )}
                            </div>

                            {/* High-Contrast Bank Details */}
                            <div className="border border-white/15 bg-white/[0.02] p-4 sm:p-7">
                                <div className="flex items-center gap-2 mb-4">
                                    <Landmark size={18} className="shrink-0 text-white/70" />
                                    <h2 className="text-base font-bold uppercase tracking-[0.15em] text-white">
                                        {t("eventDetail.bankDetailsTitle")}
                                    </h2>
                                </div>

                                {(isNioToUsd || isUsdToNio) && (
                                    <div className="mb-4 border border-white/25 bg-white/[0.04] px-4 py-3 text-sm text-white/85 leading-relaxed">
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

                                <div className="border border-white/15 divide-y divide-white/15">
                                    <CopyDetailRow
                                        label={t("eventDetail.bank")}
                                        value={bankDetails.name}
                                        copyValue={bankDetails.name}
                                        fieldKey="bank"
                                        copiedField={copiedField}
                                        onCopy={handleCopy}
                                        t={t}
                                    />
                                    <CopyDetailRow
                                        label={t("eventDetail.accountHolder")}
                                        value={bankDetails.account_holder}
                                        copyValue={bankDetails.account_holder}
                                        fieldKey="holder"
                                        copiedField={copiedField}
                                        onCopy={handleCopy}
                                        t={t}
                                    />
                                    <CopyDetailRow
                                        label={`${t("eventDetail.account")} (${bankCurrency})`}
                                        value={bankDetails.account_number}
                                        copyValue={bankDetails.account_number}
                                        fieldKey="account"
                                        copiedField={copiedField}
                                        onCopy={handleCopy}
                                        t={t}
                                        mono
                                    />
                                    {bankDetails.account_type && (
                                        <CopyDetailRow
                                            label={t("eventDetail.accountType")}
                                            value={`${bankDetails.account_type} · ${bankCurrency}`}
                                            copyValue={null}
                                            fieldKey="type"
                                            copiedField={copiedField}
                                            onCopy={handleCopy}
                                            t={t}
                                        />
                                    )}
                                    <CopyDetailRow
                                        label={
                                            orderCurrency === "USD"
                                                ? t("eventDetail.amountUsd")
                                                : t("eventDetail.amountNio")
                                        }
                                        value={formatMoney(totalAmount, orderCurrency)}
                                        copyValue={totalAmount.toFixed(2)}
                                        fieldKey="amount-primary"
                                        copiedField={copiedField}
                                        onCopy={handleCopy}
                                        t={t}
                                        mono
                                    />
                                    {nioEquivalent && (
                                        <CopyDetailRow
                                            label={t("eventDetail.amountNio")}
                                            value={nioEquivalent}
                                            copyValue={(totalAmount * exchangeRate).toFixed(2)}
                                            fieldKey="amount-nio-equiv"
                                            copiedField={copiedField}
                                            onCopy={handleCopy}
                                            t={t}
                                            mono
                                        />
                                    )}
                                </div>
                            </div>

                            {/* Receipt Upload Card (drag & drop + click; always visible in pending, review, needs_correction) */}
                            <div className="border border-white/15 bg-white/[0.02] p-4 sm:p-7">
                                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 mb-4">
                                    <h2 className="text-base font-bold uppercase tracking-[0.15em] text-white">
                                        {order.status === "needs_correction"
                                            ? t("eventDetail.uploadCorrectedReceipt")
                                            : t("eventDetail.selectReceipt")}
                                    </h2>
                                    {Number(order.receipts_count) > 0 && (
                                        <span className="font-mono text-xs text-white/55">
                                            {t("eventDetail.receiptsCount")}: {order.receipts_count}
                                        </span>
                                    )}
                                </div>

                                <label
                                    htmlFor="receipt"
                                    onDragOver={(e) => {
                                        e.preventDefault();
                                        setIsDragging(true);
                                    }}
                                    onDragLeave={() => setIsDragging(false)}
                                    onDrop={(e) => {
                                        e.preventDefault();
                                        setIsDragging(false);
                                        handleSelectFile(e.dataTransfer?.files?.[0] ?? null);
                                    }}
                                    className={`flex flex-col items-center justify-center gap-2.5 min-h-[140px] border border-dashed px-4 py-8 text-center transition cursor-pointer ${
                                        isDragging
                                            ? "border-white bg-white/[0.08]"
                                            : "border-white/30 bg-black/60 hover:border-white hover:bg-white/[0.04]"
                                    }`}
                                >
                                    {receipt ? (
                                        <>
                                            <FileCheck2 size={28} className="text-white shrink-0" />
                                            <span className="text-base font-semibold text-white break-all">
                                                {receipt.name}
                                            </span>
                                            <span className="text-sm text-white/55 underline underline-offset-4">
                                                {t("eventDetail.changeReceipt")}
                                            </span>
                                        </>
                                    ) : (
                                        <>
                                            <Upload size={26} className="text-white/65 shrink-0" />
                                            <span className="text-base font-semibold text-white">
                                                {t("eventDetail.selectReceipt")}
                                            </span>
                                            <span className="text-sm text-white/55 leading-relaxed">
                                                {t("eventDetail.receiptDropzoneHint")}
                                            </span>
                                        </>
                                    )}
                                </label>
                                <input
                                    id="receipt"
                                    type="file"
                                    accept="image/jpeg,image/png,image/jpg,application/pdf"
                                    onChange={(e) => handleSelectFile(e.target.files?.[0] ?? null)}
                                    className="sr-only"
                                />

                                <button
                                    type="button"
                                    onClick={handleReceiptUpload}
                                    disabled={isUploading}
                                    className="mt-5 w-full min-h-[48px] bg-white px-6 py-4 text-sm sm:text-base font-extrabold uppercase tracking-[0.18em] text-black transition hover:bg-white/90 disabled:opacity-50 cursor-pointer"
                                >
                                    {isUploading ? t("eventDetail.processing") : t("eventDetail.sendReceipt")}
                                </button>

                                {uploadError && (
                                    <div
                                        role="alert"
                                        className="mt-4 border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm font-medium text-red-300 break-words"
                                    >
                                        {uploadError}
                                    </div>
                                )}

                                {receiptUploaded && (
                                    <div className="mt-4 border border-white/25 bg-white/[0.04] px-4 py-3 text-sm font-medium text-white">
                                        {t("eventDetail.receiptSent")}
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </div>
            </div>
        </section>
    );
}
