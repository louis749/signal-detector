'use strict';

/**
 * Pre-defined signal templates.
 * Each template enriches the Claude prompt with:
 *  - a clear description of what to look for
 *  - example sources to prioritise
 *  - recency guidance
 *
 * Consumers can reference templates by signal_type string.
 * Any unrecognised signal_type still works — Claude will use its best judgement.
 */
const SIGNAL_TEMPLATES = [
  {
    signal_type: 'new_funding',
    signal_name: 'New Funding Round',
    category: 'growth',
    description:
      'The company raised external capital in the past 12 months (Seed, Series A–E, venture debt, convertible note, SAFE, etc.).',
    look_for:
      'Crunchbase, TechCrunch, company LinkedIn page posts, founder/CEO LinkedIn posts, press releases on the company blog, SEC Form D filings, PitchBook mentions. Search Google for: "[company] funding" OR "[company] raises" OR "[company] series". Look for keywords: "Raised", "Series A/B/C", "Seed round", "Growth investment", "Backed by". Look for round size, lead investor, and close date.',
    recency: 'last 90 days',
  },
  {
    signal_type: 'new_hire',
    signal_name: 'Key Executive Hire',
    category: 'talent',
    description:
      'A notable hire at director level or above joined the company recently.',
    look_for:
      'Company blog "welcome" posts, LinkedIn announcements, press releases, industry news. Focus on VP+, CxO, General Manager, or department head titles.',
    recency: 'last 6 months',
  },
  {
    signal_type: 'executive_change',
    signal_name: 'Executive Departure / Leadership Change',
    category: 'talent',
    description:
      'A C-suite or VP-level executive left, was replaced, or had their role changed.',
    look_for:
      'Company announcements, SEC 8-K filings (for public companies), news coverage of departures, LinkedIn activity showing role changes.',
    recency: 'last 6 months',
  },
  {
    signal_type: 'acquisition',
    signal_name: 'Acquisition',
    category: 'm_and_a',
    description:
      'The company acquired another company or was itself acquired.',
    look_for:
      'Official press releases, SEC filings (8-K for public companies), Crunchbase acquisition records, Bloomberg/Reuters deal coverage.',
    recency: 'last 12 months',
  },
  {
    signal_type: 'merger',
    signal_name: 'Merger',
    category: 'm_and_a',
    description:
      'The company merged with another entity (as opposed to one party acquiring the other outright).',
    look_for:
      'Joint press releases from both companies, SEC Form S-4 proxy statements, deal news from Bloomberg/Reuters/WSJ.',
    recency: 'last 12 months',
  },
  {
    signal_type: 'product_launch',
    signal_name: 'New Product or Feature Launch',
    category: 'product',
    description:
      'The company shipped a significant new product, platform, or major feature update.',
    look_for:
      'Company blog, Product Hunt launches, press coverage of releases, changelog announcements, conference keynote reveals.',
    recency: 'last 6 months',
  },
  {
    signal_type: 'patent_filing',
    signal_name: 'Patent Filing or Grant',
    category: 'ip',
    description:
      'The company filed for a new patent or had a patent granted by the USPTO or EPO.',
    look_for:
      'USPTO Patent Full-Text and Image Database (patents.google.com), EPO Espacenet, company IP press releases.',
    recency: 'last 12 months',
  },
  {
    signal_type: 'partnership',
    signal_name: 'Strategic Partnership or Integration',
    category: 'growth',
    description:
      'The company announced a partnership, integration, or co-marketing agreement with another business.',
    look_for:
      'Joint press releases, blog posts announcing integrations, App Marketplace or partner directory listings, conference co-presentations.',
    recency: 'last 6 months',
  },
  {
    signal_type: 'layoffs',
    signal_name: 'Workforce Reduction / Layoffs',
    category: 'risk',
    description:
      'The company announced a reduction in force, layoffs, or significant headcount cut.',
    look_for:
      'Layoffs.fyi, The Information, TechCrunch, official company announcements, WARN Act notices (for US companies), LinkedIn posts from affected employees.',
    recency: 'last 6 months',
  },
  {
    signal_type: 'ipo',
    signal_name: 'IPO or Public Market Event',
    category: 'growth',
    description:
      'The company filed for an IPO, completed a direct listing, or went public via SPAC.',
    look_for:
      'SEC S-1 / S-11 filings on EDGAR, company investor relations page, Reuters/Bloomberg IPO coverage.',
    recency: 'last 12 months',
  },
  {
    signal_type: 'expansion',
    signal_name: 'Geographic or Market Expansion',
    category: 'growth',
    description:
      'The company entered a new geographic market, country, or business vertical.',
    look_for:
      'Company press releases about market entry, new website language/region selectors, local news in target markets, job postings in new regions.',
    recency: 'last 6 months',
  },
  {
    signal_type: 'award',
    signal_name: 'Industry Award or Recognition',
    category: 'reputation',
    description:
      'The company received a notable industry award, ranking, or recognition (e.g., G2, Gartner, Forbes).',
    look_for:
      'Company blog "award" posts, Gartner Magic Quadrant / Forrester Wave mentions, G2 badges, industry publication rankings.',
    recency: 'last 12 months',
  },
  {
    signal_type: 'press_release',
    signal_name: 'Recent Press Release',
    category: 'general',
    description:
      'The company issued any notable press release in the recent period.',
    look_for:
      'PR Newswire, Business Wire, GlobeNewswire, the company\'s own newsroom or press page.',
    recency: 'last 3 months',
  },
  {
    signal_type: 'leadership_change',
    signal_name: 'Board or Leadership Structure Change',
    category: 'talent',
    description:
      'Changes to the board of directors, advisory board, or overall leadership structure.',
    look_for:
      'SEC proxy statements (DEF 14A), company press releases, LinkedIn board member updates.',
    recency: 'last 6 months',
  },
  {
    signal_type: 'office_opening',
    signal_name: 'New Office or Facility Opening',
    category: 'growth',
    description:
      'The company opened a new office, data center, warehouse, or physical location.',
    look_for:
      'Local business journal coverage, company blog announcements, job postings listing new locations, real estate news.',
    recency: 'last 6 months',
  },
  {
    signal_type: 'office_closing',
    signal_name: 'Office or Facility Closure',
    category: 'risk',
    description:
      'The company closed or consolidated an existing office, facility, or location.',
    look_for:
      'Local news in affected cities, company announcements, WARN Act notices, employee LinkedIn posts.',
    recency: 'last 6 months',
  },
  {
    signal_type: 'regulatory_action',
    signal_name: 'Regulatory Action or Investigation',
    category: 'risk',
    description:
      'A government agency, regulator, or antitrust body has opened an investigation or taken action against the company.',
    look_for:
      'FTC, DOJ, SEC, FCA, or EU DG COMP press releases, court PACER filings, news from Reuters/Bloomberg law desks.',
    recency: 'last 12 months',
  },
  {
    signal_type: 'contract_win',
    signal_name: 'Major Contract or Customer Win',
    category: 'growth',
    description:
      'The company won a significant enterprise contract, government deal, or notable new customer.',
    look_for:
      'Press releases, USASpending.gov for government contracts, company case studies, customer announcement posts.',
    recency: 'last 6 months',
  },

  // ─── LinkedIn intent signals ──────────────────────────────────────────────

  {
    signal_type: 'marketing_leadership_hire',
    signal_name: 'New CMO / VP Marketing / Head of Demand Gen Hired',
    category: 'talent',
    description:
      'The company recently hired a senior marketing leader — CMO, VP of Marketing, VP Demand Gen, Head of Demand Generation, or equivalent title.',
    look_for:
      'Search Google for: "excited to join [company]" OR "thrilled to start" OR "started a new role at [company]" combined with (CMO OR "VP Marketing" OR "VP of Marketing" OR "Head of Demand Gen" OR "Demand Generation"). Check LinkedIn public posts, company blog announcements, and press releases. Look for phrases: "Excited to join", "Thrilled to start", "Started a new position", "Announcing my new role". Confirm the announcement date is within 90 days.',
    recency: 'last 90 days',
  },
  {
    signal_type: 'paid_media_hiring',
    signal_name: 'Hiring for Paid Media / LinkedIn Ads / Growth Roles',
    category: 'talent',
    description:
      'The company has active job postings for paid media, paid social, demand generation, growth marketing, performance marketing, or LinkedIn Ads roles.',
    look_for:
      'Check LinkedIn Jobs, Greenhouse (careers.company.com or boards.greenhouse.io/company), Lever (jobs.lever.co/company), Indeed, and the company careers page. Search for job titles containing: "Paid Media", "Paid Social", "Demand Generation", "Growth Marketing", "Performance Marketing", "LinkedIn Ads", "Growth Marketer". Confirm listings are active (not closed/filled).',
    recency: 'last 60 days',
  },
  {
    signal_type: 'content_marketing_push',
    signal_name: 'Webinar / Whitepaper / Gated Content Promotion',
    category: 'product',
    description:
      'The company is actively promoting webinars, whitepapers, eBooks, guides, or other gated content — indicating a content marketing push.',
    look_for:
      'Check company LinkedIn page posts, company blog/resources page, LinkedIn Events section, and marketing team member posts. Look for phrases: "Register now", "Join our webinar", "Download the guide", "Free eBook", "Whitepaper", "Live event", "Gated content", "Free resource". Check for external landing page links on LinkedIn posts. Confirm within 90 days.',
    recency: 'last 90 days',
  },
  {
    signal_type: 'sales_hiring',
    signal_name: 'Sales Team Expansion — SDR / AE / BDR Hiring',
    category: 'talent',
    description:
      'The company has 2 or more active job postings for SDR, BDR, or Account Executive roles, or has posted announcements about growing their sales team.',
    look_for:
      'Check LinkedIn Jobs, Greenhouse (boards.greenhouse.io/company), Lever (jobs.lever.co/company), and Indeed. Search for roles containing: "SDR", "BDR", "Account Executive", "Sales Development Representative", "Business Development Representative". Also check company LinkedIn posts for phrases like "We\'re hiring SDRs", "Welcome our new Account Executive", "Sales team growing", "Expanding our sales team". Flag if 2+ active roles found simultaneously.',
    recency: 'last 60 days',
  },
  {
    signal_type: 'product_launch',
    signal_name: 'New Product Launch or Market Expansion',
    category: 'product',
    description:
      'The company announced a new product, major feature release, or expansion into a new market or geography.',
    look_for:
      'Check company LinkedIn page posts, company blog/news page, press releases (PR Newswire, Business Wire), and Product Hunt. Look for phrases: "Launching", "Now live", "Introducing", "Expanding into", "New market", "New feature release", "Now available". Confirm within 90 days.',
    recency: 'last 90 days',
  },
  {
    signal_type: 'team_linkedin_content',
    signal_name: 'Team Members Posting Content Regularly on LinkedIn',
    category: 'growth',
    description:
      'Founders, executives, or team members are actively and regularly creating original content on LinkedIn — not just resharing company posts, but personal thought leadership, insights, or commentary posted at least weekly.',
    look_for:
      'Search Google for: site:linkedin.com/posts "[company name]" to find indexed LinkedIn posts. Also search: "[founder name] linkedin" and "[CEO name] linkedin posts". Look for evidence of multiple recent posts (3+ posts visible in search results from the last 30 days) from the same person. Focus on the founder, CEO, or any named executive. Flag as found if you can confirm at least one team member is posting original content on LinkedIn at least weekly. Note the most active person and approximate posting frequency.',
    recency: 'last 30 days',
  },
];

