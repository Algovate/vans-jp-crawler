/**
 * Main crawler orchestrator.
 *
 * Two modes:
 *   1. Full crawl — discovers categories, lists all products, fetches details
 *   2. Incremental crawl — only fetches listings, compares with saved data,
 *      then fetches details only for new/changed products
 */

import { discoverAllCategories } from './api/category.js';
import { fetchAllCategoryProducts, fetchListingPage } from './api/listing.js';
import { fetchProductDetail, fetchManyProductDetails } from './api/product.js';
import {
  loadProducts,
  saveProducts,
  saveCategories,
  loadCategories,
  loadState,
  saveState,
  computeDiff,
  saveChanges,
} from './storage/json.js';

/**
 * Run a full crawl of all products across all categories.
 *
 * Steps:
 *   1. Discover all category IDs
 *   2. Enumerate products in each category (listing pages)
 *   3. Deduplicate products across categories
 *   4. Fetch full details for each product
 *   5. Save results and compute diff from previous data
 *
 * @param {object} [options]
 * @param {string} [options.category]     Crawl only this category slug
 * @param {boolean} [options.listOnly]    Only fetch listings, skip details
 * @param {number} [options.limit]        Max products to detail-fetch (for testing)
 */
export async function fullCrawl(options = {}) {
  const startTime = Date.now();
  console.log('\n🚀 Starting full crawl...\n');

  // --- Phase 0: Load previous data for diffing ---
  const previousProducts = loadProducts();
  console.log(`  📦 ${previousProducts.size} products in previous database\n`);

  // --- Phase 1: Discover categories ---
  console.log('📂 Phase 1: Discovering categories...');
  let categories;

  if (options.category) {
    // Single category mode
    const saved = loadCategories();
    const match = saved.find((c) => c.slug === options.category);
    if (match) {
      categories = [match];
      console.log(`  Using cached category: ${match.name} (${match.id})`);
    } else {
      categories = await discoverAllCategories();
      const found = categories.find((c) => c.slug === options.category);
      if (found) {
        categories = [found];
      } else {
        console.error(`  ✗ Category "${options.category}" not found`);
        return;
      }
    }
  } else {
    categories = await discoverAllCategories();
  }

  saveCategories(categories);
  console.log(`  ✓ ${categories.length} categories discovered\n`);

  // --- Phase 2: Enumerate all products via listing pages ---
  console.log('📋 Phase 2: Fetching product listings...');
  const allProducts = new Map(); // pid → listing data

  for (const cat of categories) {
    console.log(`\n  📁 ${cat.name} (${cat.id})`);

    const products = await fetchAllCategoryProducts(
      cat.id,
      cat.path,
      (pageProducts, pageNum, total) => {
        const newCount = pageProducts.filter((p) => !allProducts.has(p.pid)).length;
        console.log(
          `     page ${pageNum}: ${pageProducts.length} items ` +
          `(${newCount} new) ${total ? `[${allProducts.size}/${total} total]` : ''}`
        );
      }
    );

    // Merge into global map with category info
    for (const p of products) {
      if (p.pid) {
        const existing = allProducts.get(p.pid);
        if (existing) {
          // Add category to existing product
          if (!existing.categories) existing.categories = [];
          if (!existing.categories.includes(cat.name)) {
            existing.categories.push(cat.name);
          }
        } else {
          allProducts.set(p.pid, {
            ...p,
            categories: [cat.name],
          });
        }
      }
    }
  }

  console.log(`\n  ✓ ${allProducts.size} unique products found across all categories\n`);

  if (options.listOnly) {
    // Save listing-only data
    saveProducts(allProducts);
    saveState({
      lastCrawl: new Date().toISOString(),
      mode: 'list-only',
      productCount: allProducts.size,
      durationMs: Date.now() - startTime,
    });
    console.log('\n✅ List-only crawl complete!');
    return;
  }

  // --- Phase 3: Fetch full product details ---
  console.log('🔍 Phase 3: Fetching product details...');

  let productsToFetch = Array.from(allProducts.values()).filter((p) => p.url);

  if (options.limit) {
    productsToFetch = productsToFetch.slice(0, options.limit);
    console.log(`  ⚠ Limited to ${options.limit} products (testing mode)`);
  }

  const detailedProducts = new Map();
  const total = productsToFetch.length;

  const details = await fetchManyProductDetails(
    productsToFetch,
    (completed, total, product) => {
      if (completed % 10 === 0 || completed === total) {
        const pct = ((completed / total) * 100).toFixed(1);
        console.log(`  ${completed}/${total} (${pct}%) ${product?.name || ''}`);
      }
    }
  );

  // Merge listing data with detail data
  for (let i = 0; i < productsToFetch.length; i++) {
    const listing = productsToFetch[i];
    const detail = details[i];
    const merged = {
      ...listing,
      ...detail,
      categories: listing.categories, // preserve from listing
    };
    detailedProducts.set(merged.pid, merged);
  }

  // --- Phase 4: Save and diff ---
  console.log('\n💾 Phase 4: Saving results...');
  saveProducts(detailedProducts);

  // Compute diff
  if (previousProducts.size > 0) {
    const diff = computeDiff(previousProducts, detailedProducts);
    console.log(`\n📊 Changes detected:`);
    console.log(`   ＋ ${diff.added.length} new products`);
    console.log(`   ⟳ ${diff.updated.length} updated products`);
    console.log(`   − ${diff.removed.length} removed products`);

    if (diff.added.length + diff.updated.length + diff.removed.length > 0) {
      saveChanges(diff);
    }
  }

  // Save crawl state
  saveState({
    lastCrawl: new Date().toISOString(),
    mode: 'full',
    productCount: detailedProducts.size,
    categoryCount: categories.length,
    durationMs: Date.now() - startTime,
  });

  const duration = ((Date.now() - startTime) / 1000 / 60).toFixed(1);
  console.log(`\n✅ Full crawl complete! ${detailedProducts.size} products in ${duration} min`);
}

