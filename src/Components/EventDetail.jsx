import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Calendar, MapPin, Minus, Plus } from "lucide-react";
import { getEvent, preregisterEvent } from "../lib/api";
import {
    getTicketAvailability,
    resolveDualTotals,
    resolveEventDisplay,
} from "../lib/checkoutUtils";
import { useTranslation } from "../lib/useTranslation";

export default function EventDetail() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { language, t } = useTranslation();

    const [event, setEvent] = useState(null);
    const [loadError, setLoadError] = useState(false);
    const [selectedTicket, setSelectedTicket] = useState(null);
    const [preregistrationName, setPreregistrationName] = useState("");
    const [preregistrationEmail, setPreregistrationEmail] = useState("");
    const [preregistrationConfirmEmail, setPreregistrationConfirmEmail] = useState("");
    const [instagram, setInstagram] = useState("");
    const [registrationSubmitted, setRegistrationSubmitted] = useState(false);
    const [formError, setFormError] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [quantity, setQuantity] = useState(1);

    async function handlePreregistrationSubmit(submitEvent) {
        submitEvent.preventDefault();

        if (
            preregistrationEmail.trim().toLowerCase()
            !== preregistrationConfirmEmail.trim().toLowerCase()
        ) {
            setFormError(t("eventDetail.emailMismatch"));
            return;
        }

        setFormError("");
        setIsSubmitting(true);

        try {
            await preregisterEvent(id, {
                name: preregistrationName,
                email: preregistrationEmail,
                confirm_email: preregistrationConfirmEmail,
                instagram: instagram || null,
            });

            setRegistrationSubmitted(true);
        } catch (error) {
            setFormError(error?.message || t("eventDetail.registrationFailed"));
        } finally {
            setIsSubmitting(false);
        }
    }

    useEffect(() => {
        let cancelled = false;
        setEvent(null);
        setSelectedTicket(null);
        setQuantity(1);
        setLoadError(false);

        async function loadEvent() {
            try {
                const data = await getEvent(id);
                if (!cancelled) {
                    setEvent(data);
                }
            } catch (error) {
                console.error(error);
                if (!cancelled) {
                    setLoadError(true);
                }
            }
        }

        loadEvent();

        return () => {
            cancelled = true;
        };
    }, [id]);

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

    const display = resolveEventDisplay(event, language, t("eventDetail.secretLocation"));
    const selectedAvailability = selectedTicket ? getTicketAvailability(selectedTicket) : null;
    const selectedTotals = selectedTicket
        ? resolveDualTotals({ event, ticket: selectedTicket, quantity })
        : null;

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
                <span className="text-xs uppercase tracking-[0.25em] text-white/40">
                    MZM RECORDS
                </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
                <div className="lg:col-span-5 lg:sticky lg:top-28 self-start">
                    <div
                        className="w-full overflow-hidden border border-white/15 bg-black"
                        style={{ aspectRatio: "1/1" }}
                    >
                        {display.imageUrl && (
                            <img
                                src={display.imageUrl}
                                alt={display.name}
                                className="w-full h-full object-cover"
                            />
                        )}
                    </div>
                </div>

                <div className="lg:col-span-7 min-w-0">
                    <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white">
                        {display.name}
                    </h1>

                    <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-white/65">
                        {display.formattedDate && (
                            <p className="flex items-center gap-2">
                                <Calendar size={15} className="text-white/45" />
                                <span>{display.formattedDate}</span>
                            </p>
                        )}
                        {display.location && (
                            <p className="flex items-center gap-2">
                                <MapPin size={15} className="text-white/45" />
                                <span>{display.location}</span>
                            </p>
                        )}
                    </div>

                    {event.description && (
                        <p className="text-white/75 mt-6 text-base leading-relaxed whitespace-pre-line">
                            {event.description}
                        </p>
                    )}

                    {display.isTeaser ? (
                        <form
                            onSubmit={handlePreregistrationSubmit}
                            className="mt-10 border border-white/15 bg-white/[0.02] p-5 sm:p-7 space-y-4"
                        >
                            <h2 className="text-2xl font-bold mb-2">
                                {t("eventDetail.earlyAccess")}
                            </h2>

                            {registrationSubmitted ? (
                                <div className="border border-white/25 bg-white/[0.04] px-4 py-3 text-sm font-medium text-white">
                                    {t("eventDetail.registrationReceived")}
                                </div>
                            ) : (
                                <>
                                    <input
                                        type="text"
                                        autoComplete="name"
                                        placeholder={t("eventDetail.name")}
                                        value={preregistrationName}
                                        onChange={(e) => setPreregistrationName(e.target.value)}
                                        required
                                        className="w-full border border-white/20 bg-black px-4 py-3.5 text-base text-white placeholder:text-white/35 transition focus:border-white focus:outline-none"
                                    />
                                    <input
                                        type="email"
                                        autoComplete="email"
                                        placeholder={t("eventDetail.email")}
                                        value={preregistrationEmail}
                                        onChange={(e) => setPreregistrationEmail(e.target.value)}
                                        required
                                        className="w-full border border-white/20 bg-black px-4 py-3.5 text-base text-white placeholder:text-white/35 transition focus:border-white focus:outline-none"
                                    />
                                    <input
                                        type="email"
                                        autoComplete="email"
                                        placeholder={t("eventDetail.confirmEmail")}
                                        value={preregistrationConfirmEmail}
                                        onChange={(e) => setPreregistrationConfirmEmail(e.target.value)}
                                        required
                                        className="w-full border border-white/20 bg-black px-4 py-3.5 text-base text-white placeholder:text-white/35 transition focus:border-white focus:outline-none"
                                    />
                                    <input
                                        type="text"
                                        placeholder={t("eventDetail.instagramOptional")}
                                        value={instagram}
                                        onChange={(e) => setInstagram(e.target.value)}
                                        className="w-full border border-white/20 bg-black px-4 py-3.5 text-base text-white placeholder:text-white/35 transition focus:border-white focus:outline-none"
                                    />
                                    {formError && (
                                        <div
                                            role="alert"
                                            className="border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm font-medium text-red-300"
                                        >
                                            {formError}
                                        </div>
                                    )}
                                    <button
                                        type="submit"
                                        disabled={isSubmitting}
                                        className="w-full bg-white px-6 py-4 text-sm sm:text-base font-extrabold uppercase tracking-[0.18em] text-black transition hover:bg-white/90 disabled:opacity-50 cursor-pointer"
                                    >
                                        {isSubmitting ? t("eventDetail.sending") : t("eventDetail.register")}
                                    </button>
                                </>
                            )}
                        </form>
                    ) : (
                        <div className="mt-10">
                            <h2 className="text-xs uppercase tracking-[0.25em] text-white/50 mb-4">
                                {t("eventDetail.ticketsAvailable")}
                            </h2>

                            <div className="space-y-3">
                                {event.ticket_types?.map((ticket) => {
                                    const availability = getTicketAvailability(ticket);
                                    const ticketPricing = resolveDualTotals({
                                        event,
                                        ticket,
                                        quantity: 1,
                                    });
                                    const isSelected = String(selectedTicket?.id) === String(ticket.id);

                                    return (
                                        <div
                                            key={ticket.id}
                                            className={`border p-4 sm:p-5 flex flex-wrap sm:flex-nowrap justify-between items-center gap-4 transition ${
                                                isSelected
                                                    ? "border-white bg-white/[0.05]"
                                                    : "border-white/15 bg-white/[0.02]"
                                            }`}
                                        >
                                            <div className="min-w-0 flex-1">
                                                <h3 className="text-lg font-bold text-white">
                                                    {ticket.name}
                                                </h3>
                                                {ticket.description && (
                                                    <p className="text-white/55 text-sm mt-1">
                                                        {ticket.description}
                                                    </p>
                                                )}
                                            </div>

                                            <div className="flex items-center gap-4 shrink-0">
                                                <div className="text-right">
                                                    <p className="font-mono text-lg font-extrabold text-white tabular-nums">
                                                        {ticketPricing.unitPrimaryFormatted ?? "—"}
                                                    </p>
                                                    {ticketPricing.unitSecondaryFormatted && (
                                                        <p className="font-mono text-xs text-white/55 tabular-nums">
                                                            {ticketPricing.unitSecondaryFormatted}
                                                        </p>
                                                    )}
                                                </div>

                                                {availability.isSoldOut ? (
                                                    <span className="border border-white/20 px-4 py-2.5 text-xs font-bold uppercase tracking-[0.15em] text-white/45">
                                                        {t("eventDetail.soldOut")}
                                                    </span>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setSelectedTicket(ticket);
                                                            setQuantity(1);
                                                        }}
                                                        className={`px-5 py-2.5 text-xs font-extrabold uppercase tracking-[0.16em] transition cursor-pointer ${
                                                            isSelected
                                                                ? "bg-white text-black"
                                                                : "border border-white bg-black text-white hover:bg-white hover:text-black"
                                                        }`}
                                                    >
                                                        {t("eventDetail.buy")}
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {selectedTicket && selectedTotals && (
                                <div className="mt-6 border border-white/20 bg-white/[0.03] p-5 sm:p-6">
                                    <p className="text-xs uppercase tracking-[0.25em] text-white/50 mb-3">
                                        {t("eventDetail.selectedTicket")}
                                    </p>

                                    <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-white/10">
                                        <div>
                                            <h3 className="text-xl font-bold text-white">
                                                {selectedTicket.name}
                                            </h3>
                                            <p className="mt-1 font-mono text-sm text-white/65 tabular-nums">
                                                {selectedTotals.unitPrimaryFormatted}
                                                {selectedTotals.unitSecondaryFormatted
                                                    ? ` · ${selectedTotals.unitSecondaryFormatted}`
                                                    : ""}
                                            </p>
                                        </div>

                                        <div className="flex items-center border border-white/25 bg-black">
                                            <button
                                                type="button"
                                                aria-label="Decrease quantity"
                                                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                                                disabled={quantity <= 1}
                                                className="px-3.5 py-2.5 text-white transition hover:bg-white hover:text-black disabled:opacity-35 cursor-pointer"
                                            >
                                                <Minus size={16} />
                                            </button>
                                            <span className="min-w-[3rem] text-center font-mono text-base font-bold tabular-nums text-white">
                                                {quantity}
                                            </span>
                                            <button
                                                type="button"
                                                aria-label="Increase quantity"
                                                onClick={() =>
                                                    setQuantity((q) =>
                                                        selectedAvailability?.maxSelectable
                                                            ? Math.min(selectedAvailability.maxSelectable, q + 1)
                                                            : q + 1
                                                    )
                                                }
                                                disabled={
                                                    selectedAvailability?.maxSelectable != null
                                                    && quantity >= selectedAvailability.maxSelectable
                                                }
                                                className="px-3.5 py-2.5 text-white transition hover:bg-white hover:text-black disabled:opacity-35 cursor-pointer"
                                            >
                                                <Plus size={16} />
                                            </button>
                                        </div>
                                    </div>

                                    <div className="pt-5">
                                        <p className="text-xs uppercase tracking-[0.25em] text-white/55 mb-1.5">
                                            {t("eventDetail.totalToPay")}
                                        </p>
                                        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                                            <p className="font-mono text-3xl font-extrabold tracking-tight text-white tabular-nums">
                                                {selectedTotals.primaryFormatted ?? "—"}
                                            </p>
                                            {selectedTotals.secondaryFormatted && (
                                                <p className="font-mono text-lg font-bold text-white/80 tabular-nums">
                                                    {selectedTotals.secondaryFormatted}
                                                </p>
                                            )}
                                        </div>
                                        <p className="mt-2 text-sm text-white/55">
                                            {t("eventDetail.dualCurrencyNote")}
                                        </p>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() =>
                                            navigate(
                                                `/checkout?event_id=${encodeURIComponent(event.id || id)}&ticket_type_id=${encodeURIComponent(selectedTicket.id)}&quantity=${quantity}`,
                                                {
                                                    state: { event, ticket: selectedTicket, quantity },
                                                }
                                            )
                                        }
                                        className="mt-6 w-full bg-white px-6 py-4 text-sm sm:text-base font-extrabold uppercase tracking-[0.18em] text-black transition hover:bg-white/90 cursor-pointer"
                                    >
                                        {t("eventDetail.continuePurchase")}
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}
