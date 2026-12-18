export const site = {
  name: "Ai.Intvra",
  url: "https://ai.intvra.com",
  tagline: "AI Interview Assistant for Windows — 40 Free Credits",
  description:
    "Ai.Intvra is the affordable AI interview copilot for students, developers, and remote-job seekers. It listens to the question and streams a ready-to-say answer in a private overlay on Windows. Start with 40 free credits, no card required.",
  email: "support@intvra.com",
  repo: "https://github.com/techbro20/Intvra",
  releases: "https://github.com/techbro20/Intvra/releases",
  githubApi: "https://api.github.com/repos/techbro20/Intvra/releases/latest",
  // Accounts and checkout server. Override with NEXT_PUBLIC_API_URL (e.g. on Vercel).
  api: (process.env.NEXT_PUBLIC_API_URL || "https://api.intvra.com").replace(/\/+$/, ""),
};

export const checkoutUrl = (plan: string) => `${site.api}/pay?plan=${plan}`;
