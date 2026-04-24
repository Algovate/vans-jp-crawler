/**
 * Category discovery — extracts SFCC category IDs from live pages.
 *
 * Many category cgid values are not known ahead of time.
 * This module visits category pages and extracts the cgid
 * from `data-categoryid` attributes or `dw.ac._searchData`.
 */

import { fetchPage } from './client.js';
import { BASE_URL, CATEGORIES } from '../config.js';
import * as cheerio from 'cheerio';

/**
 * Discover the SFCC cgid for a category page URL.
 *
 * Uses multiple strategies in priority order:
 *   1. Search-UpdateGrid URL in "show more" button (most reliable)
 *   2. Inline `dw.ac._searchData.refs` JSON (very reliable)
 *   3. Refinement links containing `cgid=` parameter
 *   4. Most common `data-categoryid` attribute (skip promo tiles)
 *
 * @param {string} pageUrl  Full URL of the category page
 * @returns {Promise<string|null>}  The cgid or null
 */
export async function discoverCategoryId(pageUrl) {
  const { html } = await fetchPage(pageUrl);
  const $ = cheerio.load(html);

  // Strategy 1: "Show more" / pagination button data-url (most reliable)
  const moreBtn = $('button.more[data-url], .show-more-button[data-url]');
  if (moreBtn.length) {
    const dataUrl = moreBtn.first().attr('data-url');
    const match = dataUrl?.match(/cgid=([^&]+)/);
    if (match) return match[1];
  }

  // Strategy 2: Inline script with _searchData refs (very reliable)
  const scripts = $('script')
    .map((_, el) => $(el).html())
    .get();
  for (const script of scripts) {
    // Match the refs JSON array containing Category
    const refsMatch = script.match(/"Category"\s*,\s*"value"\s*:\s*"([^"]+)"/);
    if (refsMatch) return refsMatch[1];
    // Also try direct _category field
    const catMatch = script.match(/"_category"\s*:\s*"([^"]+)"/);
    if (catMatch) return catMatch[1];
  }

  // Strategy 3: Refinement link with cgid param
  const refLink = $('a[href*="cgid="]').first().attr('href');
  if (refLink) {
    const match = refLink.match(/cgid=([^&]+)/);
    if (match) return match[1];
  }

  // Strategy 4: Most frequent data-categoryid (avoids promo tile outliers)
  const catIds = {};
  $('[data-categoryid]').each((_, el) => {
    const id = $(el).attr('data-categoryid');
    if (id) catIds[id] = (catIds[id] || 0) + 1;
  });
  const sorted = Object.entries(catIds).sort((a, b) => b[1] - a[1]);
  if (sorted.length > 0) return sorted[0][0];

  return null;
}

/**
 * Walk the CATEGORIES tree and fill in any missing cgid values.
 * Only processes top-level categories for full-site crawling
 * (sub-categories are subsets of their parent and would cause duplicates).
 *
 * @param {object} [options]
 * @param {boolean} [options.includeChildren]  Also discover child categories
 * @returns {Promise<Array<{id: string, name: string, slug: string, path: string}>>}
 */
export async function discoverAllCategories(options = {}) {
  const result = [];
  const seenIds = new Set();

  async function processNode(node) {
    let id = node.id;

    if (!id) {
      const url = `${BASE_URL}${node.path}`;
      console.log(`  🔍 discovering cgid for ${node.name} (${node.path}) ...`);
      id = await discoverCategoryId(url);
      if (id) {
        console.log(`     ✓ ${id}`);
      } else {
        console.log(`     ✗ could not discover cgid, skipping`);
        return;
      }
    }

    // Deduplicate by cgid — avoid crawling same category twice
    if (!seenIds.has(id)) {
      seenIds.add(id);
      result.push({
        id,
        name: node.name,
        slug: node.slug,
        path: node.path,
      });
    } else {
      console.log(`     ⊘ ${node.name} shares cgid ${id}, skipping duplicate`);
    }
  }

  for (const node of CATEGORIES) {
    await processNode(node);

    // Only process children if explicitly requested
    if (options.includeChildren && node.children) {
      for (const child of node.children) {
        await processNode(child);
      }
    }
  }

  return result;
}
