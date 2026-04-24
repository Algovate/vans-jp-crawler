/**
 * Vans JP Crawler Configuration
 *
 * Site: Salesforce Commerce Cloud (SFCC / Demandware)
 * Site ID: Sites-vns-jp-Site
 * Locale: ja_JP
 */

export const BASE_URL = 'https://www.vans.co.jp';

export const SFCC = {
  siteId: 'Sites-vns-jp-Site',
  locale: 'ja_JP',
  /** SFCC controller base path */
  controllerBase: `/on/demandware.store/Sites-vns-jp-Site/ja_JP`,
};

/** Endpoints built from SFCC controller base */
export const ENDPOINTS = {
  /** Product listing grid (HTML) — supports cgid + q + start + sz */
  searchUpdateGrid: `${BASE_URL}${SFCC.controllerBase}/Search-UpdateGrid`,
  /** Product variation details (HTML) */
  productVariation: `${BASE_URL}${SFCC.controllerBase}/Product-Variation`,
  /** Search suggestions (HTML) */
  searchSuggestions: `${BASE_URL}${SFCC.controllerBase}/SearchServices-GetSuggestions`,
};

/**
 * Category tree — discovered via Chrome DevTools MCP research.
 *
 * Structure:  { id, name, slug, children? }
 *   - id:       SFCC cgid (discovered from data-categoryid on pages)
 *   - name:     Japanese display name
 *   - slug:     URL path segment used on the website
 *   - children: optional sub-categories
 *
 * Note: cgid values that are `null` will be auto-discovered at crawl time
 *       by visiting the category page and extracting `data-categoryid`.
 */
export const CATEGORIES = [
  {
    id: null, // auto-discover
    name: '新着商品',
    slug: 'new_arrival',
    path: '/new_arrival/',
  },
  {
    id: 'VN_ALLS_Shoes',
    name: 'シューズ',
    slug: 'shoes',
    path: '/shoes/',
    children: [
      { id: null, name: 'クラシックス', slug: 'classics', path: '/shoes/classics/' },
      { id: null, name: 'オーセンティック', slug: 'authentic', path: '/shoes/authentic/' },
      { id: null, name: 'オールドスクール', slug: 'old-skool', path: '/shoes/old-skool/' },
      { id: null, name: 'ハーフキャブ', slug: 'half-cab', path: '/shoes/half-cab/' },
      { id: null, name: 'スリッポン', slug: 'slip-on', path: '/shoes/slip-on/' },
      { id: null, name: 'スケートハイ', slug: 'sk8-hi', path: '/shoes/sk8-hi/' },
      { id: null, name: 'ニュースクール', slug: 'knu-skool', path: '/shoes/knu-skool/' },
      { id: null, name: 'ローファー', slug: 'loafer', path: '/shoes/loafer/' },
      { id: null, name: 'サンダル', slug: 'sandals', path: '/shoes/sandals/' },
      { id: null, name: 'VANS PREMIUM', slug: 'vans-premium', path: '/shoes/vans-premium/' },
      { id: null, name: 'スケートボーディング', slug: 'skateboarding', path: '/shoes/skateboarding/' },
      { id: null, name: 'キッズ', slug: 'kids', path: '/shoes/kids/' },
    ],
  },
  {
    id: null,
    name: 'ウェア',
    slug: 'apparel',
    path: '/apparel/',
    children: [
      { id: null, name: 'メンズ', slug: 'men', path: '/apparel/men/' },
      { id: null, name: 'ウィメンズ', slug: 'women', path: '/apparel/women/' },
      { id: null, name: 'キッズ', slug: 'kids', path: '/apparel/kids/' },
      { id: null, name: 'VANS PREMIUM', slug: 'vans-premium', path: '/apparel/vans-premium/' },
    ],
  },
  {
    id: null,
    name: 'アクセサリー',
    slug: 'accessories',
    path: '/accessories/',
    children: [
      { id: null, name: 'ソックス', slug: 'socks', path: '/accessories/socks/' },
      { id: null, name: 'キャップ & ヘッドウェア', slug: 'caps-and-beanies', path: '/accessories/caps-and-beanies/' },
      { id: null, name: 'バッグ & バックパック', slug: 'bags-and-backpacks', path: '/accessories/bags-and-backpacks/' },
      { id: null, name: 'ウォレット & ベルト', slug: 'wallets-and-belts', path: '/accessories/wallets-and-belts/' },
      { id: null, name: 'キッズ', slug: 'kids', path: '/accessories/kids/' },
    ],
  },
  {
    id: null,
    name: 'セール',
    slug: 'sale_all',
    path: '/sale_all/',
  },
];

/** HTTP request configuration */
export const REQUEST = {
  /** Delay between requests in ms (randomized ±30%) */
  delayMs: 1500,
  /** Max concurrent requests */
  concurrency: 2,
  /** Max retries on failure */
  maxRetries: 3,
  /** Base retry delay in ms (exponential backoff) */
  retryBaseMs: 2000,
  /** Request timeout in ms */
  timeoutMs: 30000,
  /** Default page size for Search-UpdateGrid */
  pageSize: 48,
  /** User-Agent */
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  /** Default headers */
  headers: {
    Accept:
      'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'ja,en-US;q=0.7,en;q=0.3',
    'Accept-Encoding': 'gzip, deflate, br',
    Connection: 'keep-alive',
    'Cache-Control': 'no-cache',
  },
};

/** Cloudinary image URL patterns */
export const IMAGE = {
  /** Base URL for product images */
  baseUrl: 'https://img.vans.com/image/upload',
  /** Transform presets */
  transforms: {
    original: '', // no transform
    plpThumb: 't_Vans-Japan-NormalPLP-1600x2000px',
    pdpFull: 't_Vans-Japan-NormalPDP-1600x2000px',
  },
};

/** Storage configuration */
export const STORAGE = {
  /** Output directory for crawled data */
  outputDir: 'data',
  /** Products file */
  productsFile: 'products.json',
  /** Categories file */
  categoriesFile: 'categories.json',
  /** Crawl metadata / state */
  stateFile: 'crawl-state.json',
  /** Change log for incremental crawls */
  changesFile: 'changes.json',
};
