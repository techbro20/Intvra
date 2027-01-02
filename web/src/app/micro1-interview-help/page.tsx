import { SeoPage } from "@/components/SeoPage";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(
  "micro1 Interview Help — AI Answers for Your micro1 AI Interview",
  "Preparing for a micro1 AI interview? Ai.Intvra listens to the interviewer's questions on Windows and streams ready-to-say answers in a private overlay. Start with 40 free credits.",
  "/micro1-interview-help",
);

export const revalidate = 300;

export default function Page() {
  return (
    <SeoPage
      eyebrow="micro1 interviews"
      title="micro1 interview help: never blank on a question again"
      intro="micro1 interviews move fast — an AI interviewer asks, you answer, and there is no human on the other side to give you a moment to think. Ai.Intvra listens to the question through your PC audio and streams a structured, ready-to-say answer in a private Windows overlay, so you can respond with confidence instead of freezing."
      currentPath="/micro1-interview-help"
      sections={[
        {
          heading: "How it works with a micro1 AI interview",
          paragraphs: [
            "Open Ai.Intvra before you start, turn on listening (the headphones button, or Ctrl+Shift+M), and join your micro1 interview in the browser as normal. When the AI interviewer finishes a question, an answer streams into the overlay in first person — written to be spoken, not read like an essay.",
            "Because answers build on the conversation, follow-up questions stay consistent with what you already said. You can also attach your CV or the role description (PDF, DOCX and more) so answers reference your actual experience, and the context is kept for follow-ups without re-attaching.",
          ],
          bullets: [
            "Hands-free: no typing questions into a chatbot mid-interview",
            "Answers in your voice, structured and ready to say aloud",
            "Private overlay that stays off screen share and recordings",
            "Attach your CV once — follow-ups remember it",
          ],
        },
        {
          heading: "Prepare before the real thing",
          paragraphs: [
            "Use your 40 free credits on practice runs first: rehearse the common openers, test your headset setup, and get comfortable glancing at the overlay while you speak. Listening is always free — credits are only spent when an answer is generated, and a typical interview uses around 10–20 answers.",
            "If you have several micro1 or similar AI interviews lined up, the $5 pay-as-you-go top-up (150 credits, never expire) covers roughly 8–15 interviews. No subscription, no auto-charge.",
          ],
        },
        {
          heading: "Use it responsibly",
          paragraphs: [
            "Ai.Intvra is a preparation and confidence tool. Always follow the rules of the process you're in — if a platform or employer prohibits real-time assistance, respect that and use Ai.Intvra to practice beforehand instead.",
          ],
        },
      ]}
      faqs={[
        {
          q: "Does Ai.Intvra work with browser-based AI interviewers like micro1?",
          a: "Yes. Ai.Intvra captures the audio your PC plays, so browser-based AI interviewers work the same way as Zoom, Teams or Meet calls.",
        },
        {
          q: "How many credits does one interview use?",
          a: "One credit is one AI answer. A typical 30-minute interview uses around 10–20 answers, so the 40 free credits cover roughly 2–4 interviews.",
        },
        {
          q: "Can it use my CV in answers?",
          a: "Yes. Attach your CV or the job spec (PDF, DOCX, CSV, ZIP and other files) and answers can reference it. The file context is kept for follow-up questions in the same chat.",
        },
        {
          q: "Does it work with headphones?",
          a: "Yes. Wired and USB headsets work out of the box. Some Bluetooth headsets switch to a hands-free mode during calls — pick the stereo output if answers stop arriving.",
        },
      ]}
    />
  );
}
