import { SeoPage } from "@/components/SeoPage";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(
  "\u201CTell Me About Yourself\u201D — AI Answer Help for Interviews",
  "Blanking on \u201Ctell me about yourself\u201D? Ai.Intvra turns your CV and the role into a clear, confident, ready-to-say answer in a private Windows overlay. Start with 40 free credits.",
  "/tell-me-about-yourself-ai-answer",
);

export const revalidate = 300;

export default function Page() {
  return (
    <SeoPage
      eyebrow="Interview answers"
      title="\u201CTell me about yourself\u201D — answered with structure, not panic"
      intro="It is the most common interview opener and the easiest to fumble: too long, too personal, or a blank mind at the worst moment. Ai.Intvra listens to the question and streams a clear, confident answer in your voice — present, past, and why this role — ready to say out loud."
      currentPath="/tell-me-about-yourself-ai-answer"
      sections={[
        {
          heading: "A structure that works",
          paragraphs: [
            "Strong answers to \u201Ctell me about yourself\u201D follow a simple arc: who you are now, the experience that proves it, and why this role is the natural next step. Ai.Intvra generates answers in that shape, in first person, at a length you can actually speak — not a robotic essay.",
            "Attach your CV and the job description before the call and the answer is grounded in your real experience and the role's requirements. When the interviewer follows up — \u201Cwhy this company?\u201D, \u201Cwhat's your biggest strength?\u201D — the context carries over, so your answers stay consistent.",
          ],
          bullets: [
            "Present → past → why this role, in speakable length",
            "Grounded in your CV and the job spec you attach",
            "Follow-ups remember what you already said",
            "Practice with your 40 free credits before the real call",
          ],
        },
        {
          heading: "Practice it until it sounds like you",
          paragraphs: [
            "Run mock interviews with Ai.Intvra listening: ask the opener out loud, read the streamed answer, then say it again in your own words. A few practice rounds turn a script into something natural — and on the day, the overlay is there if your mind goes blank.",
            "Listening is always free; one credit is one answer. The 40 free credits cover roughly 2–4 typical interviews, and a $5 top-up (150 credits, never expire) covers a whole round of applications. No subscription, no auto-charge.",
          ],
        },
      ]}
      faqs={[
        {
          q: "How long should a \u201Ctell me about yourself\u201D answer be?",
          a: "Around 60–90 seconds spoken. Ai.Intvra's answers are written to be said aloud at that length, following a present, past, and why-this-role structure.",
        },
        {
          q: "Can the answer use my CV?",
          a: "Yes. Attach your CV and the job description (PDF, DOCX and other files) and answers reference your experience. The context is kept for follow-ups in the same chat.",
        },
        {
          q: "Does it help with follow-up questions too?",
          a: "Yes. Follow-up questions use what the interviewer already asked and what you attached, so answers stay consistent through the conversation.",
        },
        {
          q: "How much does it cost to practice?",
          a: "New accounts get 40 free credits with no card required. After that, $5 buys 150 pay-as-you-go credits that never expire.",
        },
      ]}
    />
  );
}
