"use client";

import { useState } from "react";
import Link from "next/link";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  GraduationCap,
  HeartHandshake,
  Mail,
  MapPin,
  Send,
  ShieldCheck,
  Users,
} from "lucide-react";
import { getFirebaseDb } from "@/lib/firebase/client";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";
import { StarterCreditsCta } from "@/components/marketing/starter-credits-cta";
import { cn } from "@/lib/utils";

const CATEGORIES = [
  { id: "Student Support", label: "Student Support", icon: GraduationCap },
  { id: "School / Institutional Partnership", label: "Schools", icon: Building2 },
  { id: "Parent / Guardian Inquiry", label: "Parents", icon: Users },
  { id: "Scholarship / Sponsor Program", label: "Sponsors", icon: HeartHandshake },
  { id: "Privacy & NDPR Data Request", label: "Privacy & NDPR", icon: ShieldCheck },
];

export function ContactPageClient() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0].id);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [ticketRef, setTicketRef] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !message.trim()) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const db = getFirebaseDb();
      const docRef = await addDoc(collection(db, "contact_inquiries"), {
        name: name.trim().slice(0, 120),
        email: email.trim().slice(0, 160),
        category: category.slice(0, 80),
        message: message.trim().slice(0, 4000),
        status: "new",
        source: "web_contact_form",
        createdAt: serverTimestamp(),
      });
      setTicketRef(docRef.id.slice(0, 8).toUpperCase());
      setSubmitted(true);
    } catch {
      setSubmitError(
        "We could not submit your message directly right now. You can retry or email support@akeko.app."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="akeko-landing min-h-screen overflow-x-clip bg-white text-[#111827] dark:bg-[#09101a] dark:text-[#eef2f7]">
      <PublicNavbar />

      <main>
        {/* Airy Akeko+ 2.0 Hero Header + Contact Workspace */}
        <section className="relative overflow-hidden bg-[radial-gradient(ellipse_at_76%_18%,rgba(56,189,248,0.22),transparent_52%),radial-gradient(ellipse_at_22%_72%,rgba(99,91,255,0.13),transparent_54%),linear-gradient(180deg,#F2F7FF_0%,#EBF3FF_56%,#F5F7FB_100%)] pb-16 pt-14 sm:pb-24 sm:pt-20 dark:bg-[radial-gradient(ellipse_at_76%_18%,rgba(56,163,241,0.16),transparent_52%),radial-gradient(ellipse_at_22%_72%,rgba(99,91,255,0.14),transparent_54%),linear-gradient(180deg,#09101a_0%,#0f1929_100%)]">
          {/* Flowing Decorative Wave Matching Homepage Hero */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <svg
              className="absolute -right-24 -top-8 h-[480px] w-[740px] opacity-55 dark:opacity-20"
              viewBox="0 0 800 600"
              fill="none"
            >
              <defs>
                <linearGradient id="contactHeroWave" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#60A5FA" stopOpacity="0.45" />
                  <stop offset="55%" stopColor="#818CF8" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.18" />
                </linearGradient>
              </defs>
              <path
                d="M90 480 C 170 290, 390 340, 500 185 C 585 65, 705 70, 820 135 L 820 560 L 90 560 Z"
                fill="url(#contactHeroWave)"
              />
            </svg>
          </div>

          <div className="relative z-10 mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <h1 className="font-heading text-4xl font-bold leading-[1.08] tracking-tight text-[#111827] sm:text-5xl lg:text-[3.35rem] dark:text-white">
                Reach the Akeko+{" "}
                <span className="proofreader-mark-amber">support team.</span>
              </h1>

              <p className="mx-auto mt-4 max-w-[52ch] text-base leading-relaxed text-[#586273] sm:text-lg dark:text-slate-300">
                Contact us for student assistance, school cohort onboarding, sponsor grants,
                or NDPR data protection requests.
              </p>
            </div>

            <div className="mt-12 grid items-start gap-8 lg:grid-cols-12">
              {/* Left: Direct Channel Cards */}
              <div className="space-y-4 lg:col-span-5">
                <div className="flex items-start gap-4 rounded-[24px] border border-[#DCE2EA] bg-white/95 p-5 shadow-[0_18px_40px_-30px_rgba(17,24,39,0.2)] backdrop-blur-sm transition-colors hover:border-[#BFD3EE] dark:border-slate-800 dark:bg-[#111b29]/95">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EAF3FB] text-[#0966A6] dark:bg-sky-500/15 dark:text-[#58b4ff]">
                    <Mail className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#586273] dark:text-slate-400">
                      Support &amp; Partnerships
                    </p>
                    <a
                      href="mailto:support@akeko.app"
                      className="mt-1 block text-base font-bold text-[#111827] transition-colors hover:text-[#0966A6] dark:text-white dark:hover:text-[#58b4ff]"
                    >
                      support@akeko.app
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-4 rounded-[24px] border border-[#DCE2EA] bg-white/95 p-5 shadow-[0_18px_40px_-30px_rgba(17,24,39,0.2)] backdrop-blur-sm transition-colors hover:border-[#BFD3EE] dark:border-slate-800 dark:bg-[#111b29]/95">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#E6F7F5] text-[#0F766E] dark:bg-emerald-500/15 dark:text-emerald-300">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#586273] dark:text-slate-400">
                      Data Protection Officer (NDPR)
                    </p>
                    <a
                      href="mailto:privacy@akeko.app"
                      className="mt-1 block text-base font-bold text-[#111827] transition-colors hover:text-[#0966A6] dark:text-white dark:hover:text-[#58b4ff]"
                    >
                      privacy@akeko.app
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-4 rounded-[24px] border border-[#DCE2EA] bg-white/95 p-5 shadow-[0_18px_40px_-30px_rgba(17,24,39,0.2)] backdrop-blur-sm dark:border-slate-800 dark:bg-[#111b29]/95">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EEF0FF] text-[#635BFF] dark:bg-indigo-500/15 dark:text-indigo-300">
                    <Clock className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#586273] dark:text-slate-400">
                      Support Hours
                    </p>
                    <p className="mt-1 text-base font-bold text-[#111827] tabular-nums dark:text-white">
                      Monday to Saturday, 8:00 AM – 6:00 PM WAT
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4 rounded-[24px] border border-[#DCE2EA] bg-white/95 p-5 shadow-[0_18px_40px_-30px_rgba(17,24,39,0.2)] backdrop-blur-sm dark:border-slate-800 dark:bg-[#111b29]/95">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EBF1FC] text-[#1450B8] dark:bg-blue-500/15 dark:text-blue-300">
                    <MapPin className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#586273] dark:text-slate-400">
                      Headquarters
                    </p>
                    <p className="mt-1 text-base font-bold text-[#111827] dark:text-white">
                      ImpactTech Solutions, Nigeria
                    </p>
                  </div>
                </div>

                <div className="rounded-[24px] border border-[#DCE2EA] bg-[linear-gradient(135deg,#FFFFFF_0%,#F4F8FD_100%)] p-6 shadow-xs dark:border-slate-800 dark:bg-[linear-gradient(135deg,#111b29_0%,#0f172a_100%)]">
                  <p className="font-heading text-lg font-bold text-[#111827] dark:text-white">
                    Looking for school or family plans?
                  </p>
                  <p className="mt-1 text-sm text-[#586273] dark:text-slate-300">
                    Compare published Student, Parent, School, and Sponsor tiers live.
                  </p>
                  <Link
                    href="/pricing"
                    className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0966A6] hover:underline dark:text-[#58b4ff]"
                  >
                    View Live Pricing Plans <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>

              {/* Right: Frosted Contact Card */}
              <div className="lg:col-span-7">
                <div className="rounded-[28px] border border-[#DCE2EA] bg-white/95 p-7 shadow-[0_24px_60px_-34px_rgba(17,24,39,0.24)] backdrop-blur-md sm:p-10 dark:border-slate-800 dark:bg-[#111b29]/95">
                  {submitted ? (
                    <div className="space-y-5 py-10 text-center">
                      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E6F7F5] text-[#0F766E] dark:bg-emerald-500/15 dark:text-emerald-300">
                        <CheckCircle2 className="h-7 w-7" />
                      </div>
                      <h2 className="font-heading text-3xl font-bold text-[#111827] dark:text-white">
                        Inquiry Received
                      </h2>
                      <p className="mx-auto max-w-md text-sm leading-relaxed text-[#586273] dark:text-slate-300">
                        Thank you, <strong>{name}</strong>. Your inquiry under{" "}
                        <strong>{category}</strong> has been logged with our support team
                        {ticketRef ? ` (Ref: #${ticketRef})` : ""}. We respond within 1 business day.
                      </p>
                      <div className="flex flex-wrap justify-center gap-3 pt-2">
                        <a
                          href={`mailto:${
                            category.includes("Privacy") ? "privacy@akeko.app" : "support@akeko.app"
                          }?subject=${encodeURIComponent(`[Akeko+ ${category}] ${name}`)}&body=${encodeURIComponent(
                            `From: ${name} (${email})\n\n${message}`
                          )}`}
                          className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-[#0966A6] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#075286]"
                        >
                          <Mail className="h-4 w-4" /> Send via Email Client
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setSubmitted(false);
                            setMessage("");
                          }}
                          className="inline-flex min-h-[46px] items-center rounded-full border border-[#DCE2EA] bg-white px-5 py-2.5 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F5F7FB] dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
                        >
                          Send Another Message
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleSubmit} className="space-y-6">
                      <div>
                        <h2 className="font-heading text-2xl font-bold text-[#111827] sm:text-3xl dark:text-white">
                          Send Us a Message
                        </h2>
                        <p className="mt-1 text-sm text-[#586273] dark:text-slate-300">
                          Choose an inquiry topic below and share how we can help.
                        </p>
                      </div>

                      {/* Interactive Topic Selector Pills */}
                      <div className="space-y-2">
                        <label className="block text-xs font-bold text-[#111827] dark:text-slate-200">
                          Topic
                        </label>
                        <div className="flex flex-wrap gap-2">
                          {CATEGORIES.map((item) => {
                            const Icon = item.icon;
                            const active = category === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => setCategory(item.id)}
                                className={cn(
                                  "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition-all",
                                  active
                                    ? "border-[#0966A6] bg-[#0966A6] text-white shadow-xs"
                                    : "border-[#DCE2EA] bg-[#F8FAFE] text-[#586273] hover:border-[#0966A6]/50 hover:text-[#111827] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white"
                                )}
                              >
                                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>{item.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <label
                            htmlFor="contact-name"
                            className="block text-xs font-bold text-[#111827] dark:text-slate-200"
                          >
                            Full Name
                          </label>
                          <input
                            id="contact-name"
                            required
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            className="h-11 w-full rounded-2xl border border-[#DCE2EA] bg-[#F8FAFE] px-4 text-sm text-[#111827] outline-none transition-colors focus:border-[#0966A6] focus:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-[#58b4ff]"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label
                            htmlFor="contact-email"
                            className="block text-xs font-bold text-[#111827] dark:text-slate-200"
                          >
                            Email Address
                          </label>
                          <input
                            id="contact-email"
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="h-11 w-full rounded-2xl border border-[#DCE2EA] bg-[#F8FAFE] px-4 text-sm text-[#111827] outline-none transition-colors focus:border-[#0966A6] focus:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-[#58b4ff]"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="contact-message"
                          className="block text-xs font-bold text-[#111827] dark:text-slate-200"
                        >
                          Message
                        </label>
                        <textarea
                          id="contact-message"
                          required
                          rows={5}
                          value={message}
                          onChange={(e) => setMessage(e.target.value)}
                          className="w-full rounded-2xl border border-[#DCE2EA] bg-[#F8FAFE] p-4 text-sm text-[#111827] outline-none transition-colors focus:border-[#0966A6] focus:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-[#58b4ff]"
                        />
                      </div>

                      {submitError && (
                        <div
                          role="alert"
                          className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300"
                        >
                          {submitError}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#0966A6] px-6 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#075286] disabled:opacity-60"
                      >
                        <Send className="h-4 w-4" />{" "}
                        {submitting ? "Submitting..." : "Submit Inquiry"}
                      </button>

                      <p className="text-center text-xs text-[#586273] dark:text-slate-400">
                        Protected under our{" "}
                        <Link
                          href="/privacy"
                          className="font-semibold text-[#0966A6] hover:underline dark:text-[#58b4ff]"
                        >
                          Privacy Policy &amp; NDPR Compliance
                        </Link>
                        .
                      </p>
                    </form>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom CTA with Gravity-Stacking Pills */}
        <StarterCreditsCta />
      </main>

      <PublicFooter />
    </div>
  );
}
