import { SeoPage } from "@/components/SeoPage";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(
  "AI Interview Assistant Pricing — $5 Pay-As-You-Go, No Auto-Charge",
  "Ai.Intvra pricing: 40 free credits, $5 for 150 pay-as-you-go credits that never expire, $15/month Pro with no auto-charge, and a $200 Lifetime plan with your own API key.",
  "/ai-interview-assistant-pricing",
);

export const revalidate = 300;

export default function Page() {
  return (
    <SeoPage
      eyebrow="Pricing"
      title="AI interview assistant pricing, without the subscription trap"
      intro="Most AI interview assistants charge a monthly subscription whether you interview that month or not. Ai.Intvra runs on credits: start free, top up for $5 when you need it, and never get auto-charged."
      currentPath="/ai-interview-assistant-pricing"
      sections={[
        {
          heading: "The plans",
          paragraphs: [
            "One credit is one AI answer. Listening and transcribing the interviewer is always free, and a typical 30-minute interview uses around 10–20 answers.",
          ],
          bullets: [
            "Free — $0: 40 credits (roughly 2–4 typical interviews), no card required, all core features",
            "Pay as you go — $5: 150 credits (roughly 8–15 interviews), credits never expire, no subscription",
            "Pro — $15/month: 700 credits every 30 days (roughly 35–70 interviews), priority faster models, no auto-charge — renew when you need it",
            "Lifetime — $200 one-time: unlimited use with your own Groq, OpenAI or other compatible API key; you pay your AI provider directly",
          ],
        },
        {
          heading: "Why credits beat a subscription for job hunting",
          paragraphs: [
            "Job searches come in bursts: three interviews one week, silence the next. A subscription bills you through the silence. Pay-as-you-go credits never expire, so the $5 top-up you buy today is still there for the interview next month. Pro is there for an active search, and even Pro never auto-charges — it simply runs out unless you renew.",
          ],
        },
        {
          heading: "How payment works",
          paragraphs: [
            "Download the app, create your account with Google or email, and start on the free credits. When you need more, click Upgrade in the app or choose a plan on this site and pay in your browser. Card and Apple Pay are handled through Paystack, M-Pesa is available at Paystack checkout, and crypto (USDT/USDC on BNB Smart Chain, USDC on Ethereum, or Litecoin) is also accepted. Your plan is linked to your account email, so it is ready as soon as you sign in.",
          ],
        },
      ]}
      faqs={[
        {
          q: "Is there a free plan?",
          a: "Yes. New accounts get 40 free credits — roughly 2–4 typical interviews — with no card required.",
        },
        {
          q: "Do credits expire?",
          a: "Pay-as-you-go credits never expire. Pro gives you 700 credits every 30 days while the plan is active.",
        },
        {
          q: "Will I be auto-charged?",
          a: "No. Plans never auto-charge. You top up or renew only when you choose to.",
        },
        {
          q: "Can I use my own API key?",
          a: "Yes. The one-time $200 Lifetime plan lets you use your own Groq, OpenAI or other compatible key with no credit limits — you pay your AI provider directly.",
        },
      ]}
    />
  );
}
