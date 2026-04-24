/**
 * Listing API — fetches product listings via Search-UpdateGrid.
 *
 * Handles pagination to enumerate ALL products in a category.
 */

import { fetchPage } from './client.js';
import { ENDPOINTS, REQUEST, BASE_URL } from '../config.js';
import { parseListingHtml, parseResultCount } from '../parser/listing.js';

/**
 * Fetch one page of products from Search-UpdateGrid.
 *
 * @param {object} params
 * @param {string} [params.cgid]   Category ID
 * @param {string} [params.q]      Search query
 * @param {number} [params.start]  Offset (default 0)
 * @param {number} [params.sz]     Page size (default from config)
 * @returns {Promise<{products: Array, totalCount: number|null}>}
 */
export async function fetchListingPage({ cgid, q, start = 0, sz = REQUEST.pageSize }) {
  const params = new URLSearchParams();
  if (cgid) params.set('cgid', cgid);
  if (q) params.set('q', q);
  params.set('start', start.toString());
  params.set('sz', sz.toString());

  const url = `${ENDPOINTS.searchUpdateGrid}?${params}`;
  const { html } = await fetchPage(url);

  const products = parseListingHtml(html);

  // Try to extract total count (only reliably present on first page
  // or when fetching the full category page)
  let totalCount = null;
  if (start === 0) {
    totalCount = parseResultCount(html);
  }

  return { products, totalCount };
}

/**
 * Fetch the total product count for a category by loading its main page.
 *
 * @param {string} categoryPath  e.g. '/shoes/'
 * @returns {Promise<number|null>}
 */
export async function fetchCategoryCount(categoryPath) {
  const url = `${BASE_URL}${categoryPath}`;
  const { html } = await fetchPage(url);
  return parseResultCount(html);
}

/**
 * Enumerate ALL products in a category, auto-paginating.
 *
 * The SFCC Search-UpdateGrid response may contain promo tiles that are
 * not products, so we can't rely on product count matching page size.
 * Instead we use `totalCount` from the category page and the `start`
 * offset to determine when to stop.
 *
 * @param {string} cgid           Category ID
 * @param {string} [categoryPath] Path for initial count (e.g. '/shoes/')
 * @param {function} [onPage]     Callback after each page: (products, pageNum, total)
 * @returns {Promise<Array>}      All products (deduplicated by pid)
 */
export async function fetchAllCategoryProducts(cgid, categoryPath, onPage) {
  const pageSize = REQUEST.pageSize;
  const allProducts = new Map(); // pid → product (dedup)

  // Get total count from the category page first
  let totalCount = null;
  if (categoryPath) {
    totalCount = await fetchCategoryCount(categoryPath);
    if (totalCount) {
      console.log(`     📊 ${totalCount} total items`);
    }
  }

  let start = 0;
  let pageNum = 0;
  let consecutiveEmpty = 0;

  while (true) {
    pageNum++;
    const { products, totalCount: tc } = await fetchListingPage({
      cgid,
      start,
      sz: pageSize,
    });

    if (tc && !totalCount) totalCount = tc;

    // Add to map (dedup by pid)
    let newInPage = 0;
    for (const p of products) {
      if (p.pid && !allProducts.has(p.pid)) {
        allProducts.set(p.pid, p);
        newInPage++;
      }
    }

    onPage?.(products, pageNum, totalCount);

    // Stop conditions:
    // 1. No products at all on this page
    if (products.length === 0) {
      break;
    }

    // 2. No new products found (we've seen them all)
    if (newInPage === 0) {
      consecutiveEmpty++;
      if (consecutiveEmpty >= 2) break; // safety: stop after 2 pages of no new products
    } else {
      consecutiveEmpty = 0;
    }

    // Advance offset by page size (SFCC pagination uses this)
    start += pageSize;

    // 3. We've gone past the known total
    if (totalCount && start >= totalCount) {
      break;
    }

    // 4. Safety limit — don't crawl more than 2000 products per category
    if (start >= 2000) {
      console.log(`     ⚠ safety limit reached (${start} items), stopping`);
      break;
    }
  }

  return Array.from(allProducts.values());
}
