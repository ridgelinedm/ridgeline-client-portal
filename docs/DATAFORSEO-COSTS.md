# DataForSEO: estimated cost per client

Prices from dataforseo.com's pricing pages, checked 2026-12-11. Standard queue (task_post/task_get), which is what the scheduled jobs will use.

## Unit prices

| What | Billed per | Standard queue |
|---|---|---|
| Google Maps search (grid point, local pack) | 1 request, up to 100 results | $0.0006 |
| Google organic search, top 10 | 1 request | $0.0006 |
| Google organic search, top 100 | 1 request (billed per 10 results) | $0.006 |
| Business Profile info (GBP audit) | 1 profile | $0.0015 |
| Google reviews | 10 reviews returned | $0.00075 |
| Page fetch (citations) | 1 page | $0.00015 |

Account: $50 minimum top-up (not a subscription), no monthly minimum, $1 trial credit. A live "scan now" costs about 3.3× the queue price.

## Per client, per month

| Module | Assumption | Cost |
|---|---|---|
| Local grid, standard | 7×7 grid, 5 keywords, weekly | $0.64 |
| Local grid, lean | 5×5 grid, 3 keywords, every 2 weeks | $0.10 |
| Rank tracking | 20 keywords weekly, organic top 100 + Maps | $0.57 |
| GBP audit | client + 3 competitors, monthly | $0.01 |
| Reviews | client + 3 competitors, weekly, ~20 new each | $0.03 |
| Citations | 50 directories, monthly | $0.04 |
| **Total, standard grid** | | **about $1.28** |
| **Total, lean grid** | | **about $0.74** |

Three clients on the standard setup come to about $3.85 a month, so one $50 top-up lasts roughly a year. Tracking only the organic top 10 (instead of top 100) drops the standard total to about $0.81 per client. A 9×9 grid adds about $0.41 per client over 7×7.

One-time: pulling ~200 existing reviews for each of the 4 businesses costs about $0.06 per client.

Prices can change; the usage table planned for Phase 2 (`dataforseo_usage`) will record the actual cost of every task.
