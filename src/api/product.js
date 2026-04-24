/**
 * Product detail API — fetches and parses individual product pages.
 *
 * Product pages contain JSON-LD structured data + HTML details
 * for sizes, colors, and availability.
 */

import { fetchPage } from './client.js';
import { parseProductPage } from '../parser/product.js';

/**
 * Fetch and parse a single product detail page.
 *
 * @param {string} productUrl  Full URL to the PDP
 * @returns {Promise<object>}  Parsed product data
 */
export async function fetchProductDetail(productUrl) {
  const { html } = await fetchPage(productUrl);
  return parseProductPage(html, productUrl);
}

/**
 * Fetch product details for multiple products.
 *
 * Uses sequential fetching with rate-limiting (concurrency is controlled
 * by the shared semaphore in client.js).
 *
 * @param {Array<{pid: string, url: string}>} products
 *   Products to fetch — each must have at least `url` field.
 * @param {function} [onProgress]  Called with (completed, total, product)
 * @returns {Promise<Array<object>>}  Parsed product details
 */
export async function fetchManyProductDetails(products, onProgress) {
  const results = [];
  const total = products.length;

  // Process in batches to avoid overwhelming the server
  for (let i = 0; i < products.length; i++) {
    const { url, pid } = products[i];
    try {
      const detail = await fetchProductDetail(url);
      results.push(detail);
      onProgress?.(i + 1, total, detail);
    } catch (error) {
      console.error(`  ✗ failed to fetch ${pid}: ${error.message}`);
      results.push({
        pid,
        url,
        error: error.message,
        crawledAt: new Date().toISOString(),
      });
      onProgress?.(i + 1, total, null);
    }
  }

  return results;
}
