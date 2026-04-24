/**
 * Product detail parser — extracts full product data from PDP pages.
 *
 * Primary data source: JSON-LD `<script type="application/ld+json">`
 * Secondary: HTML elements for sizes, colors, breadcrumbs.
 */

import * as cheerio from 'cheerio';

/**
 * Parse a product detail page (PDP) HTML.
 *
 * @param {string} html        Raw HTML of the product page
 * @param {string} [sourceUrl] The URL that was fetched (for reference)
 * @returns {object}           Full product data
 */
export function parseProductPage(html, sourceUrl) {
  const $ = cheerio.load(html);

  // --- JSON-LD structured data ---
  const jsonLd = extractJsonLd($);

  // --- HTML-based extraction ---
  const product = {
    // Identity
    pid: $('[data-pid]').first().attr('data-pid') || jsonLd?.sku || null,
    sku: jsonLd?.sku || null,
    mpn: jsonLd?.mpn || null,
    url: sourceUrl || null,

    // Content
    name: jsonLd?.name || $('.product-name').first().text().trim() || null,
    description: jsonLd?.description || $('.description .content').text().trim() || null,

    // Pricing
    price: jsonLd?.offers?.price ? Number(jsonLd.offers.price) : null,
    currency: jsonLd?.offers?.priceCurrency || 'JPY',
    availability: normalizeAvailability(jsonLd?.offers?.availability),

    // Sale price detection
    listPrice: parsePrice($('.strike-through .value').first().text()),
    onSale: false,

    // Images
    images: extractImages($, jsonLd),

    // Sizes — with stock status
    sizes: extractSizes($),

    // Colors / variants
    colors: extractColors($),

    // Breadcrumbs / categories
    breadcrumbs: extractBreadcrumbs($),

    // Rating
    rating: null,
    reviewCount: null,

    // Metadata
    crawledAt: new Date().toISOString(),
  };

  // Mark sale
  if (product.listPrice && product.price && product.listPrice > product.price) {
    product.onSale = true;
  }

  // Rating from HTML
  const ratingEl = $('.ratings .sr-only, .bv-rating-average').first().text();
  const ratingMatch = ratingEl.match(/([\d.]+)/);
  if (ratingMatch) product.rating = parseFloat(ratingMatch[1]);

  const reviewEl = $('.bv-content-count, .reviews-count').first().text();
  const reviewMatch = reviewEl.match(/(\d+)/);
  if (reviewMatch) product.reviewCount = parseInt(reviewMatch[1], 10);

  return product;
}

/**
 * Extract the first Product-typed JSON-LD block from the page.
 */
function extractJsonLd($) {
  const scripts = $('script[type="application/ld+json"]');
  for (let i = 0; i < scripts.length; i++) {
    try {
      const data = JSON.parse($(scripts[i]).html());
      // Direct Product type
      if (data['@type'] === 'Product') return data;
      // Nested in @graph
      if (data['@graph']) {
        const prod = data['@graph'].find((n) => n['@type'] === 'Product');
        if (prod) return prod;
      }
    } catch {
      // skip malformed JSON-LD
    }
  }
  return null;
}

/**
 * Extract all product images, preferring JSON-LD array, falling back to HTML.
 */
function extractImages($, jsonLd) {
  // JSON-LD images (original quality — no transforms)
  if (jsonLd?.image && Array.isArray(jsonLd.image) && jsonLd.image.length > 0) {
    return jsonLd.image;
  }
  if (jsonLd?.image && typeof jsonLd.image === 'string') {
    return [jsonLd.image];
  }

  // Fallback: HTML carousel images
  const imgs = [];
  const seen = new Set();
  $('.primary-images img, .product-carousel img, .pdp-slide img').each((_, el) => {
    const src = $(el).attr('src') || $(el).attr('data-src');
    if (src && !seen.has(src)) {
      seen.add(src);
      imgs.push(src);
    }
  });
  return imgs;
}

/**
 * Extract size options with availability status.
 */
function extractSizes($) {
  const sizes = [];
  // Size buttons in the PDP
  $('[data-attr="size"] button, .size-list button, .size-list a, .size-attribute button').each(
    (_, el) => {
      const $el = $(el);
      const text = $el.text().trim();
      if (!text) return;

      sizes.push({
        label: text,
        value: $el.attr('data-attr-value') || $el.attr('data-value') || null,
        available: !$el.hasClass('disabled') && !$el.hasClass('unselectable') && !$el.prop('disabled'),
      });
    }
  );
  return sizes;
}

/**
 * Extract color variants with their PIDs.
 */
function extractColors($) {
  const colors = [];
  const seen = new Set();

  $('.color-attribute').each((_, el) => {
    const $el = $(el);
    const dataUrl = $el.attr('data-url') || '';

    // Extract pid from data-url query param
    let pid = null;
    let colorCode = null;
    try {
      const url = new URL(dataUrl, 'https://www.vans.co.jp');
      pid = url.searchParams.get('pid');
      // Color code from dwvar_{pid}_color param
      for (const [key, val] of url.searchParams) {
        if (key.includes('_color') && val) {
          colorCode = val;
        }
      }
    } catch {
      // ignore malformed
    }

    if (pid && !seen.has(pid)) {
      seen.add(pid);
      colors.push({
        pid,
        colorCode,
        selected: $el.hasClass('selected') || $el.attr('aria-selected') === 'true',
        swatchImage: $el.find('img').attr('src') || null,
      });
    }
  });

  return colors;
}

/**
 * Extract breadcrumb trail.
 */
function extractBreadcrumbs($) {
  const crumbs = [];
  $('.breadcrumb a, .breadcrumb .breadcrumb-item').each((_, el) => {
    const text = $(el).text().trim();
    if (text && text !== '/' && !crumbs.includes(text)) {
      crumbs.push(text);
    }
  });
  return crumbs;
}

/**
 * Parse a Japanese price string → number
 */
function parsePrice(str) {
  if (!str) return null;
  const cleaned = str.replace(/[¥￥\s,]/g, '');
  const num = parseInt(cleaned, 10);
  return isNaN(num) ? null : num;
}

/**
 * Normalize schema.org availability URL → simple string
 */
function normalizeAvailability(url) {
  if (!url) return 'unknown';
  if (url.includes('InStock')) return 'in_stock';
  if (url.includes('OutOfStock')) return 'out_of_stock';
  if (url.includes('PreOrder')) return 'pre_order';
  if (url.includes('LimitedAvailability')) return 'limited';
  return 'unknown';
}
