import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
    ArrowLeft,
    Calendar,
    ExternalLink,
    Lock,
    MapPin,
    Minus,
    Plus,
} from "lucide-react";
import { getEvent, ORGANIZER_SLUG } from "../lib/api";
import {
    formatDate,
    formatMoney,
    formatNioEquivalent,
    getInitials,
    resolveEventOrganizers,
    saveCart,
} from "../lib/checkoutUtils";
import { useTranslation } from "../lib/useTranslation";
import PreRegistrationForm from "./PreRegistrationForm";

const SOCIAL_LABELS = {
    instagram: "Instagram",
    tiktok: "TikTok",
    facebook: "Facebook",
    website: "Web",
    soundcloud: "SoundCloud",
    spotify: "Spotify",
};

export default function EventDetail() {
    const { id } = useParams();
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const { language, t } = useTranslation();

    const organizerFilter = (
        searchParams.get("organizer_slug")
        || searchParams.get("organizer")
        || ORGANIZER_SLUG
    ).trim();

    const requestKey = `${id}:${organizerFilter}`;
    const [eventState, setEventState] = useState({
        key: null,
        data: null,
        error: false,
    });
    const [qtyState, setQtyState] = useState({ key: null, values: {} });

    const event = eventState.key === requestKey ? eventState.data : null;
    const loadError = eventState.key === requestKey ? eventState.error : false;
    const qty = qtyState.key === requestKey ? qtyState.values : {};

    useEffect(() => {
        let cancelled = false;

        async function loadEvent() {
            try {
                const data = await getEvent(id, organizerFilter);
                if (!cancelled) {
                    setEventState({ key: requestKey, data, error: false });
                }
            } catch (error) {
                console.error(error);
                if (!cancelled) {
                    setEventState({ key: requestKey, data: null, error: true });
                }
            }
        }

        loadEvent();

        return () => {
            cancelled = true;
        };
    }, [id, organizerFilter, requestKey]);

    if (loadError) {
        return (
            <section className="max-w-5xl mx-auto px-3 sm:px-6 pt-32 sm:pt-40 pb-20 text-white">
                <div className="border border-white/15 bg-white/[0.02] p-6 sm:p-8">
                    <p className="mb-6 text-base text-white/80">
                        {t("eventDetail.eventNotFound")}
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

    if (!event) {
        return (
            <section className="max-w-5xl mx-auto px-3 sm:px-6 pt-32 sm:pt-40 pb-20 text-white">
                <div className="border border-white/15 bg-white/[0.02] p-6 text-base text-white/70">
                    {t("eventDetail.loading")}
                </div>
            </section>
        );
    }

    const isTeaser = event.is_teaser === true;
    const activeTicketTypes = (event.ticket_types || []).filter(
        (tt) => tt.is_active !== false
    );
    const showCapacityMetrics =
        !isTeaser
        && event.is_published === true
        && activeTicketTypes.length > 0
        && event.available > 0
        && event.capacity != null;

    const eventCurrency = event.currency === "USD" ? "USD" : "NIO";
    const exchangeRate =
        eventCurrency === "USD" && Number(event.exchange_rate) > 0
            ? Number(event.exchange_rate)
            : null;

    const isEnded = event.is_ended === true;
    const isInProgress = event.is_in_progress === true;
    const isSalesClosed = !isTeaser && (isEnded || event.sales_open === false);
    const showInlinePrereg =
        !isTeaser
        && !isSalesClosed
        && !event.gated_early_bird
        && activeTicketTypes.some((tt) => tt.requires_preregistration);

    const eventOrganizers = resolveEventOrganizers(event);
    const eventImage = event.image_url || event.flyer_url || event.flyer;
    const eventName = event.name || event.title;
    const capacityPct = showCapacityMetrics && event.capacity
        ? Math.min(100, Math.round(((event.sold || 0) / event.capacity) * 100))
        : 0;

    const selectedItems = activeTicketTypes
        .map((tt) => ({
            ticket_type_id: tt.id,
            quantity: Math.max(0, Number(qty[tt.id] || 0)),
            name: tt.name,
            price: tt.price,
            requires_preregistration: Boolean(tt.requires_preregistration),
        }))
        .filter((item) => item.quantity > 0);

    const totalQty = selectedItems.reduce((sum, item) => sum + item.quantity, 0);
    const totalAmount = selectedItems.reduce(
        (sum, item) => sum + Number(item.price || 0) * item.quantity,
        0
    );
    const totalNioEquiv = exchangeRate
        ? formatNioEquivalent(totalAmount, exchangeRate)
        : null;

    const salesClosedReason = isEnded
        ? t("eventDetail.salesClosedEnded")
        : event.sales_closed_manual
            ? t("eventDetail.salesClosedManual")
            : t("eventDetail.salesClosedCutoff");

    function updateQty(ticketTypeId, delta) {
        if (isSalesClosed) {
            return;
        }
        setQtyState((prev) => {
            const currentValues = prev.key === requestKey ? prev.values : {};
            return {
                key: requestKey,
                values: {
                    ...currentValues,
                    [ticketTypeId]: Math.max(0, (Number(currentValues[ticketTypeId]) || 0) + delta),
                },
            };
        });
    }

    function proceedCheckout() {
        if (isSalesClosed || totalQty <= 0) {
            return;
        }

        const cartPayload = {
            event_id: event.id || id,
            event_name: eventName,
            organizer_slug: event.organizer_slug || organizerFilter || "mzm-records",
            currency: eventCurrency,
            exchange_rate: exchangeRate,
            gated_early_bird: Boolean(event.gated_early_bird),
            items: selectedItems,
        };

        saveCart(cartPayload);
        navigate("/checkout", { state: { cart: cartPayload, event } });
    }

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
                <span className="text-xs uppercase tracking-[0.22em] text-white/40 shrink-0">
                    MZM RECORDS
                </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
                {/* Left Column: Flyer + Organizers Card */}
                <aside className="lg:col-span-5 lg:sticky lg:top-28 space-y-5 min-w-0">
                    <div
                        className="relative w-full overflow-hidden border border-white/15 bg-black"
                        style={{ aspectRatio: "1/1" }}
                    >
                        {eventImage && (
                            <img
                                src={eventImage}
                                alt={eventName}
                                className="w-full h-full object-cover"
                            />
                        )}
                        <div className="absolute top-3 left-3 right-3 flex flex-wrap gap-1.5 sm:gap-2">
                            {isInProgress && (
                                <span className="inline-flex items-center gap-1.5 border border-white/40 bg-black/85 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-white backdrop-blur leading-tight">
                                    <span className="h-2 w-2 rounded-full bg-white animate-pulse shrink-0" />
                                    {t("events.liveNow")}
                                </span>
                            )}
                            {isEnded && (
                                <span className="border border-white/25 bg-black/85 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-white/65 backdrop-blur leading-tight">
                                    {t("events.ended")}
                                </span>
                            )}
                        </div>
                    </div>

                    {showCapacityMetrics && (
                        <div className="border border-white/15 bg-white/[0.02] p-4 sm:p-5 space-y-2.5">
                            <div className="flex items-center justify-between gap-2 text-xs font-mono uppercase tracking-[0.14em] text-white/65 tabular-nums">
                                <span>
                                    {event.available}/{event.capacity} {t("events.availableLabel")}
                                </span>
                                <span>{capacityPct}%</span>
                            </div>
                            <div className="h-1.5 w-full bg-white/10 overflow-hidden">
                                <div
                                    className="h-full bg-white transition-all duration-500"
                                    style={{ width: `${capacityPct}%` }}
                                />
                            </div>
                        </div>
                    )}

                    {eventOrganizers.length > 0 && (
                        <div className="border border-white/15 bg-white/[0.02] p-4 sm:p-5 space-y-4">
                            <p className="text-xs uppercase tracking-[0.22em] text-white/45">
                                {eventOrganizers.length > 1
                                    ? t("eventDetail.coHostedBy")
                                    : t("eventDetail.organizedBy")}
                            </p>
                            <div className="space-y-4 divide-y divide-white/10">
                                {eventOrganizers.map((org, idx) => {
                                    const socialEntries = Object.entries(org.social_links || {}).filter(
                                        ([key, url]) => SOCIAL_LABELS[key] && typeof url === "string" && url.trim()
                                    );

                                    return (
                                        <div
                                            key={`${org.name}-${idx}`}
                                            className={idx > 0 ? "pt-4" : ""}
                                        >
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div className="h-10 w-10 shrink-0 rounded-full border border-white/20 bg-black overflow-hidden flex items-center justify-center text-xs font-bold text-white/80">
                                                    {org.logo_url ? (
                                                        <img
                                                            src={org.logo_url}
                                                            alt={org.name}
                                                            className="h-full w-full object-cover"
                                                        />
                                                    ) : (
                                                        <span>{getInitials(org.name)}</span>
                                                    )}
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-sm font-bold text-white break-words">
                                                        {org.name}
                                                    </p>
                                                    {org.bio && (
                                                        <p className="text-xs text-white/55 line-clamp-2 mt-0.5">
                                                            {org.bio}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>

                                            {socialEntries.length > 0 && (
                                                <div className="mt-3 flex flex-wrap gap-2">
                                                    {socialEntries.map(([key, url]) => (
                                                        <a
                                                            key={key}
                                                            href={url}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-1.5 min-h-[36px] border border-white/20 px-3 py-1.5 text-xs font-medium text-white/75 transition hover:border-white hover:text-white"
                                                        >
                                                            <span>{SOCIAL_LABELS[key]}</span>
                                                            <ExternalLink size={11} className="shrink-0" />
                                                        </a>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </aside>

                {/* Right Column: Event Info, Teaser/Inline Pre-Reg, Ticket Selector */}
                <div className="lg:col-span-7 min-w-0 space-y-6">
                    <div>
                        <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white leading-tight break-words">
                            {eventName}
                        </h1>

                        {!isTeaser && (
                            <div className="mt-4 space-y-2.5 text-sm text-white/70">
                                {event.show_date !== false && event.date && (
                                    <p className="flex items-start gap-2 font-mono text-xs sm:text-sm">
                                        <Calendar size={15} className="shrink-0 mt-0.5 text-white/45" />
                                        <span className="break-words">
                                            {formatDate(event.date, language)}
                                            {event.end_date
                                                ? ` — ${formatDate(event.end_date, language)}`
                                                : ""}
                                        </span>
                                    </p>
                                )}

                                {event.location && (
                                    <p className="flex items-start gap-2">
                                        <MapPin size={15} className="shrink-0 mt-0.5 text-white/45" />
                                        <span className="break-words">{event.location}</span>
                                    </p>
                                )}

                                {event.location_mode === "secret_day_of" && (
                                    <p className="inline-flex items-center gap-2 border border-white/20 bg-white/[0.04] px-3 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-white/85 leading-snug">
                                        <Lock size={13} className="shrink-0" />
                                        <span>{t("eventDetail.secretLocationDayOf")}</span>
                                    </p>
                                )}
                            </div>
                        )}

                        {event.description && (
                            <p className="text-white/75 mt-5 sm:mt-6 text-sm sm:text-base leading-relaxed whitespace-pre-line break-words">
                                {event.description}
                            </p>
                        )}
                    </div>

                    {isTeaser ? (
                        <PreRegistrationForm
                            eventId={event.id || id}
                            organizerSlug={organizerFilter}
                        />
                    ) : (
                        <div className="space-y-6">
                            {showInlinePrereg && (
                                <PreRegistrationForm
                                    eventId={event.id || id}
                                    organizerSlug={organizerFilter}
                                />
                            )}

                            {isSalesClosed && (
                                <div
                                    role="status"
                                    className="border border-white/30 bg-white/[0.05] px-4 py-3.5 text-sm font-semibold text-white leading-relaxed"
                                >
                                    {salesClosedReason}
                                </div>
                            )}

                            {event.sold_out && !isSalesClosed ? (
                                <div className="border border-white/15 bg-white/[0.02] p-6 text-center">
                                    <p className="text-base font-bold uppercase tracking-[0.2em] text-white/75">
                                        {t("events.soldOut")}
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                                        <h2 className="text-xs uppercase tracking-[0.25em] text-white/50">
                                            {t("eventDetail.ticketsAvailable")}
                                        </h2>
                                        {event.gated_early_bird && (
                                            <span className="text-xs text-white/55 leading-snug">
                                                {t("eventDetail.earlyBirdLimit")}
                                            </span>
                                        )}
                                    </div>

                                    <div className="space-y-3">
                                        {activeTicketTypes.map((ticket) => {
                                            const count = Math.max(0, Number(qty[ticket.id]) || 0);
                                            const nioEquiv = exchangeRate
                                                ? formatNioEquivalent(ticket.price, exchangeRate)
                                                : null;

                                            return (
                                                <div
                                                    key={ticket.id}
                                                    className={`border p-4 sm:p-5 flex flex-col gap-3 transition ${
                                                        isSalesClosed
                                                            ? "border-white/10 bg-white/[0.01] opacity-60"
                                                            : count > 0
                                                                ? "border-white bg-white/[0.05]"
                                                                : "border-white/15 bg-white/[0.02]"
                                                    }`}
                                                >
                                                    {/* Header + Badge (full width, never touches price) */}
                                                    <div className="w-full min-w-0 flex flex-col items-start gap-1.5">
                                                        <h3 className="text-lg font-bold text-white leading-snug break-words">
                                                            {ticket.name}
                                                        </h3>
                                                        {ticket.requires_preregistration && (
                                                            <span className="inline-block border border-white/25 bg-white/[0.04] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/80 leading-tight">
                                                                {t("eventDetail.requiresPreregistration")}
                                                            </span>
                                                        )}
                                                    </div>

                                                    {/* Full-width Description */}
                                                    {ticket.description && (
                                                        <p className="w-full text-white/60 text-sm leading-relaxed break-words">
                                                            {ticket.description}
                                                        </p>
                                                    )}

                                                    {/* Price + Stepper Footer Row */}
                                                    <div className="w-full flex items-center justify-between gap-4 pt-3 border-t border-white/10">
                                                        <div className="min-w-0 text-left">
                                                            <p className="font-mono text-lg sm:text-xl font-extrabold text-white tabular-nums leading-tight">
                                                                {formatMoney(ticket.price, eventCurrency)}
                                                            </p>
                                                            {nioEquiv && (
                                                                <p className="mt-0.5 font-mono text-xs text-white/55 tabular-nums">
                                                                    {nioEquiv}
                                                                </p>
                                                            )}
                                                        </div>

                                                        <div className="flex items-center border border-white/25 bg-black shrink-0">
                                                            <button
                                                                type="button"
                                                                aria-label={`Decrease ${ticket.name}`}
                                                                onClick={() => updateQty(ticket.id, -1)}
                                                                disabled={isSalesClosed || count <= 0}
                                                                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] text-white transition hover:bg-white hover:text-black disabled:opacity-30 cursor-pointer"
                                                            >
                                                                <Minus size={16} />
                                                            </button>
                                                            <span className="min-w-[2.5rem] text-center font-mono text-sm font-bold tabular-nums text-white">
                                                                {count}
                                                            </span>
                                                            <button
                                                                type="button"
                                                                aria-label={`Increase ${ticket.name}`}
                                                                onClick={() => updateQty(ticket.id, 1)}
                                                                disabled={isSalesClosed}
                                                                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] text-white transition hover:bg-white hover:text-black disabled:opacity-30 cursor-pointer"
                                                            >
                                                                <Plus size={16} />
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {/* Summary & Checkout CTA */}
                                    <div className="border border-white/20 bg-white/[0.03] p-4 sm:p-6">
                                        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
                                            <div>
                                                <p className="text-xs uppercase tracking-[0.25em] text-white/50">
                                                    {t("eventDetail.totalToPay")}
                                                </p>
                                                <p className="mt-1 font-mono text-2xl sm:text-3xl font-extrabold tracking-tight text-white tabular-nums">
                                                    {formatMoney(totalAmount, eventCurrency)}
                                                </p>
                                            </div>
                                            {totalNioEquiv && totalQty > 0 && (
                                                <p className="font-mono text-sm sm:text-base font-bold text-white/75 tabular-nums">
                                                    {totalNioEquiv} ({t("eventDetail.rateLabel")} {exchangeRate})
                                                </p>
                                            )}
                                        </div>

                                        <button
                                            type="button"
                                            onClick={proceedCheckout}
                                            disabled={isSalesClosed || totalQty <= 0}
                                            className="mt-5 w-full min-h-[48px] bg-white px-6 py-4 text-sm sm:text-base font-extrabold uppercase tracking-[0.18em] text-black transition hover:bg-white/90 disabled:opacity-35 cursor-pointer"
                                        >
                                            {t("eventDetail.continuePurchase")}
                                            {totalQty > 0 ? ` (${totalQty})` : ""}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}
