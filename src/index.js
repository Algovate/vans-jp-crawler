#!/usr/bin/env node

/**
 * Vans Japan Product Crawler — CLI Entry Point
 *
 * Usage:
 *   node src/index.js crawl [--full] [--category=shoes] [--list-only] [--limit=10]
 *   node src/index.js diff
 *   node src/index.js status
 *   node src/index.js categories
 *
 * Commands:
 *   crawl       Run a crawl (incremental by default, --full for full)
 *   diff        Show changes from last crawl
 *   status      Show crawl state & statistics
 *   categories  List discovered categories
 */

import { fullCrawl, incrementalCrawl } from './crawler.js';
import { loadState, loadProducts, loadCategories, loadJson } from './storage/json.js';
import { STORAGE } from './config.js';

const args = process.argv.slice(2);
const command = args[0] || 'help';

// Parse flags
const flags = {};
for (const arg of args.slice(1)) {
  if (arg.startsWith('--')) {
    const [key, val] = arg.slice(2).split('=');
    flags[key] = val || true;
  }
}

async function main() {
  console.log('╔══════════════════════════════════════════╗');
  console.log('║   🛹  Vans Japan Product Crawler  🛹     ║');
  console.log('║       https://www.vans.co.jp/            ║');
  console.log('╚══════════════════════════════════════════╝');

  switch (command) {
    case 'crawl': {
      const options = {
        category: flags.category || null,
        listOnly: flags['list-only'] || false,
        limit: flags.limit ? parseInt(flags.limit, 10) : null,
      };

      if (flags.full) {
        await fullCrawl(options);
      } else {
        await incrementalCrawl(options);
      }
      break;
    }

    case 'diff': {
      const changes = loadJson(STORAGE.changesFile);
      if (!changes || changes.length === 0) {
        console.log('\n  No change history found.');
        break;
      }

      const latest = changes[0];
      console.log(`\n📊 Latest changes (${latest.timestamp}):`);
      console.log(`   ＋ ${latest.summary.added} new`);
      console.log(`   ⟳ ${latest.summary.updated} updated`);
      console.log(`   − ${latest.summary.removed} removed`);

      if (latest.details.added.length > 0) {
        console.log('\n  New products:');
        for (const p of latest.details.added.slice(0, 10)) {
          console.log(`    • ${p.name || p.pid} — ¥${p.price || '?'}`);
        }
        if (latest.details.added.length > 10) {
          console.log(`    ... and ${latest.details.added.length - 10} more`);
        }
      }

      if (latest.details.updated.length > 0) {
        console.log('\n  Updated products:');
        for (const u of latest.details.updated.slice(0, 10)) {
          console.log(`    • ${u.name || u.pid}:`);
          for (const c of u.changes) {
            if (c.field === 'size_availability') {
              console.log(`      size ${c.size}: ${c.from ? '✓' : '✗'} → ${c.to ? '✓' : '✗'}`);
            } else {
              console.log(`      ${c.field}: ${c.from} → ${c.to}`);
            }
          }
        }
      }

      if (latest.details.removed.length > 0) {
        console.log('\n  Removed products:');
        for (const p of latest.details.removed.slice(0, 10)) {
          console.log(`    • ${p.name || p.pid}`);
        }
      }
      break;
    }

    case 'status': {
      const state = loadState();
      const products = loadProducts();
      const categories = loadCategories();

      console.log('\n📊 Crawler Status:');
      console.log(`   Products in database: ${products.size}`);
      console.log(`   Categories tracked:   ${categories.length}`);

      if (state.lastCrawl) {
        console.log(`   Last crawl:           ${state.lastCrawl}`);
        console.log(`   Crawl mode:           ${state.mode}`);
        if (state.durationMs) {
          console.log(`   Duration:             ${(state.durationMs / 1000).toFixed(1)}s`);
        }
      } else {
        console.log('   No previous crawl found.');
      }

      // Price stats
      if (products.size > 0) {
        const prices = Array.from(products.values())
          .map((p) => p.price || p.priceNumeric)
          .filter((p) => typeof p === 'number');

        if (prices.length > 0) {
          const avg = prices.reduce((a, b) => a + b, 0) / prices.length;
          const min = Math.min(...prices);
          const max = Math.max(...prices);
          const onSale = Array.from(products.values()).filter((p) => p.onSale).length;

          console.log(`\n   Price stats:`);
          console.log(`     Average:  ¥${Math.round(avg).toLocaleString()}`);
          console.log(`     Min:      ¥${min.toLocaleString()}`);
          console.log(`     Max:      ¥${max.toLocaleString()}`);
          console.log(`     On sale:  ${onSale}`);
        }
      }
      break;
    }

    case 'categories': {
      const categories = loadCategories();
      if (categories.length === 0) {
        console.log('\n  No categories discovered yet. Run a crawl first.');
        break;
      }
      console.log(`\n📂 ${categories.length} Categories:\n`);
      for (const cat of categories) {
        console.log(`  ${cat.name.padEnd(20)} ${cat.id.padEnd(30)} ${cat.path}`);
      }
      break;
    }

    case 'help':
    default:
      console.log(`
Usage:
  node src/index.js <command> [options]

Commands:
  crawl          Run a crawl (incremental by default)
    --full         Run a full crawl (re-fetch everything)
    --category=X   Crawl only category with slug X (e.g. shoes, apparel)
    --list-only    Only fetch listings, skip product details
    --limit=N      Limit product detail fetches to N (for testing)

  diff           Show changes from last crawl
  status         Show crawler status & statistics
  categories     List discovered categories
  help           Show this help message

Examples:
  node src/index.js crawl --full                    # Full crawl of entire site
  node src/index.js crawl                           # Incremental crawl (fast)
  node src/index.js crawl --full --category=shoes   # Full crawl, shoes only
  node src/index.js crawl --full --limit=5          # Full crawl, 5 products (test)
  node src/index.js crawl --list-only               # List products without details
  node src/index.js diff                            # View latest changes
  node src/index.js status                          # View database stats
`);
      break;
  }
}

main().catch((err) => {
  console.error('\n❌ Fatal error:', err);
  process.exit(1);
});
