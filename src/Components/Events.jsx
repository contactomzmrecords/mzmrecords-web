import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Construction, MapPin } from "lucide-react";
import { getEvents, ORGANIZER_SLUG } from "../lib/api";
import {
    formatDate,
    getInitials,
    resolveEventOrganizers,
} from "../lib/checkoutUtils";
import { useTranslation } from "../lib/useTranslation";

function EventCard({ ev, language, t, archived = false }) {
    const flyerUrl = ev.flyer_url || ev.flyer || ev.image_url;
    const title = ev.title || ev.name;
    const eventIdentifier = ev.id || ev._id || ev.slug;
    const showInventory = ev.available != null && ev.capacity != null;
    const pct = showInventory && ev.capacity
        ? Math.min(100, Math.round(((ev.sold || 0) / ev.capacity) * 100))
        : 0;
    const cardOrganizers = resolveEventOrganizers(ev);
    const isEnded = ev.is_ended === true;
    const isInProgress = ev.is_in_progress === true;
    const isSalesClosed = !ev.is_teaser && !isEnded && ev.sales_open === false;
    const dateTag = ev.show_date !== false && ev.date
        ? formatDate(ev.date, language).split(",")[0]
        : null;

    return (
        <div
            className={`w-full md:w-[calc(50%-1rem)] max-w-[620px] border border-white/15 bg-white/[0.02] overflow-hidden transition ${
                archived ? "opacity-75 hover:opacity-100" : ""
            }`}
        >
            <div className="relative w-full overflow-hidden bg-black" style={{ aspectRatio: "1/1" }}>
                {flyerUrl && (
                    <img
                        src={flyerUrl}
                        alt={title}
                        className="w-full h-full object-cover transition-transform duration-700 hover:scale-[1.02]"
                    />
                )}

                {/* Lifecycle & Status Badges */}
                <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center gap-1.5 sm:gap-2 pointer-events-none">
                    {isInProgress && (
                        <span className="inline-flex items-center gap-1.5 border border-white/40 bg-black/85 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-white backdrop-blur leading-tight">
                            <span className="h-2 w-2 rounded-full bg-white animate-pulse shrink-0" />
                            {t("events.liveNow")}
                        </span>
                    )}

                    {ev.is_teaser ? (
                        <span className="border border-white/30 bg-black/85 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-white backdrop-blur leading-tight">
                            {t("events.preregistrationOpen")}
                        </span>
                    ) : (
                        <>
                            {dateTag && (
                                <span className="border border-white/25 bg-black/85 px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-white/90 backdrop-blur leading-tight">
                                    {dateTag}
                                </span>
                            )}
                            {isEnded ? (
                                <span className="border border-white/20 bg-black/85 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-white/60 backdrop-blur leading-tight">
                                    {t("events.ended")}
                                </span>
                            ) : isSalesClosed ? (
                                <span className="border border-white/30 bg-black/85 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-white/85 backdrop-blur leading-tight">
                                    {t("events.onlineSalesClosed")}
                                </span>
                            ) : ev.sold_out ? (
                                <span className="border border-red-500/40 bg-black/85 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-red-300 backdrop-blur leading-tight">
                                    {t("events.soldOut")}
                                </span>
                            ) : null}
                        </>
                    )}
                </div>
            </div>

            <div className="p-4 sm:p-6 space-y-4">
                {cardOrganizers.length > 0 && (
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex -space-x-2 shrink-0">
                            {cardOrganizers.slice(0, 3).map((org, idx) => (
                                <div
                                    key={`${org.name}-${idx}`}
                                    className="h-7 w-7 rounded-full border border-white/25 bg-black overflow-hidden flex items-center justify-center text-[10px] font-bold text-white/80"
                                >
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
                            ))}
                        </div>
                        <p className="text-xs uppercase tracking-[0.14em] text-white/55 truncate">
                            {cardOrganizers.map((o) => o.name).join(" × ")}
                        </p>
                    </div>
                )}

                <div className="min-w-0">
                    <h3 className="text-xl sm:text-2xl font-bold text-white leading-tight break-words">
                        {title}
                    </h3>

                    {ev.show_date !== false && ev.date && (
                        <p className="mt-2 font-mono text-xs text-white/50">
                            {formatDate(ev.date, language)}
                        </p>
                    )}

                    {ev.location && (
                        <p className="mt-1.5 flex items-start gap-1.5 text-sm text-white/65">
                            <MapPin size={14} className="shrink-0 mt-0.5 text-white/40" />
                            <span className="break-words">{ev.location}</span>
                        </p>
                    )}
                </div>

                {(ev.is_teaser || showInventory) && (
                    <div className="pt-3 border-t border-white/10">
                        {ev.is_teaser ? (
                            <p className="text-xs uppercase tracking-[0.2em] text-white/55">
                                {t("events.preregistrationOpen")}
                            </p>
                        ) : (
                            <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2 text-xs font-mono text-white/60 tabular-nums">
                                    <span>
                                        {ev.available}/{ev.capacity} {t("events.availableLabel")}
                                    </span>
                                    <span>{pct}%</span>
                                </div>
                                <div className="h-1 w-full bg-white/10 overflow-hidden">
                                    <div
                                        className="h-full bg-white transition-all duration-500"
                                        style={{ width: `${pct}%` }}
                                    />
                                </div>
                            </div>
                        )}
                    </div>
                )}

                <div className="pt-1">
                    <Link
                        to={`/events/${encodeURIComponent(eventIdentifier)}`}
                        className="mzm-btn-tickets inline-flex w-full sm:w-auto items-center justify-center min-h-[44px] bg-white text-black px-5 py-3 text-xs font-extrabold uppercase tracking-[0.16em] transition hover:bg-white/90"
                    >
                        {ev.is_teaser === true
                            ? t("events.earlyAccess")
                            : t("events.viewDetails")}
                    </Link>
                </div>
            </div>
        </div>
    );
}

