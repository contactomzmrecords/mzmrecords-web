import { useState } from "react";
import { preregisterEvent } from "../lib/api";
import { normalizeEmail } from "../lib/checkoutUtils";
import { useTranslation } from "../lib/useTranslation";

export default function PreRegistrationForm({ eventId, organizerSlug }) {
    const { t } = useTranslation();
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [confirmEmail, setConfirmEmail] = useState("");
    const [instagram, setInstagram] = useState("");
    const [submitted, setSubmitted] = useState(false);
    const [formError, setFormError] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);

    async function handleSubmit(submitEvent) {
        submitEvent.preventDefault();
        const normalizedEmail = normalizeEmail(email);
        const normalizedConfirm = normalizeEmail(confirmEmail);

        if (normalizedEmail !== normalizedConfirm) {
            setFormError(t("eventDetail.emailMismatch"));
            return;
        }

        setFormError("");
        setIsSubmitting(true);

        try {
            await preregisterEvent(
                eventId,
                {
                    name: name.trim(),
                    email: normalizedEmail,
                    confirm_email: normalizedConfirm,
                    instagram: instagram.trim() || null,
                },
                organizerSlug
            );
            setSubmitted(true);
        } catch (error) {
            setFormError(error?.detail || error?.message || t("eventDetail.registrationFailed"));
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <div className="border border-white/15 bg-white/[0.02] p-4 sm:p-6 md:p-7">
            <h2 className="text-xl sm:text-2xl font-bold text-white mb-5">
                {t("eventDetail.earlyAccess")}
            </h2>

            {submitted ? (
                <div
                    role="status"
                    className="border border-white/25 bg-white/[0.04] px-4 py-4 text-sm sm:text-base font-medium text-white leading-relaxed"
                >
                    {t("eventDetail.registrationReceived")}
                </div>
            ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label
                            htmlFor={`prereg-name-${eventId}`}
                            className="block text-sm font-medium text-white/80 mb-1.5"
                        >
                            {t("eventDetail.name")}
                        </label>
                        <input
                            id={`prereg-name-${eventId}`}
                            type="text"
                            autoComplete="name"
                            maxLength={120}
                            placeholder={t("eventDetail.name")}
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            required
                            className="w-full min-h-[48px] border border-white/20 bg-black px-4 py-3 text-base text-white placeholder:text-white/35 transition focus:border-white focus:outline-none"
                        />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label
                                htmlFor={`prereg-email-${eventId}`}
                                className="block text-sm font-medium text-white/80 mb-1.5"
                            >
                                {t("eventDetail.email")}
                            </label>
                            <input
                                id={`prereg-email-${eventId}`}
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
                                htmlFor={`prereg-confirm-email-${eventId}`}
                                className="block text-sm font-medium text-white/80 mb-1.5"
                            >
                                {t("eventDetail.confirmEmail")}
                            </label>
                            <input
                                id={`prereg-confirm-email-${eventId}`}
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

                    <div>
                        <label
                            htmlFor={`prereg-instagram-${eventId}`}
                            className="block text-sm font-medium text-white/80 mb-1.5"
                        >
                            {t("eventDetail.instagramOptional")}
                        </label>
                        <input
                            id={`prereg-instagram-${eventId}`}
                            type="text"
                            maxLength={30}
                            placeholder="@username"
                            value={instagram}
                            onChange={(e) => setInstagram(e.target.value)}
                            className="w-full min-h-[48px] border border-white/20 bg-black px-4 py-3 text-base text-white placeholder:text-white/35 transition focus:border-white focus:outline-none"
                        />
                    </div>

                    {formError && (
                        <div
                            role="alert"
                            className="border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm font-medium text-red-300 break-words"
                        >
                            {formError}
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full min-h-[48px] bg-white px-6 py-4 text-sm sm:text-base font-extrabold uppercase tracking-[0.18em] text-black transition hover:bg-white/90 disabled:opacity-50 cursor-pointer"
                    >
                        {isSubmitting ? t("eventDetail.sending") : t("eventDetail.register")}
                    </button>
                </form>
            )}
        </div>
    );
}
