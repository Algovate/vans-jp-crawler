/**
 * Listing parser — extracts product data from Search-UpdateGrid HTML.
 *
 * The SFCC Search-UpdateGrid endpoint returns an HTML fragment
 * containing `.product[data-pid]` tiles with structured markup.
 */

import * as cheerio from 'cheerio';

/**
 * Parse product tiles from a Search-UpdateGrid HTML response.
 *
 * @param {string} html  Raw HTML from Search-UpdateGrid
 * @returns {Array<object>}  Parsed product summaries
 */
export function parseListingHtml(html) {
  const $ = cheerio.load(html);
  const products = [];

  $('.product[data-pid]').each((_, el) => {
    const $el = $(el);
    const pid = $el.attr('data-pid');
    if (!pid) return;

    // Extract basic fields from tile
    const product = {
      pid,
      masterId: $el.attr('data-master-id') || null,
      zstyle: $el.attr('data-zstyle') || null,
      productType: $el.attr('data-producttype') || null,
      name: $el.find('.pdp-link .link').text().trim() || null,
      url: normalizeUrl($el.find('.tile-url').first().attr('href')),
      image: $el.find('.tile-image').first().attr('src') || null,
    };

    // Price — sales price
    const salesValue = $el.find('.sales .value').first();
    product.price = salesValue.text().trim() || null;
    product.priceNumeric = parsePrice(product.price);

    // Price — list/original price (for sale items)
    const listValue = $el.find('.strike-through .value').first();
    product.listPrice = listValue.text().trim() || null;
    product.listPriceNumeric = parsePrice(product.listPrice);

    // On sale?
    product.onSale = !!product.listPrice;

    // Rating
    const ratingText = $el.find('.ratings').text().trim();
    product.rating = parseFloat(ratingText) || null;

    // Color swatch count
    product.colorCount = $el.find('.color-attribute').length || 0;

    products.push(product);
  });

  return products;
}

/**
 * Extract the total result count from a listing page HTML.
 * Looks for `.result-count` text like "436　アイテム"
 *
 * @param {string} html  Full category page HTML
 * @returns {number|null}
 */
export function parseResultCount(html) {
  const $ = cheerio.load(html);
  const text = $('.result-count').text().trim();
  const match = text.match(/([\d,]+)/);
  if (match) {
    return parseInt(match[1].replace(/,/g, ''), 10);
  }
  return null;
}

/**
 * Normalize a product URL to a full absolute URL.
 */
function normalizeUrl(href) {
  if (!href) return null;
  if (href.startsWith('http')) return href;
  return `https://www.vans.co.jp${href}`;
}

/**
 * Parse a Japanese price string like "¥ 11,550" → 11550
 */
function parsePrice(priceStr) {
  if (!priceStr) return null;
  const cleaned = priceStr.replace(/[¥￥\s,]/g, '');
  const num = parseInt(cleaned, 10);
  return isNaN(num) ? null : num;
}
