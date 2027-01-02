import { SeoPage } from "@/components/SeoPage";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(
  "Best AI Interview Assistant for Windows",
  "Ai.Intvra is a Windows AI interview assistant with a private, screen-capture-protected overlay that listens to the question and streams a ready-to-say answer. 40 free credits, $5 pay-as-you-go, no auto-charge.",
  "/best-ai-interview-assistant-windows",
);

export const revalidate = 300;

export default function Page() {
  return (
    <SeoPage
      eyebrow="Windows"
      title="The AI interview assistant built for Windows"
      intro="Most AI interview tools live in a browser tab you have to glance at. Ai.Intvra is a native Windows app: a small, translucent overlay that listens to your call audio and streams a ready-to-say answer in your voice — hands-free, in real time, while you stay in the conversation."
      currentPath="/best-ai-interview-assistant-windows"
      sections={[
        {
          heading: "Why Windows-native matters in a live interview",
          paragraphs: [
            "In a live interview you cannot alt-tab to a chatbot, paste the question, and wait. Ai.Intvra captures the audio your PC plays — Zoom, Microsoft Teams, Google Meet, Slack huddles, or a browser-based AI interviewer — detects when the interviewer stops talking, and streams an answer you can say out loud, in first person.",
            "The overlay is protected from screen capture on Windows, so it does not appear when you share your screen or record the call. It floats above your interview apps and can be moved with Ctrl + arrow keys or hidden instantly.",
          ],
          bullets: [
            "Hands-free: questions are detected and answered automatically, no typing",
            "Private overlay that stays off screen share and recordings",
            "Screenshot capture for coding questions and slides, explained in the overlay",
            "Attach your CV or the job spec (PDF, DOCX, CSV, ZIP and more) and follow-ups keep that context",
            "Works with wired and USB headsets out of the box",
          ],
        },
        {
          heading: "What it costs on Windows",
          paragraphs: [
            "You start with 40 free credits — roughly 2–4 typical interviews — with no card required. Listening and transcribing the interviewer is always free; one credit is one AI answer, and a typical 30-minute interview uses around 10–20 answers.",
            "After that, top up for $5 (150 credits that never expire) or go Pro for $15/month (700 credits every 30 days). Plans never auto-charge: you renew only when you choose to. There is also a one-time $200 Lifetime plan if you want to bring your own API key with no credit limits.",
          ],
        },
        {
          heading: "Set up in under a minute",
          paragraphs: [
            "Download the installer, sign in with Google or email, and leave the overlay visible. Turn on the headphones button (Ctrl+Shift+M) before the call so Ai.Intvra is listening when the first question lands. The guide walks through every icon on the command bar and answer panel.",
          ],
        },
      ]}
      faqs={[
        {
          q: "Does Ai.Intvra work on Windows 10 and 11?",
          a: "Yes. Ai.Intvra supports Windows 10 and Windows 11 today. macOS is on the roadmap — join the waitlist on the home page to hear first.",
        },
        {
          q: "Can the interviewer see the overlay?",
          a: "The overlay window is protected from screen capture on Windows, so it does not appear when you share your screen or record it. As always, use it responsibly and follow the rules of the process you're in.",
        },
        {
          q: "Which interview apps does it work with?",
          a: "Anything that plays audio on your PC: Zoom, Microsoft Teams, Google Meet, Slack huddles, browser-based AI interviewers and more.",
        },
        {
          q: "How much does it cost after the free credits?",
          a: "Pay as you go is $5 for 150 credits that never expire. Pro is $15/month for 700 credits every 30 days. Neither plan auto-charges.",
        },
      ]}
    />
  );
}
