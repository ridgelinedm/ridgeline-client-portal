# Citation tracker: research spike

Status: research only, nothing built. Written 2026-12-23 to scope a replacement for BrightLocal's Citation Tracker inside the Client Hub. Items marked **(unverified)** need a check before they drive a build decision.

## Summary

- The proposed approach (curated directory list, targeted SERP query per directory, fetch the listing, compare NAP, store monthly) is workable, and the paid-data cost is small: roughly $0.10 to $0.40 per client per monthly run.
- One pricing detail changes the query design. DataForSEO charges **5x the base price for each advanced operator**, and `site:` is one of them, so a `site:` query costs about $0.006 for the first page instead of $0.0012 ([pricing](https://dataforseo.com/pricing/serp/google-organic-serp-api)). Broad discovery queries without operators, at depth 100, find many directories in one task and cost less.
- The hard part is fetching listing pages. In a probe on 2026-12-23, about 40% of candidate directories returned 403 bot walls (Cloudflare or DataDome), including Yelp, Yellow Pages, Manta, Angi, ClassPass, and Thomasnet. Yelp, Facebook, and MapQuest also forbid automated access in robots.txt or their terms. For those, the tool should read NAP from the SERP snippet and label the result as lower confidence.
- After the first run, the tracker should save the listing URL it found for each directory, so later months re-check known URLs and only run discovery searches where no listing is pinned yet.

## 1. Which directories matter in the US

### How the ecosystem fits together

The US now has three or four core data aggregators: **Data Axle** (formerly Infogroup), **Neustar Localeze** (owned by TransUnion), and **Foursquare** (which absorbed Factual in 2020). Acxiom left the market at the end of 2019 ([Ahrefs](https://ahrefs.com/blog/pt/local-citations)). BrightLocal counts five US aggregators ([BrightLocal](https://www.brightlocal.com/learn/local-seo/citations/data-aggregators/)), and Whitespark's ecosystem map treats Foursquare, Dun & Bradstreet, and CityGrid as secondary providers ([Whitespark](https://whitespark.ca/local-search-ecosystem/)). Sources disagree on the exact count. In practice, Data Axle feeds Yellow Pages, Superpages, and many regional directories ([DirJournal, 2026](https://www.dirjournal.com/blogs/citation-building-tips-local-seo-2026)), so a wrong address there resurfaces downstream until it is fixed at the source.

Aggregators don't publish searchable public listing pages, so the SERP method can't check them. Foursquare is the exception, since it has public venue pages. Data Axle and Localeze should stay on the list as manual to-do items ("confirm the record at Express Update / Localeze"), with no automated check.

Whitespark's 2026 Local Search Ranking Factors survey places prominence on key industry-relevant domains third among citation factors ([Whitespark](https://whitespark.ca/local-search-ecosystem/)). Niche directories deserve a place on the list even when their domain authority is modest. Most "top citation sites" lists come from vendors who sell citation building, so treat their rankings as directional.

### Probe method

On 2026-12-23 I made one unauthenticated `curl` request per site from a single machine, using a desktop Chrome user agent and `Accept-Language: en-US`, mostly against the homepage, and I read robots.txt for a few key sites. A 200 response here does not prove that listing pages render NAP without JavaScript, and DataForSEO's IP pools may get different results. Treat the "Probe" column as a starting hypothesis to re-test through the API.

### Proposed curated list (45)

Tiers: **1** = core, check every month for every client; **2** = general directories worth keeping consistent; **3** = low value, check only when discovery finds them; **N** = niche, enabled per client category; **A** = aggregator, manual to-do only.

| # | Directory | Domain | Tier | Probe | Notes |
|---|---|---|---|---|---|
| 1 | Data Axle | expressupdate.com | A | n/a | Feeds YP and Superpages. Manual check. |
| 2 | Neustar Localeze | neustarlocaleze.biz | A | n/a | Manual check (domain unverified). |
| 3 | Dun & Bradstreet | dnb.com | A | 403 | Matters for B2B. Manual check. |
| 4 | Foursquare | foursquare.com | 1 | 200 | Venue pages allowed by robots.txt. |
| 5 | Google Business Profile | google.com/maps | 1 | n/a | Already covered by the GBP and Local work. Keep it outside this tool. |
| 6 | Apple Business Connect | maps.apple.com | 1 | not probed | Place pages are JS-heavy (unverified). Probably snippet-only or manual. |
| 7 | Bing Places | bing.com/maps | 1 | not probed | No clean listing URLs. Use Bing search or a manual check. |
| 8 | Yelp | yelp.com | 1 | 403 | robots.txt has `User-Agent: *` / `Disallow: /`, and the ToS bans scraping. Snippet only. |
| 9 | Facebook | facebook.com | 1 | 400 | Meta's robots.txt bans automated collection without written permission. Snippet or manual. |
| 10 | Better Business Bureau | bbb.org | 1 | 301 | robots.txt allows profile pages. Good fetch candidate. |
| 11 | Yellow Pages | yellowpages.com | 1 | 403 | Cloudflare challenge. Snippet only. Thryv-owned. |
| 12 | Nextdoor | nextdoor.com | 1 | 200 | Business pages may need login (unverified). |
| 13 | MapQuest | mapquest.com | 1 | 404 | robots.txt disallows every crawler not on its allow-list. Snippet only. |
| 14 | LinkedIn | linkedin.com | 1 | not probed | Company pages hit a login wall. Snippet only. |
| 15 | Instagram | instagram.com | 2 | not probed | Bio holds NAP at most. Snippet only. |
| 16 | Manta | manta.com | 2 | 403 | Bot wall. Snippet only. |
| 17 | Superpages | superpages.com | 2 | 403 | Same Thryv data as YP. |
| 18 | DexKnows | dexknows.com | 2 | 403 | Same Thryv data as YP. |
| 19 | Hotfrog | hotfrog.com | 2 | 200 | Fetch candidate. |
| 20 | MerchantCircle | merchantcircle.com | 2 | 200 | Fetch candidate. |
| 21 | ChamberofCommerce.com | chamberofcommerce.com | 2 | 200 | Fetch candidate. |
| 22 | Citysearch | citysearch.com | 2 | 200 | CityGrid network. |
| 23 | Local.com | local.com | 2 | 200 | Fetch candidate. |
| 24 | Yellowbook | yellowbook.com | 2 | 200 | Fetch candidate. |
| 25 | Brownbook | brownbook.net | 2 | 200 | Fetch candidate. |
| 26 | EZlocal | ezlocal.com | 2 | 301 | Follow redirect. |
| 27 | ShowMeLocal | showmelocal.com | 2 | 302 | Follow redirect. |
| 28 | Alignable | alignable.com | 2 | 200 | Profiles may need login (unverified). |
| 29 | Trustpilot | trustpilot.com | 2 | 403 | Rarely shows a full address. |
| 30 | Angi | angi.com | 2 | 403 | More relevant to home services than these clients. |
| 31 | Cylex | cylex.us.com | 3 | 403 | |
| 32 | n49 | n49.com | 3 | 200 | |
| 33 | Bizapedia | bizapedia.com | 3 | 200 | Shows state filing data. The registered-agent address differs from the storefront by design, so never score it as wrong. |
| 34 | Judy's Book | judysbook.com | 3 | 200 | |
| 35 | 2FindLocal | 2findlocal.com | 3 | 200 | |
| 36 | Cybo | cybo.com | 3 | 403 | |
| 37 | Opendi | opendi.us | 3 | 403 | |
| 38 | Greenville Chamber | greenvillechamber.org | N (local) | not probed | Member directory, if the client is a member. |
| 39 | ClassPass | classpass.com | N (fitness) | 403 | Bot wall. Snippet only. |
| 40 | Mindbody | mindbodyonline.com | N (fitness) | 200 | The explore pages probably need JS (unverified). |
| 41 | Wellhub (Gympass) | wellhub.com | N (fitness) | not probed | Only if the studio partners with it. |
| 42 | Thomasnet | thomasnet.com | N (industrial) | 403 | DataDome captcha. Snippet only. |
| 43 | GlobalSpec | globalspec.com | N (industrial) | 403 | Snippet only. |
| 44 | MacRae's Blue Book | macraesbluebook.com | N (industrial) | 200 | Fetch candidate. |
| 45 | Kompass / ZoomInfo | us.kompass.com, zoominfo.com | N (B2B) | 403 / 200 | ZoomInfo company pages are partly gated. |

HERE, TomTom, and Waze matter for navigation data, but none has public listing pages to check. Treat them like aggregators: confirm them by hand once a year.

## 2. Fetching listing pages

### DataForSEO On-Page API

Per the [On-Page pricing page](https://dataforseo.com/pricing/on-page/onpage-api):

| Endpoint / option | Cost per page |
|---|---|
| `on_page/instant_pages` | $0.00015 |
| `on_page/content_parsing/live` | $0.00015 |
| `enable_javascript` | about $0.0015 total (price given for crawl mode; instant-mode price unverified) |
| `enable_browser_rendering` | about $0.0051 total |

What each endpoint returns:

- **instant_pages** returns page meta (title, description, canonical) and on-page checks, but it does **not** return microdata inline. You can set `store_raw_html: true` and read the HTML from the Raw HTML endpoint (whether that call is billed is unverified), or validate micromarkup and call the Microdata endpoint ([docs](https://docs.dataforseo.com/v3/on_page/instant_pages/)).
- **content_parsing/live** returns header and primary/secondary content blocks, tables, an optional Markdown view (`markdown_view`), and a `contacts` object with `telephones` and `emails`. It has **no postal address field**, so the address has to come from the text or from JSON-LD ([docs](https://docs.dataforseo.com/v3/on_page/content_parsing/live/)).
- Both endpoints say that leaving out `accept_language` can get pages refused, returned as `"type":"broken"`. Both also offer `switch_pool` and `ip_pool_for_scan: "us"` for rate limits. The docs make no anti-bot promises, so assume the 403 sites above will fail here too until a test shows otherwise.

### Recommended extraction order

1. **schema.org JSON-LD** (`LocalBusiness` or a subtype, with `name`, `address` as a `PostalAddress`, and `telephone`), parsed from raw HTML. When a page has it, this is the cleanest source. Many directory templates include it for SEO, but which of the 45 do is unverified, and confirming it is the first task of the build.
2. **Microdata or RDFa** carrying the same schema.org properties.
3. **content_parsing**: `contacts.telephones` for the phone, plus a US address regex over `page_as_markdown` (street number, street, city, state, ZIP5).
4. **SERP snippet fallback.** For blocked sites, the organic result title usually holds the business name, and the description often holds the address and phone, especially on Yelp, Yellow Pages, and BBB. Store these results as `evidence = 'snippet'`. Treat a snippet that shows a matching phone as "found." Treat a snippet with missing or truncated fields as "found, NAP unconfirmed," and never mark it correct.

For sites that permit crawling (BBB, Foursquare, Hotfrog, and others), a plain server-side `fetch()` from Vercel would cost nothing. It would still need robots.txt checks, a contact URL in the user agent, and rate limiting. DataForSEO is the more practical default because it handles proxies and the per-page cost is a fraction of a cent.

DataForSEO's Business Data API also has a [Yelp search endpoint](https://docs.dataforseo.com/v3/business_data/yelp/overview/) that returns contact details. Its price is quote-only ([Yelp API page](https://dataforseo.com/apis/business-data-api/yelp-api)), and it might be a cleaner Yelp source than snippets. Ask for a quote before building any Yelp-specific path.

## 3. NAP matching

Store each client's **canonical NAP** plus **previous NAPs** (old addresses, old phones, and former names). A listing that matches a previous NAP is the most common "wrong NAP" case, and storing old values lets the tool label it as a stale listing.

### Normalization

**Phone.** Parse with `libphonenumber-js` to E.164 (`+18645550123`) with US as the default region. A page may show several phones, so take all of them and match if any equals the canonical number or a known alternate (tracking or toll-free). Compare phones exactly after normalization, with no fuzzy matching.

**Business name.** Lowercase it, apply Unicode NFKD, and strip diacritics. Replace `&` and `+` with `and`. Remove punctuation. Drop legal suffixes at the end (`llc`, `l.l.c.`, `inc`, `incorporated`, `co`, `corp`, `company`, `ltd`, `pllc`). Drop a leading `the`. Collapse whitespace. Compare with a token-set similarity (Jaro-Winkler on sorted tokens, or `pg_trgm` `similarity()` in Postgres). Directories often append the category or city ("Acme Fitness – Greenville, SC"), so also test whether all of the canonical name's tokens appear in the listing name.

**Address.** Uppercase it, strip punctuation, and map street suffixes and directionals to the abbreviations in [USPS Publication 28](https://pe.usps.com/text/pub28/welcome.htm) (Appendix C1 for suffixes such as `STREET` to `ST` and `ROAD` to `RD`, C2 for secondary units such as `SUITE` to `STE`, `UNIT`, and `#`, plus `NORTH` to `N` and similar). Split the result into street number, street name, unit, city, state, and ZIP5. Compare the parts separately:

- **Street number and ZIP5** must match exactly. These two act as anchors.
- **Street name** must match after normalization, allowing a small edit distance for typos.
- **Unit:** a missing unit is a minor issue. A different unit counts as wrong.
- **City:** neighboring municipalities and USPS-preferred names (for example Greenville versus Taylors) count as a minor issue.

`libpostal` parses better but needs native bindings that don't suit Vercel functions. Hand-written tables cover the two current clients. Revisit that if parsing errors pile up.

### Classification

First, decide whether the listing is the client's business at all, using three identity signals:

- **P**: the phone equals a canonical or known number.
- **A**: the street number and ZIP5 match a canonical or previous address.
- **N**: name similarity is at least 0.85, or all canonical name tokens are present.

| Signals | Result |
|---|---|
| P, A, and N all match on current values | **Found, correct** |
| Two of three match, and some field differs or matches only a *previous* value | **Found, wrong NAP**, with the differing fields listed |
| N only, with a name similarity of at least 0.92 in the same city | **Needs review** (possible stale listing or a different branch) |
| N only and weak, or a different city | **Different business**: discard it and keep searching |
| Nothing usable on the page | **Not found** |

These thresholds are starting guesses. Calibrate them on the first month's results against the BrightLocal export before trusting them. Every "needs review" row should carry an admin override (this is the client / this is not the client), and the override should persist for that URL.

## 4. Pitfalls

- **False positives from search.** A `site:` query for a business name often returns category or "best of" pages ("Top 10 gyms in Greenville") that mention the client without being its listing. Each directory needs a listing-URL pattern (for example `yelp.com/biz/`, `bbb.org/us/sc/.../profile/`, or `yellowpages.com/.../mip/`), and only matching URLs count as candidates.
- **Same-name businesses.** Franchises, national brands, and similarly named companies in other cities will appear. The phone and address anchors handle most of these.
- **Index lag.** Google's index is not a live view of a directory. A deleted listing can still rank, and a new one can take weeks to appear. "Not found" really means "not found in Google's index," and the UI should say so.
- **Duplicates.** One directory can hold two or more listings for the same business, often an old address alongside the current one. The tracker should store every listing per directory and flag duplicates as a to-do item (request a merge or removal), keeping more than one result per directory.
- **Aggregator-fed listings.** Yellow Pages, Superpages, and DexKnows share Thryv data, and Data Axle feeds many smaller sites. When several listings share the same wrong value, the to-do should point at the upstream source.
- **Blocking and terms of service.** Yelp's robots.txt disallows all crawlers and its terms prohibit scraping. Meta's robots.txt prohibits automated collection without written permission. MapQuest allows only search engines and link-preview bots. Fetching these pages through a proxy service would still go against their terms. Reading what Google shows in its own results is a separate act from crawling the site, and the snippet fallback relies on that distinction. (This is my reading, not legal advice.)
- **Bizapedia and similar registry sites** show filing addresses by design. Mark them as "informational" so they never count against the score.
- **SERP location.** Run queries with `location_code` set to the client's metro (or at least the US) and `language_code: en`, so results stay consistent from month to month.

## 5. Cost per client per monthly run

Prices come from DataForSEO's published rates ([organic SERP pricing](https://dataforseo.com/pricing/serp/google-organic-serp-api), [On-Page pricing](https://dataforseo.com/pricing/on-page/onpage-api)), checked 2026-12-23:

- **Organic SERP, standard queue:** $0.0012 for the first 10 results and $0.0006 for each further 10. The first-page price includes the poisoned-results check, which is on by default and adds one page's price unless `resolve_poisoned_results` is set to false.
- **Search operators:** a keyword containing `site:`, `intitle:`, or another advanced operator is billed at 5x the normal price, so a `site:` query costs about **$0.006**.
- **Live mode** costs about 3.3x the standard queue. A monthly job has no reason to pay that, so use the standard queue.
- **Google Maps SERP, standard:** $0.0006 per 100 results. That is relevant to the Local phase, outside this tool.

| Item | Assumption | Unit cost | Monthly |
|---|---|---|---|
| Discovery queries, no operators | 4 queries (name + city, phone, name + street, name + "reviews"), depth 100 | $0.0012 + 9 × $0.0006 = $0.0066 | $0.026 |
| Targeted `site:` queries | about 30 directories not yet pinned or found, depth 10 | $0.0012 × 5 = $0.006 | $0.180 |
| Listing fetches, HTML only | about 30 pages | $0.00015 | $0.005 |
| Listing fetches with JS | about 10 pages | about $0.0015 | $0.015 |
| Retries and slack | +50% | | about $0.11 |
| **Total** | | | **about $0.35** |

Month one costs the most. Once URLs are pinned, later months mostly re-fetch known pages and run `site:` queries only for directories still missing, so the cost should fall to roughly $0.05 to $0.15. If the plan runs exactly as originally proposed (45 `site:` queries plus 45 fetches with JS), the cost is about 45 × $0.006 + 45 × $0.0015 ≈ **$0.34**. Most of the spend is the `site:` multiplier, which is one more reason to favor the broad discovery queries and pinned URLs. At this scale cost doesn't drive the design. Fetch success rate and the time spent on admin review matter more.

Whether the 5x applies to the full $0.0012 first page or only to the $0.0006 base, with the poisoned-check charge added on top, is **unverified**. This estimate uses the higher reading. Setting `resolve_poisoned_results: false` should lower it. Confirm by reading the `cost` field on the first real tasks.

## 6. Recommended build plan

### Schema sketch

```sql
create table citation_directories (
  id text primary key,                 -- 'yelp', 'bbb', 'thomasnet'
  name text not null,
  domain text not null,
  tier text not null,                  -- '1','2','3','niche','aggregator'
  categories text[] default '{}',      -- empty = all; e.g. {'fitness'}
  listing_url_pattern text,            -- regex a candidate URL must match
  fetch_mode text not null,            -- 'fetch','fetch_js','snippet','manual'
  informational boolean default false, -- Bizapedia etc.
  active boolean default true
);

create table citation_listings (       -- one row per known listing URL
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references workspaces on delete cascade,
  directory_id text references citation_directories,
  url text not null,
  pinned boolean default false,        -- admin-confirmed as this client
  is_client boolean,                   -- null = undecided, false = not this business
  first_seen date, last_seen date,
  unique (workspace_id, url)
);

create table citation_checks (         -- one row per listing (or miss) per run
  workspace_id uuid references workspaces on delete cascade,
  run_month date not null,             -- first of month
  directory_id text references citation_directories,
  listing_id uuid references citation_listings,  -- null when not found
  status text not null,                -- 'correct','wrong_nap','needs_review','not_found','error'
  evidence text,                       -- 'jsonld','microdata','parsed','snippet','manual'
  found_name text, found_address text, found_phone text,
  mismatches text[],                   -- {'phone','address_unit','name'}
  cost_usd numeric(10,5),
  checked_at timestamptz default now(),
  primary key (workspace_id, run_month, directory_id, coalesce(listing_id, '00000000-0000-0000-0000-000000000000'))
);
```

The primary key above is a sketch. Postgres doesn't allow an expression in a primary key, so the real migration needs a surrogate key plus a unique index on the expression. Canonical and previous NAPs fit as JSON columns on `workspaces` (or in a small `workspace_nap` table). Follow the existing pattern: RLS on every table, clients read their own workspace's checks, and writes happen only through the service-role client behind `isAgencyAdminRequest()` or the cron secret.

### Job

Vercel Hobby allows each cron job to run once a day (up to 100 jobs per project), and the daily refresh already uses most of its 60-second budget. The citation run should get its own daily cron route, like the local grid job (`/api/cron/local`): once a month, queue that month's checks, and each day spend whatever time budget is left working through the queue, An admin "run now" button can enqueue the same work. Two clients finish within a couple of days.

### UI

- **Admin and client table** at `/[workspace]/local/citations`: directory, tier, status chip (Fern for correct, Rust for wrong NAP, ash for not found), found NAP with the mismatched parts highlighted against canonical, a listing link, evidence type, and the change since last month.
- **Summary**: a score (correct ÷ checked, excluding informational directories), counts by status, and a 12-month trend line.
- **To-do list**, generated from the results: fix wrong NAP (grouped by upstream source when the same error shows up on Thryv sites), claim or create missing Tier 1 listings, merge duplicates, review undecided listings, and the yearly manual aggregator checks.
- **Review queue** for admins only: confirm or reject candidate listings, pin a URL by hand, and override a status.

### Defer

- Automated submission or correction (Data Axle, Localeze, and Foursquare APIs or resellers).
- JS rendering by default. Enable it per directory only where a test shows it's needed.
- Apple, Bing, and GBP checks through their own APIs. GBP belongs to the Local phase.
- Paid Yelp data, until a DataForSEO quote comes back.
- Discovery of directories outside the curated list ("unknown citations"), beyond logging the domains the broad queries surface.
- Review counts and ratings per directory.
- Client-facing editing of canonical NAP. Keep it admin-only at first.

### First steps

1. Sample the 45 directories through `instant_pages` with `store_raw_html` for both clients. Record HTTP status, whether JSON-LD is present, and whether NAP appears without JS, then set `fetch_mode` for each directory.
2. Export the current BrightLocal Citation Tracker results for both clients to use as ground truth.
3. Build the matcher as a pure function with tests drawn from that export, then add the tables, the job, and the UI.