/** Map from signal_type → template for O(1) lookup */
const TEMPLATE_MAP = new Map(SIGNAL_TEMPLATES.map((t) => [t.signal_type, t]));

/**
 * Enrich a normalised signals array with template metadata.
 * Signals not in the template map are returned unchanged.
 *
 * @param {{ signal_type: string, signal_name: string }[]} signals
 * @returns {{ signal_type: string, signal_name: string, description?: string, look_for?: string, recency?: string }[]}
 */
function enrichSignalsWithTemplates(signals) {
  return signals.map((s) => {
    const tpl = TEMPLATE_MAP.get(s.signal_type);
    if (!tpl) return s;
    return {
      ...s,
      signal_name: s.signal_name !== s.signal_type ? s.signal_name : tpl.signal_name,
      description: tpl.description,
      look_for: tpl.look_for,
      recency: tpl.recency,
      category: tpl.category,
    };
  });
}

/**
 * Get all templates, optionally filtered by category.
 * @param {string} [category]
 * @returns {object[]}
 */
function getTemplates(category) {
  if (!category) return SIGNAL_TEMPLATES;
  return SIGNAL_TEMPLATES.filter((t) => t.category === category);
}

/** Unique list of available categories */
const CATEGORIES = [...new Set(SIGNAL_TEMPLATES.map((t) => t.category))];

module.exports = { SIGNAL_TEMPLATES, TEMPLATE_MAP, CATEGORIES, enrichSignalsWithTemplates, getTemplates };
