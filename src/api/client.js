/**
 * HTTP client with rate-limiting, retry, and exponential backoff.
 * Designed for polite crawling of Vans JP (Cloudflare + SFCC).
 */

import { REQUEST } from '../config.js';

/** Simple sleep helper */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Add jitter to a delay value (±30%)
 */
function jitter(ms) {
  const factor = 0.7 + Math.random() * 0.6; // 0.7 – 1.3
  return Math.round(ms * factor);
}

/**
 * Semaphore for concurrency control
 */
class Semaphore {
  constructor(max) {
    this.max = max;
    this.current = 0;
    this.queue = [];
  }

  async acquire() {
    if (this.current < this.max) {
      this.current++;
      return;
    }
    await new Promise((resolve) => this.queue.push(resolve));
    this.current++;
  }

  release() {
    this.current--;
    if (this.queue.length > 0) {
      const next = this.queue.shift();
      next();
    }
  }
}

/** Shared semaphore for all requests */
const semaphore = new Semaphore(REQUEST.concurrency);

/** Timestamp of last request (for rate-limiting) */
let lastRequestTime = 0;

/**
 * Core fetch wrapper with:
 *   - Rate-limiting (delay between requests)
 *   - Concurrency control
 *   - Exponential backoff retries
 *   - Timeout
 *
 * @param {string} url
 * @param {object} [options]
 * @param {object} [options.headers]    Extra headers
 * @param {number} [options.retries]    Override max retries
 * @param {number} [options.delayMs]    Override per-request delay
 * @returns {Promise<{status: number, html: string, headers: Headers}>}
 */
export async function fetchPage(url, options = {}) {
  const maxRetries = options.retries ?? REQUEST.maxRetries;
  const delayMs = options.delayMs ?? REQUEST.delayMs;

  await semaphore.acquire();

  try {
    // Rate-limit: wait since last request
    const elapsed = Date.now() - lastRequestTime;
    const waitMs = jitter(delayMs) - elapsed;
    if (waitMs > 0) {
      await sleep(waitMs);
    }

    let lastError;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        if (attempt > 0) {
          const backoff = jitter(REQUEST.retryBaseMs * Math.pow(2, attempt - 1));
          console.log(`  ⟳ retry ${attempt}/${maxRetries} in ${backoff}ms ...`);
          await sleep(backoff);
        }

        const controller = new AbortController();
        const timeoutId = setTimeout(
          () => controller.abort(),
          REQUEST.timeoutMs
        );

        lastRequestTime = Date.now();

        const resp = await fetch(url, {
          signal: controller.signal,
          headers: {
            'User-Agent': REQUEST.userAgent,
            ...REQUEST.headers,
            ...options.headers,
          },
          redirect: 'follow',
        });

        clearTimeout(timeoutId);

        // Retry on server errors or rate-limiting
        if (resp.status === 429 || resp.status >= 500) {
          lastError = new Error(`HTTP ${resp.status}`);
          continue;
        }

        const html = await resp.text();
        return { status: resp.status, html, headers: resp.headers };
      } catch (err) {
        if (err.name === 'AbortError') {
          lastError = new Error(`Request timeout after ${REQUEST.timeoutMs}ms`);
        } else {
          lastError = err;
        }
      }
    }

    throw lastError;
  } finally {
    semaphore.release();
  }
}

/**
 * Fetch multiple URLs with concurrency control.
 * Returns results in the same order as input.
 *
 * @param {string[]} urls
 * @param {object} [options]  Options passed to fetchPage
 * @param {function} [onProgress]  Called with (completed, total)
 * @returns {Promise<Array<{url: string, result?: object, error?: Error}>>}
 */
export async function fetchMany(urls, options = {}, onProgress) {
  const total = urls.length;
  let completed = 0;

  const tasks = urls.map(async (url) => {
    try {
      const result = await fetchPage(url, options);
      completed++;
      onProgress?.(completed, total);
      return { url, result };
    } catch (error) {
      completed++;
      onProgress?.(completed, total);
      return { url, error };
    }
  });

  return Promise.all(tasks);
}
