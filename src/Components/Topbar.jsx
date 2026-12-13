import { useState, useEffect } from "react";
import { Menu, X } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import logo from "../assets/logo.png";
import { useTranslation } from "../lib/useTranslation";

export default function Topbar() {
    const [menuOpen, setMenuOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);
    const location = useLocation();
    const { language, setLanguage, t } = useTranslation();

    useEffect(() => {
        const handleScroll = () => setScrolled(window.scrollY > 20);
        window.addEventListener("scroll", handleScroll, { passive: true });

        // Lock vertical body scroll when mobile drawer is open without resetting overflow-x: clip
        if (menuOpen) {
            document.body.style.overflowY = "hidden";
        } else {
            document.body.style.overflowY = "";
        }

        return () => {
            window.removeEventListener("scroll", handleScroll);
            document.body.style.overflowY = "";
        };
    }, [menuOpen]);

    const links = [
        { id: "home", path: "/" },
        { id: "artists", path: "/artists" },
        { id: "label", path: "/label" },
        { id: "radio", path: "/radio" },
        { id: "media", path: "/media" },
        { id: "events", path: "/events" },
        { id: "about", path: "/about" },
        { id: "contact", path: "/contact" },
    ];

    return (
        <header
            className={`fixed top-0 left-0 right-0 z-[200] transition-all duration-500 bg-black border-b border-white/10 ${
                scrolled ? "py-1.5 sm:py-2" : "py-2.5 sm:py-3 md:py-5"
            }`}
        >
            <div className="max-w-[var(--max)] mx-auto px-4 sm:px-6 flex items-center justify-between gap-3">
                {/* Logo */}
                <Link
                    to="/"
                    className="flex items-center shrink-0 group"
                    onClick={() => setMenuOpen(false)}
                >
                    <div className="relative w-14 h-14 sm:w-16 sm:h-16 md:w-20 md:h-20 flex items-center justify-center">
                        <img
                            src={logo}
                            alt="MZM Records"
                            className="w-full h-full object-contain brightness-0 invert group-hover:scale-110 transition-transform duration-500"
                        />
                    </div>
                </Link>

                {/* Desktop Nav */}
                <nav className="hidden md:flex items-center gap-6 lg:gap-8">
                    <ul className="flex items-center gap-1 lg:gap-2">
                        {links.map((link) => (
                            <li key={link.id}>
                                <Link
                                    to={link.path}
                                    className={`relative text-[10px] font-black tracking-widest px-3 lg:px-5 py-2 uppercase transition-all whitespace-nowrap ${
                                        location.pathname === link.path
                                            ? "text-white"
                                            : "text-white/40 hover:text-white"
                                    }`}
                                >
                                    {t(`common.${link.id}`)}
                                    {location.pathname === link.path && (
                                        <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-4 h-[1px] bg-white" />
                                    )}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </nav>

                {/* Right Controls: Language Switcher + Mobile Menu Trigger */}
                <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
                    <div
                        className="flex items-center gap-1"
                        role="group"
                        aria-label={t("common.language")}
                    >
                        {["en", "es"].map((locale) => (
                            <button
                                key={locale}
                                type="button"
                                aria-pressed={language === locale}
                                onClick={() => setLanguage(locale)}
                                className={`min-h-[36px] min-w-[36px] border px-2.5 py-1.5 text-[11px] font-black tracking-widest transition cursor-pointer ${
                                    language === locale
                                        ? "border-white text-white"
                                        : "border-white/20 text-white/40 hover:text-white"
                                }`}
                            >
                                {locale.toUpperCase()}
                            </button>
                        ))}
                    </div>

                    {/* Mobile Trigger */}
                    <button
                        type="button"
                        aria-label={menuOpen ? "Close menu" : "Open menu"}
                        aria-expanded={menuOpen}
                        className="md:hidden inline-flex items-center justify-center min-h-[40px] min-w-[40px] text-white/70 hover:text-white z-[120] cursor-pointer"
                        onClick={() => setMenuOpen(!menuOpen)}
                    >
                        {menuOpen ? <X size={28} strokeWidth={1.5} /> : <Menu size={24} />}
                    </button>
                </div>
            </div>

            {/* Mobile Nav */}
            <div
                className={`md:hidden fixed inset-0 z-[100] transition-all duration-500 ease-in-out overflow-y-auto ${
                    menuOpen
                        ? "opacity-100 pointer-events-auto"
                        : "opacity-0 pointer-events-none"
                }`}
            >
                {/* Intense Solid Backdrop */}
                <div className="fixed inset-0 bg-black backdrop-blur-3xl -z-10" />

                <div className="relative min-h-full flex flex-col px-6 pb-12 pt-28">
                    <nav className="flex flex-col gap-6">
                        {links.map((link) => (
                            <Link
                                key={link.id}
                                to={link.path}
                                className={`text-3xl sm:text-4xl font-extrabold uppercase tracking-tighter transition-all break-words ${
                                    location.pathname === link.path
                                        ? "text-white italic"
                                        : "text-white/40 hover:text-white"
                                }`}
                                onClick={() => setMenuOpen(false)}
                            >
                                {t(`common.${link.id}`)}
                            </Link>
                        ))}
                    </nav>
                </div>
            </div>
        </header>
    );
}
