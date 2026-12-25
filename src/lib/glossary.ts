// Short, plain descriptions for every metric the Hub shows, written for a
// third-grade reading level: short words, short sentences. Shown by
// <MetricTip> when someone hovers over or tabs to a metric's name.
export const GLOSSARY = {
  clicks: "How many times people clicked on your site from Google search.",
  impressions: "How many times your site showed up in Google search results.",
  ctr: "Out of all the times people saw your site in Google, how often they clicked on it. Higher is better.",
  position: "Where your site shows up in Google, on average. Number 1 is the top spot. Lower is better.",
  sessions: "How many visits people made to your site. One visit can include many pages.",
  engagement: "Out of all the visits, how many were real visits. A real visit means the person stayed a while, looked at more than one page, or did something.",
  conversions: "How many times people did something you want, like call you or fill out a form.",
  healthScore: "One number from 0 to 100 that shows how your search results are doing. It compares the last 30 days to the 30 days before.",
  domainRating: "A score from 0 to 100 that shows how strong your site is, based on other sites that link to it. Higher is better.",
  refdomains: "How many other websites link to your site.",
  orgTraffic: "About how many people visit your site from Google each month. This is a guess from Ahrefs.",
  branded: "Searches that use your business name.",
  nonbranded: "Searches that don't use your business name. These are new people finding you.",
  anonymized: "Searches where Google hides the words people typed, to keep them private.",
  queries: "How many different searches your site showed up for.",
  keywords: "How many different searches this page shows up for.",
  localRank: "Your place on the Google map, on average, in the spots where you showed up. Number 1 is the top. Lower is better.",
  localRankAll: "Your place on the Google map, on average, at every spot on the grid. Spots where you didn't show up count as 21. Lower is better.",
  solv: "Out of all the spots on the grid, how often you showed up in the top 3 on the Google map. Higher is better.",
  found: "Out of all the spots on the grid, how often you showed up in the top 20 on the Google map.",
  openBalance: "How much money is still owed on your invoices.",
  overdue: "Money owed on invoices that are past their due date.",
  paidYear: "How much you paid in the last 12 months.",
  amount: "The full price of the invoice.",
  balance: "How much of the invoice is still left to pay.",
} as const;

export type GlossaryKey = keyof typeof GLOSSARY;
