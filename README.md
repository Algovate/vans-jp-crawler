# 🛹 Vans Japan Product Crawler

A production-grade product crawler for [Vans Japan](https://www.vans.co.jp) (vans.co.jp) that collects comprehensive product data including metadata, pricing, size availability, and color variants.

Built on top of the Salesforce Commerce Cloud (SFCC / Demandware) APIs powering the Vans Japan storefront.

## Features

- **Two-stage crawling** — listing pages → product detail pages
- **Full & incremental modes** — full-site crawl or fast diff-based updates
- **Differential change tracking** — detects new, updated, and removed products
- **Rate limiting** — randomized delays, concurrency control, exponential backoff
- **Category-aware** — auto-discovers SFCC category IDs from the live site
- **Rich product data** — name, price, sale status, sizes, colors, images, descriptions

## Quick Start

```bash
# Install dependencies
npm install

# Run a full crawl (fetches all categories + product details)
npm run crawl:full

# Run an incremental crawl (only fetches changes since last crawl)
npm run crawl

# View what changed in the last crawl
npm run diff
```

## CLI Reference

```
node src/index.js <command> [options]
```

### Commands

| Command      | Description                            |
| ------------ | -------------------------------------- |
| `crawl`      | Run an incremental crawl (default)     |
| `diff`       | Show changes from the last crawl       |
| `status`     | Show crawler status & statistics       |
| `categories` | List all discovered categories         |
| `help`       | Show help message                      |

### Crawl Options

| Flag               | Description                                      |
| ------------------ | ------------------------------------------------ |
| `--full`           | Run a full crawl (re-fetch everything)            |
| `--category=<slug>`| Crawl only a specific category (e.g. `shoes`)    |
| `--list-only`      | Fetch listings only, skip product detail pages    |
| `--limit=<N>`      | Limit product detail fetches to N (for testing)   |

### Examples

```bash
# Full crawl of entire site
node src/index.js crawl --full

# Incremental crawl (fast — only fetches changes)
node src/index.js crawl

# Full crawl, shoes category only
node src/index.js crawl --full --category=shoes

# Test run — full crawl limited to 5 product details
node src/index.js crawl --full --limit=5

# Fetch product listings without detail pages
node src/index.js crawl --list-only

# View changes from the latest crawl
node src/index.js diff

# Show database stats and price summary
node src/index.js status
```

## Data Output

All crawled data is stored as JSON in the `data/` directory:

```
data/
├── products.json       # All products (pid → product object)
├── categories.json     # Discovered category tree with SFCC IDs
├── crawl-state.json    # Last crawl metadata (timestamp, mode, duration)
└── changes.json        # Change history from incremental crawls
```

### Product Schema

Each product entry contains:

```jsonc
{
  "pid": "VN000EE3BLK",
  "name": "オーセンティック",
  "url": "/shoes/authentic/VN000EE3BLK.html",
  "price": 7700,
  "originalPrice": 7700,
  "onSale": false,
  "categories": ["シューズ", "クラシックス"],
  "colors": [{ "name": "Black", "swatch": "..." }],
  "sizes": [{ "size": "22.0cm", "available": true }, ...],
  "images": ["https://img.vans.com/image/upload/..."],
  "description": "..."
}
```

## Project Structure

```
src/
├── index.js            # CLI entry point & command router
├── config.js           # Site config, endpoints, categories, rate limits
├── crawler.js          # Crawl orchestrator (full & incremental modes)
├── api/
│   ├── client.js       # HTTP client with retry, rate limiting, backoff
│   ├── category.js     # Category discovery (auto-resolves SFCC cgids)
│   ├── listing.js      # Product listing page fetcher (paginated)
│   └── product.js      # Product detail page fetcher
├── parser/
│   ├── listing.js      # HTML parser for listing/grid pages
│   └── product.js      # HTML parser for product detail pages
└── storage/
    └── json.js         # JSON persistence, diff computation
```

## Categories Covered

| Category       | Slug          |
| -------------- | ------------- |
| 新着商品       | `new_arrival` |
| シューズ       | `shoes`       |
| ウェア         | `apparel`     |
| アクセサリー   | `accessories` |
| セール         | `sale_all`    |

Each top-level category includes subcategories (e.g. `shoes/old-skool`, `apparel/men`).

## Configuration

Key settings in `src/config.js`:

| Setting             | Default | Description                          |
| ------------------- | ------- | ------------------------------------ |
| `REQUEST.delayMs`   | 1500    | Base delay between requests (±30%)   |
| `REQUEST.concurrency`| 2      | Max concurrent HTTP requests         |
| `REQUEST.maxRetries`| 3       | Retry count on failure               |
| `REQUEST.timeoutMs` | 30000   | Request timeout                      |
| `REQUEST.pageSize`  | 48      | Products per listing page            |

## Dependencies

- [cheerio](https://github.com/cheeriojs/cheerio) — HTML parsing (jQuery-like API for Node.js)

## License

Private — internal use only.