export default function Events() {
    const [searchParams] = useSearchParams();
    const [eventsState, setEventsState] = useState({
        loadedFilter: null,
        items: [],
    });
    const { language, t } = useTranslation();

    const organizerFilter = (
        searchParams.get("organizer_slug")
        || searchParams.get("organizer")
        || ORGANIZER_SLUG
    ).trim();

    const loading = eventsState.loadedFilter !== organizerFilter;
    const events = eventsState.loadedFilter === organizerFilter ? eventsState.items : [];

    useEffect(() => {
        let cancelled = false;

        getEvents(organizerFilter)
            .then((data) => {
                if (!cancelled) {
                    setEventsState({
                        loadedFilter: organizerFilter,
                        items: Array.isArray(data) ? data : [],
                    });
                }
            })
            .catch((err) => {
                console.error(err);
                if (!cancelled) {
                    setEventsState({
                        loadedFilter: organizerFilter,
                        items: [],
                    });
                }
            });

        return () => {
            cancelled = true;
        };
    }, [organizerFilter]);

    const upcomingEvents = events.filter((ev) => !ev.is_ended);
    const pastEvents = [...events.filter((ev) => ev.is_ended)].sort(
        (a, b) => new Date(b.date || 0) - new Date(a.date || 0)
    );

    return (
        <section id="events" className="pt-28 pb-20 sm:py-32 border-b border-[var(--line)]">
            <div className="max-w-[var(--max)] mx-auto px-3 sm:px-6">
                <div className="flex flex-col md:flex-row justify-between items-start mb-12 sm:mb-16 gap-6 sm:gap-8">
                    <div className="max-w-xl">
                        <h2 className="text-5xl sm:text-6xl md:text-8xl font-extrabold uppercase leading-[0.85] font-display mb-4 sm:mb-6">
                            {t("events.live")} <br />
                            <span className="text-white/60 italic">{t("events.events")}</span>
                        </h2>
                    </div>
                </div>

                {!loading && upcomingEvents.length === 0 ? (
                    <div className="border border-white/10 bg-white/[0.02] py-16 sm:py-28 px-5 sm:px-8 flex flex-col items-center justify-center text-center">
                        <Construction size={56} className="text-white/30 mb-6 sm:mb-8" />

                        <h3 className="text-3xl sm:text-4xl md:text-5xl font-display uppercase mb-4 sm:mb-6 break-words">
                            {t("events.noDates")}
                        </h3>

                        <p className="max-w-xl text-sm sm:text-base text-white/50 leading-relaxed">
                            {t("events.preparing")}
                        </p>

                        <span className="mt-8 sm:mt-10 text-xs tracking-[0.35em] uppercase text-white/30">
                            {t("events.comingSoon")}
                        </span>
                    </div>
                ) : (
                    <div className="flex flex-wrap justify-center gap-6 sm:gap-8">
                        {upcomingEvents.map((ev) => (
                            <EventCard
                                key={ev.id || ev._id || ev.slug}
                                ev={ev}
                                language={language}
                                t={t}
                            />
                        ))}
                    </div>
                )}

                {!loading && pastEvents.length > 0 && (
                    <div className="mt-24 pt-16 border-t border-white/10">
                        <h3 className="text-xs uppercase tracking-[0.3em] text-white/45 mb-10 text-center">
                            {t("events.pastEvents")}
                        </h3>
                        <div className="flex flex-wrap justify-center gap-8">
                            {pastEvents.map((ev) => (
                                <EventCard
                                    key={ev.id || ev._id || ev.slug}
                                    ev={ev}
                                    language={language}
                                    t={t}
                                    archived
                                />
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </section>
    );
}