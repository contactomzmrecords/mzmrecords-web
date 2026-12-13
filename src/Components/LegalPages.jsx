import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useTranslation } from "../lib/useTranslation";

export default function LegalPages({ type = "terms" }) {
    const { language, t } = useTranslation();
    const isEs = language === "es";
    const isPrivacy = type === "privacy";

    const title = isPrivacy
        ? (isEs ? "Política de Privacidad" : "Privacy Policy")
        : (isEs ? "Términos y Condiciones" : "Terms & Conditions");

    const sections = isPrivacy
        ? (isEs
            ? [
                {
                    heading: "1. Datos recopilados",
                    body: "MZM Records recopila únicamente el nombre completo, correo electrónico, comprobante de transferencia bancaria y, de forma opcional, usuario de Instagram cuando te prerregistras o compras entradas para nuestros eventos.",
                },
                {
                    heading: "2. Uso de la información",
                    body: "Utilizamos tus datos exclusivamente para validar pagos, emitir entradas digitales con código QR, comunicar ubicaciones protegidas el día del evento y enviar notificaciones relacionadas con tu orden.",
                },
                {
                    heading: "3. Conservación y contacto",
                    body: "No vendemos ni compartimos tus datos con terceros ajenos a la operación del evento. Para consultas o solicitudes sobre tus datos, escribe a contacto.mzmrecords@gmail.com.",
                },
            ]
            : [
                {
                    heading: "1. Information Collected",
                    body: "MZM Records collects only your full name, email address, bank transfer receipt, and optional Instagram handle when you pre-register for or purchase event tickets.",
                },
                {
                    heading: "2. How We Use Your Data",
                    body: "Your information is used solely to verify bank transfers, issue digital QR tickets, share protected event locations on event day, and send order-related notifications.",
                },
                {
                    heading: "3. Retention & Contact",
                    body: "We do not sell or share your personal data with unrelated third parties. For privacy requests, contact contacto.mzmrecords@gmail.com.",
                },
            ])
        : (isEs
            ? [
                {
                    heading: "1. Reservas y pagos por transferencia",
                    body: "Al generar una orden, tus entradas quedan reservadas durante el tiempo indicado en el temporizador (60 minutos en órdenes estándar o 24 horas en acceso anticipado). Si el comprobante no se sube antes del vencimiento, la reserva expira automáticamente y las entradas regresan al inventario.",
                },
                {
                    heading: "2. Validación y correcciones",
                    body: "Todas las transferencias bancarias son verificadas manualmente. Si el comprobante es ilegible, carece de referencia o presenta diferencias de monto, podemos solicitar un comprobante corregido o complementario manteniendo tus entradas reservadas.",
                },
                {
                    heading: "3. Entradas, ubicación secreta y reembolsos",
                    body: "Las entradas digitales con código QR se emiten una vez aprobada la orden y son personales. En eventos con ubicación secreta, la dirección exacta se revela únicamente a órdenes aprobadas. Todas las ventas aprobadas son finales salvo cancelación del evento por parte de MZM Records.",
                },
            ]
            : [
                {
                    heading: "1. Reservations & Bank Transfers",
                    body: "When an order is created, your tickets are held for the timer window shown on your order page (60 minutes for standard orders or 24 hours for gated early-bird orders). Unpaid reservations expire automatically and release tickets back to inventory.",
                },
                {
                    heading: "2. Verification & Corrections",
                    body: "All bank transfers are reviewed manually. If a receipt is unclear, missing the reference code, or differs from the total, we may request a corrected or supplementary receipt while keeping your tickets reserved.",
                },
                {
                    heading: "3. Tickets, Secret Locations & Refunds",
                    body: "Digital QR tickets are issued once an order is approved. For secret-location events, the exact venue is disclosed exclusively to approved ticket holders. All approved sales are final unless an event is canceled by MZM Records.",
                },
            ]);

    return (
        <section className="max-w-4xl mx-auto px-3 sm:px-6 pt-24 sm:pt-32 lg:pt-36 pb-16 sm:pb-24 text-white">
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

            <div className="border border-white/15 bg-white/[0.02] p-4 sm:p-8 md:p-10">
                <p className="text-xs uppercase tracking-[0.25em] text-white/45 mb-2">
                    MZM Records
                </p>
                <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight text-white mb-6 sm:mb-8 break-words">
                    {title}
                </h1>

                <div className="space-y-6">
                    {sections.map((sec) => (
                        <div key={sec.heading} className="border-t border-white/10 pt-5">
                            <h2 className="text-base font-bold text-white mb-2">
                                {sec.heading}
                            </h2>
                            <p className="text-sm sm:text-base text-white/70 leading-relaxed">
                                {sec.body}
                            </p>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}
