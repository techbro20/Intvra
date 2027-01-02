import { SeoPage } from "@/components/SeoPage";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(
  "AI Interview Assistant for Remote Jobs",
  "Interviewing for remote jobs across time zones? Ai.Intvra listens to the question and streams a ready-to-say answer in a private Windows overlay. 40 free credits, $5 pay-as-you-go, no auto-charge.",
  "/ai-interview-assistant-for-remote-jobs",
);

export const revalidate = 300;

export default function Page() {
  return (
    <SeoPage
      eyebrow="Remote jobs"
      title="The AI interview assistant for remote-job seekers"
      intro="Remote interviews are unforgiving: one video call, often in a second language or an unfamiliar accent, decides whether you get the role. Ai.Intvra listens to the interviewer's question and streams a clear, ready-to-say answer in a private overlay on Windows, so you sound as capable as you are."
      currentPath="/ai-interview-assistant-for-remote-jobs"
      sections={[
        {
          heading: "Built for how remote hiring actually works",
          paragraphs: [
            "Remote hiring stacks the pressure: async screenings, AI interviewers, panel calls on Zoom or Meet, and questions about communication, autonomy and time-zone overlap. Ai.Intvra works with anything that plays audio on your PC, detects each question automatically, and answers in first person — ready to speak, not a wall of text to rewrite.",
            "Attach the job description and your CV before the call. Answers can reference the role's requirements and your experience, and follow-up questions keep that context without you re-attaching anything.",
          ],
          bullets: [
            "Works with Zoom, Microsoft Teams, Google Meet, Slack huddles and AI interviewers",
            "Private overlay that stays off screen share and recordings",
            "Screenshot capture for coding questions, slides and forms",
            "Answers stay consistent across follow-up questions",
          ],
        },
        {
          heading: "Priced for a job search, not a salary",
          paragraphs: [
            "Start with 40 free credits — roughly 2–4 typical interviews — and no card. When you need more, $5 buys 150 pay-as-you-go credits that never expire, which suits a search that comes in bursts. Pro is $15/month for 700 credits during an active push, and no plan ever auto-charges.",
            "Payment options include card and Apple Pay through Paystack, M-Pesa at Paystack checkout, and crypto — useful when you're applying across borders and your local card doesn't always cooperate.",
          ],
        },
      ]}
      faqs={[
        {
          q: "Which apps does Ai.Intvra work with?",
          a: "Anything that plays audio on your PC: Zoom, Microsoft Teams, Google Meet, Slack huddles, browser-based AI interviewers and more.",
        },
        {
          q: "Can answers reference the job description?",
          a: "Yes. Attach the job spec and your CV (PDF, DOCX, CSV, ZIP and other files) and the context is kept for follow-up questions in the same chat.",
        },
        {
          q: "How much does it cost?",
          a: "40 free credits to start, then $5 for 150 pay-as-you-go credits that never expire, or $15/month Pro. No auto-charge on any plan.",
        },
        {
          q: "Is macOS supported?",
          a: "Windows 10 and 11 are supported today. macOS is on the roadmap — join the waitlist on the home page to hear first.",
        },
      ]}
    />
  );
}