/**
 * Run an incremental crawl.
 *
 * Only fetches listing pages to detect changes, then fetches details
 * only for new or changed products. Much faster than full crawl.
 *
 * @param {object} [options]
 * @param {string} [options.category]   Only check specific category
 */
export async function incrementalCrawl(options = {}) {
  const startTime = Date.now();
  console.log('\n🔄 Starting incremental crawl...\n');

  // Load previous data
  const previousProducts = loadProducts();
  if (previousProducts.size === 0) {
    console.log('  ⚠ No previous data found. Running full crawl instead.');
    return fullCrawl(options);
  }
  console.log(`  📦 ${previousProducts.size} products in database`);

  // Load categories
  let categories = loadCategories();
  if (categories.length === 0) {
    console.log('  🔍 No cached categories, discovering...');
    categories = await discoverAllCategories();
    saveCategories(categories);
  }

  if (options.category) {
    categories = categories.filter((c) => c.slug === options.category);
  }

  // Fetch all current listings
  console.log('\n📋 Fetching current listings...');
  const currentListings = new Map();

  for (const cat of categories) {
    console.log(`  📁 ${cat.name}`);
    const products = await fetchAllCategoryProducts(
      cat.id,
      cat.path,
      (pageProducts, pageNum) => {
        process.stdout.write(`     page ${pageNum} (${pageProducts.length} items)\r`);
      }
    );
    console.log('');

    for (const p of products) {
      if (p.pid && !currentListings.has(p.pid)) {
        currentListings.set(p.pid, {
          ...p,
          categories: [cat.name],
        });
      }
    }
  }

  console.log(`  ✓ ${currentListings.size} products in current listings`);

  // Find new and potentially changed products
  const newPids = [];
  const changedPids = [];

  for (const [pid, listing] of currentListings) {
    const previous = previousProducts.get(pid);
    if (!previous) {
      newPids.push(pid);
    } else if (
      listing.priceNumeric !== previous.price ||
      listing.onSale !== previous.onSale
    ) {
      changedPids.push(pid);
    }
  }

  const removedPids = [];
  for (const pid of previousProducts.keys()) {
    if (!currentListings.has(pid)) {
      removedPids.push(pid);
    }
  }

  console.log(`\n📊 Quick diff:`);
  console.log(`   ＋ ${newPids.length} new products`);
  console.log(`   ⟳ ${changedPids.length} price-changed products`);
  console.log(`   − ${removedPids.length} removed products`);

  // Fetch details only for new/changed products
  const toFetch = [...newPids, ...changedPids];

  if (toFetch.length > 0) {
    console.log(`\n🔍 Fetching details for ${toFetch.length} products...`);

    const productsToFetch = toFetch
      .map((pid) => currentListings.get(pid))
      .filter((p) => p.url);

    const details = await fetchManyProductDetails(
      productsToFetch,
      (completed, total, product) => {
        if (completed % 5 === 0 || completed === total) {
          console.log(`  ${completed}/${total} ${product?.name || ''}`);
        }
      }
    );

    // Merge new details into existing database
    const updatedProducts = new Map(previousProducts);

    for (let i = 0; i < productsToFetch.length; i++) {
      const listing = productsToFetch[i];
      const detail = details[i];
      const merged = { ...listing, ...detail, categories: listing.categories };
      updatedProducts.set(merged.pid, merged);
    }

    // Remove products that are no longer listed
    for (const pid of removedPids) {
      updatedProducts.delete(pid);
    }

    // Save
    const diff = computeDiff(previousProducts, updatedProducts);
    saveProducts(updatedProducts);
    saveChanges(diff);

    saveState({
      lastCrawl: new Date().toISOString(),
      mode: 'incremental',
      productCount: updatedProducts.size,
      newProducts: newPids.length,
      updatedProducts: changedPids.length,
      removedProducts: removedPids.length,
      durationMs: Date.now() - startTime,
    });
  } else {
    console.log('\n  ✓ No changes detected');

    // Still remove if needed
    if (removedPids.length > 0) {
      const updatedProducts = new Map(previousProducts);
      for (const pid of removedPids) {
        updatedProducts.delete(pid);
      }
      saveProducts(updatedProducts);
    }

    saveState({
      lastCrawl: new Date().toISOString(),
      mode: 'incremental',
      productCount: previousProducts.size - removedPids.length,
      noChanges: true,
      durationMs: Date.now() - startTime,
    });
  }

  const duration = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n✅ Incremental crawl complete in ${duration}s`);
}
