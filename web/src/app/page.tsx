import Image from "next/image";
import { DownloadButton } from "@/components/DownloadButton";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { OverlayDemo } from "@/components/OverlayDemo";
import { Pricing } from "@/components/Pricing";
import { WaitlistForm } from "@/components/WaitlistForm";
import { getLatestRelease } from "@/lib/release";
import { getPublicStats } from "@/lib/stats";
import { site } from "@/lib/site";

const steps = [
  {
    title: "Download & open",
    body: "Install Ai.Intvra on Windows. It sits as a small, translucent bar on top of your screen.",
  },
  {
    title: "Join your call",
    body: "Zoom, Teams, Meet or an AI interviewer — hit the headphones button and Ai.Intvra listens to your computer audio.",
  },
  {
    title: "Read your answer",
    body: "When the interviewer stops talking, a ready-to-say answer streams into a private window only you can see.",
  },
];

const features = [
  {
    title: "Hands-free answers",
    body: "No typing, no toggling. Each question is detected automatically and answered in seconds.",
    icon: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm7 9a7 7 0 0 1-14 0m7 7v3",
  },
  {
    title: "Invisible on screen share",
    body: "The overlay is protected from screen capture, so it never shows up in the recording or the shared screen.",
    icon: "M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A9.8 9.8 0 0 1 12 5c5 0 9 4.5 10 7a13 13 0 0 1-3 4.2M6.6 6.6C4.4 8 2.8 10.2 2 12c1 2.5 5 7 10 7a9.6 9.6 0 0 0 4.4-1.1",
  },
  {
    title: "Answers in your voice",
    body: "First-person, natural replies ready to speak aloud — not robotic essays you have to rewrite.",
    icon: "M8 10h8M8 14h5M21 12a9 9 0 0 1-13.5 7.8L3 21l1.2-4.5A9 9 0 1 1 21 12Z",
  },
  {
    title: "Reads your screen",
    body: "Snap a coding question or a slide and get the solution explained, right in the overlay.",
    icon: "M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M8 12h8",
  },
  {
    title: "Remembers the context",
    body: "Follow-up questions use what the interviewer already said, so answers stay consistent.",
    icon: "M12 8v4l3 2M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9Z",
  },
  {
    title: "Private by design",
    body: "Your chats stay on your machine. Only the answers are saved — never the interviewer's questions.",
    icon: "M12 3 4 6v6c0 5 3.4 8.3 8 9 4.6-.7 8-4 8-9V6l-8-3Z",
  },
];

const audiences = [
  {
    title: "Students & interns",
    pain: "Your first interview doesn't have to be the one where your mind goes blank.",
    example: "\"Tell me about yourself\" — answered with a clear, confident structure you can actually say.",
  },
  {
    title: "Remote-job seekers",
    pain: "Interview with confidence, wherever the job is.",
    example: "\"Why do you want to work remotely?\" — turned into a strong, trust-building answer.",
  },
  {
    title: "Developers",
    pain: "Don't just get code. Get the explanation you can say out loud.",
    example: "Snap a coding question and walk through the approach, trade-offs, and complexity step by step.",
  },
];

const faqs = [
  {
    q: "What is a credit?",
    a: "One credit is one AI answer. New accounts get 40 free credits. Listening and transcribing the interviewer is always free — you only spend credits when an answer is generated. A typical 30-minute interview uses around 10–20 answers.",
  },
  {
    q: "Can the interviewer see Ai.Intvra?",
    a: "The overlay window is protected from screen capture on Windows, so it does not appear when you share your screen or record it. As always, use it responsibly and follow the rules of the process you're in.",
  },
  {
    q: "Does it work with headphones?",
    a: "Yes. Ai.Intvra captures the audio your computer plays, so wired and USB headsets work out of the box. Some Bluetooth headsets switch to a 'hands-free' mode during calls — pick the stereo output if answers stop arriving.",
  },
  {
    q: "Which apps does it work with?",
    a: "Anything that plays audio on your PC: Zoom, Microsoft Teams, Google Meet, Slack huddles, browser-based AI interviewers and more.",
  },
  {
    q: "Can I use my own API key?",
    a: "Yes. With the one-time $200 Lifetime plan you use your own Groq, OpenAI or other compatible key with no credit limits — you pay your AI provider directly.",
  },
  {
    q: "How do I sign up and pay?",
    a: "Download the app and create your account — you can sign in with Google or email. You start with 40 free credits. When you need more, click Upgrade in the app (or choose a plan on this page) and pay in your browser. M-Pesa, card and Apple Pay are handled through Paystack; crypto (USDT/USDC on BNB Smart Chain, USDC on Ethereum, or Litecoin) is also available. Your plan is linked to your account email, so it's ready as soon as you sign in.",
  },
  {
    q: "Can I pay with M-Pesa?",
    a: "Yes. At checkout choose Paystack and pay with M-Pesa (or card / Apple Pay where available). Paystack converts the USD plan price to your local currency. Your credits or plan appear on your account as soon as payment completes.",
  },
  {
    q: "Is macOS supported?",
    a: "Windows 10 and 11 are supported today. macOS is on the roadmap — join the waitlist to hear first.",
  },
  {
    q: "How do I use the overlay?",
    a: "Open the Guide (ai.intvra.com/guide) for every icon on the command bar and answer panel, plus default shortcuts. In short: turn on headphones to listen, type or use voice to ask manually, and read answers in the floating response panel.",
  },
  {
    q: "Windows shows a warning when I install. Is that normal?",
    a: "It can be. Windows SmartScreen sometimes flags newer apps it hasn't seen many installs of yet. If you downloaded Ai.Intvra from this site, choose 'More info' and then 'Run anyway' to continue installing. If anything looks different from that, stop and email support@intvra.com before running it.",
  },
  {
    q: "What if it doesn't work for me?",
    a: "Start with the 40 free credits — no card required — and try it on a practice call before you pay anything. Plans never auto-charge, so you're never billed again unless you choose to top up or renew. If you paid and something isn't working, email support@intvra.com and we'll help you sort it out.",
  },
  {
    q: "I found a bug. How do I get help?",
    a: "Use the contact form on our Contact page or email support@intvra.com. Tell us what you were doing, what you expected, and what happened, and we'll get back to you by email.",
  },
];

