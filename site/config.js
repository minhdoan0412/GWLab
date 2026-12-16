// Site settings. Edit these after you deploy.
window.GWL_CONFIG = {
  // Name shown in the header and page title.
  siteName: "GWLab",
  // URL of your Cloudflare Worker (see worker/README in the repo), e.g. "https://fpl-proxy.yourname.workers.dev".
  // Leave empty to switch off "Load my team by ID"; visitors can still build a team by hand.
  proxyUrl: "",
  // Accounts (Google / Facebook sign-in) and Premium, from your Supabase project:
  // Supabase → Project Settings → API. Both values are public by design; the database rules keep data safe.
  // Leave empty to switch accounts off: then every feature is free and nobody signs in.
  supabaseUrl: "",
  supabaseAnonKey: "",
  // Premium prices (US$) shown on the Premium page, the free trial length and free suggestions.
  plans: { month: 1.99, year: 15.99, trialDays: 7, freeSuggestions: 2 },
  // Payment links (e.g. Stripe Payment Links). Empty = "Notify me when payments open" (a waitlist) instead.
  checkout: { month: "", year: "" },
  // Starting budget for a new squad, in £m.
  budget: 100.0,
  // Shown in "About the creator" at the bottom of every page.
  creator: "Minh Doan",
};