function SectionHeading({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  return (
    <div className="mx-auto mb-12 max-w-2xl text-center">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cyan">{eyebrow}</p>
      <h2 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
      {sub && <p className="mt-4 text-muted">{sub}</p>}
    </div>
  );
}

export default async function Home() {
  const [release, stats] = await Promise.all([getLatestRelease(), getPublicStats()]);

  return (
    <>
      <Navbar downloadUrl={release.downloadUrl} />

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="grid-bg pointer-events-none absolute inset-0" />
          <div className="pointer-events-none absolute -top-40 left-1/2 h-[500px] w-[900px] -translate-x-1/2 rounded-full bg-electric/25 blur-[120px]" />

          <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-5 pb-14 pt-10 lg:grid-cols-[1.1fr_1fr] lg:pt-14">
            <div className="text-center sm:text-left">
              <span className="inline-flex items-center gap-2 rounded-full border border-cyan/25 bg-panel/70 px-3 py-1 text-xs font-medium text-cyan">
                <span className="h-1.5 w-1.5 rounded-full bg-cyan" />
                40 free credits · No card required
              </span>
              <h1 className="mt-5 font-display text-4xl font-bold leading-[1.1] tracking-tight sm:text-5xl">
                Walk into your next interview <span className="text-gradient">ready</span>.
              </h1>
              <p className="mt-5 max-w-xl text-lg text-muted">
                Ai.Intvra is the affordable AI interview copilot for students, developers, and remote-job
                seekers. It listens to the question and streams a ready-to-say answer in your voice —
                hands-free, in real time, in a private overlay on Windows.
              </p>
              <div className="mt-7 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
                <DownloadButton release={release} />
                <a
                  href="#demo"
                  data-analytics="demo_click" data-analytics-location="hero"
                  className="inline-flex items-center gap-2 rounded-full border border-line px-6 py-3.5 text-base font-semibold text-text transition-colors hover:border-cyan/50"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
                    <path d="M8 5v14l11-7L8 5Z" />
                  </svg>
                  See it in action
                </a>
              </div>
              <p className="mt-6 text-sm text-muted">
                Roughly <span className="text-text">2–4 typical interviews</span> on sign-up · Set up in under a
                minute
              </p>
              <p className="mt-3 text-sm text-muted">
                Then top up for <span className="text-text">$5</span> only when you need it, or go Pro for{" "}
                <span className="text-text">$15/month</span>. No auto-charge.
              </p>
              {stats && (
                <p className="mt-5 text-sm text-muted">
                  <span className="font-semibold text-text">{stats.users.toLocaleString()}</span> job seekers
                  already using Ai.Intvra
                  {stats.answers > 0 && (
                    <>
                      {" "}· <span className="font-semibold text-text">{stats.answers.toLocaleString()}</span> answers
                      generated
                    </>
                  )}
                </p>
              )}
              <p className="mt-3 text-xs font-medium uppercase tracking-[0.14em] text-muted">
                Works with Zoom · Microsoft Teams · Google Meet · Slack
              </p>
            </div>

            <div className="relative mx-auto w-full max-w-sm">
              <div className="absolute inset-6 -z-10 rounded-full bg-cyan/20 blur-3xl" />
              <Image
                src="/robot.webp"
                alt="Ai.Intvra robot assistant wearing a headset"
                width={800}
                height={800}
                priority
                className="animate-float rounded-[2rem] [mask-image:radial-gradient(circle,black_55%,transparent_75%)]"
              />
            </div>
          </div>
        </section>

        {/* Demo */}
        <section id="demo" className="scroll-mt-20 overflow-x-clip px-5 py-20">
          <SectionHeading
            eyebrow="Live demo"
            title="They ask. You answer. Effortlessly."
            sub="Ai.Intvra hears the question from your call audio and writes your reply as it's spoken."
          />
          <OverlayDemo />
        </section>

        {/* Who it's for */}
        <section id="who" className="scroll-mt-20 px-5 py-20">
          <SectionHeading
            eyebrow="Who it's for"
            title="Built for your next interview"
            sub="Practice with it, prepare with it, and use it where real-time support is permitted."
          />
          <div className="mx-auto grid max-w-6xl gap-5 md:grid-cols-3">
            {audiences.map((a) => (
              <div key={a.title} className="rounded-2xl border border-line bg-panel/60 p-6">
                <h3 className="font-display text-lg font-semibold">{a.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{a.pain}</p>
                <p className="mt-4 border-l-2 border-cyan/50 pl-3 text-sm leading-relaxed text-text/90">{a.example}</p>
              </div>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="scroll-mt-20 px-5 py-20">
          <SectionHeading eyebrow="How it works" title="Set up in under a minute" />
          <div className="mx-auto grid max-w-6xl gap-5 md:grid-cols-3">
            {steps.map((s, i) => (
              <div key={s.title} className="rounded-2xl border border-line bg-panel/60 p-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-electric to-cyan font-display font-bold text-white">
                  {i + 1}
                </span>
                <h3 className="mt-5 font-display text-lg font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{s.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-20 px-5 py-20">
          <SectionHeading
            eyebrow="Features"
            title="Everything you need in the moment"
            sub="Built for live interviews, where every second counts."
          />
          <div className="mx-auto grid max-w-6xl gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <div
                key={f.title}
                className="group rounded-2xl border border-line bg-panel/60 p-6 transition-colors hover:border-cyan/40"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan/25 bg-electric/10 text-cyan">
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d={f.icon} />
                  </svg>
                </span>
                <h3 className="mt-5 font-display text-lg font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="scroll-mt-20 px-5 py-20">
          <SectionHeading
            eyebrow="Pricing"
            title="Simple credits. No surprises."
            sub="1 credit = 1 AI answer on paid plans. Listening is always free."
          />
          <div className="mx-auto max-w-6xl">
            <Pricing downloadUrl={release.downloadUrl} />
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 px-5 py-20">
          <SectionHeading eyebrow="FAQ" title="Questions, answered" />
          <div className="mx-auto flex max-w-3xl flex-col gap-3">
            {faqs.map((f) => (
              <details key={f.q} className="group rounded-2xl border border-line bg-panel/60 px-6 py-4 open:border-cyan/30">
                <summary className="flex cursor-pointer items-center justify-between gap-4 font-display font-semibold">
                  {f.q}
                  <span className="faq-icon text-2xl leading-none text-cyan transition-transform">+</span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Waitlist */}
        <section id="waitlist" className="scroll-mt-20 px-5 py-20">
          <div className="mx-auto max-w-3xl rounded-3xl border border-line bg-panel/60 px-6 py-12 text-center">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cyan">Waitlist</p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight">Be first in line</h2>
            <p className="mx-auto mt-4 max-w-xl text-muted">
              Join the waitlist for early access to new features, the macOS version, and launch discounts.
            </p>
            <div className="mt-8">
              <WaitlistForm />
            </div>
            <p className="mt-4 text-xs text-muted">No spam. We only email about product updates and offers you opted into.</p>
          </div>
        </section>

        {/* Final CTA */}
        <section className="px-5 py-20">
          <div className="glow-border relative mx-auto max-w-5xl overflow-hidden rounded-3xl bg-panel">
            <Image
              src="/banner.jpg"
              alt=""
              fill
              sizes="(max-width: 1024px) 100vw, 1024px"
              className="object-cover opacity-30"
            />
            <div className="relative flex flex-col items-center px-6 py-16 text-center">
              <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
                Walk into your next interview <span className="text-gradient">ready</span>.
              </h2>
              <p className="mt-4 max-w-xl text-muted">
                Download Ai.Intvra free and get 40 free credits to try it on a real call.
              </p>
              <div className="mt-8">
                <DownloadButton release={release} />
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}

export const revalidate = 300;

export const metadata = {
  alternates: { canonical: site.url },
};
