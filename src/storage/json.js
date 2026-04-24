/**
 * JSON file storage with diff tracking for incremental crawls.
 *
 * Features:
 *   - Save/load products as JSON
 *   - Track changes (new, updated, removed) between crawls
 *   - Maintain crawl state for resumption
 */

import fs from 'node:fs';
import path from 'node:path';
import { STORAGE } from '../config.js';

/**
 * Ensure the output directory exists.
 */
function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * Get the full path for a storage file.
 */
function storagePath(filename) {
  return path.join(STORAGE.outputDir, filename);
}

/**
 * Load a JSON file, returning null if not found.
 */
export function loadJson(filename) {
  const filepath = storagePath(filename);
  if (!fs.existsSync(filepath)) return null;
  const raw = fs.readFileSync(filepath, 'utf-8');
  return JSON.parse(raw);
}

/**
 * Save data to a JSON file.
 */
export function saveJson(filename, data) {
  ensureDir(STORAGE.outputDir);
  const filepath = storagePath(filename);
  fs.writeFileSync(filepath, JSON.stringify(data, null, 2), 'utf-8');
  return filepath;
}

// --- Products ---

/**
 * Load the current product database.
 * @returns {Map<string, object>}  pid → product
 */
export function loadProducts() {
  const data = loadJson(STORAGE.productsFile);
  if (!data || !Array.isArray(data)) return new Map();
  return new Map(data.map((p) => [p.pid, p]));
}

/**
 * Save the product database.
 * @param {Map<string, object>|Array} products
 */
export function saveProducts(products) {
  const arr = products instanceof Map
    ? Array.from(products.values())
    : products;
  const filepath = saveJson(STORAGE.productsFile, arr);
  console.log(`  💾 saved ${arr.length} products → ${filepath}`);
  return filepath;
}

// --- Categories ---

/**
 * Save discovered categories.
 */
export function saveCategories(categories) {
  return saveJson(STORAGE.categoriesFile, categories);
}

/**
 * Load categories.
 */
export function loadCategories() {
  return loadJson(STORAGE.categoriesFile) || [];
}

// --- Crawl State ---

/**
 * Load crawl state (last run info, progress).
 */
export function loadState() {
  return loadJson(STORAGE.stateFile) || {};
}

/**
 * Save crawl state.
 */
export function saveState(state) {
  return saveJson(STORAGE.stateFile, state);
}

// --- Change Tracking ---

/**
 * Compute the diff between old and new product sets.
 *
 * @param {Map<string, object>} oldProducts
 * @param {Map<string, object>} newProducts
 * @returns {{ added: object[], updated: object[], removed: object[] }}
 */
export function computeDiff(oldProducts, newProducts) {
  const added = [];
  const updated = [];
  const removed = [];

  // New or updated
  for (const [pid, newProd] of newProducts) {
    const oldProd = oldProducts.get(pid);
    if (!oldProd) {
      added.push(newProd);
    } else {
      const changes = diffProduct(oldProd, newProd);
      if (changes.length > 0) {
        updated.push({
          pid,
          name: newProd.name,
          changes,
          old: oldProd,
          new: newProd,
        });
      }
    }
  }

  // Removed (in old but not in new)
  for (const [pid, oldProd] of oldProducts) {
    if (!newProducts.has(pid)) {
      removed.push(oldProd);
    }
  }

  return { added, updated, removed };
}

/**
 * Compare two product objects and return a list of changed fields.
 */
function diffProduct(oldProd, newProd) {
  const changes = [];
  const keysToCompare = [
    'name', 'price', 'listPrice', 'availability', 'onSale',
  ];

  for (const key of keysToCompare) {
    const oldVal = oldProd[key];
    const newVal = newProd[key];
    if (JSON.stringify(oldVal) !== JSON.stringify(newVal)) {
      changes.push({ field: key, from: oldVal, to: newVal });
    }
  }

  // Check size availability changes
  if (oldProd.sizes && newProd.sizes) {
    const oldSizes = new Map(oldProd.sizes.map((s) => [s.value || s.label, s.available]));
    const newSizes = new Map(newProd.sizes.map((s) => [s.value || s.label, s.available]));

    for (const [size, newAvail] of newSizes) {
      const oldAvail = oldSizes.get(size);
      if (oldAvail !== undefined && oldAvail !== newAvail) {
        changes.push({
          field: 'size_availability',
          size,
          from: oldAvail,
          to: newAvail,
        });
      }
    }
  }

  return changes;
}

/**
 * Save a change log entry.
 */
export function saveChanges(changes) {
  const existing = loadJson(STORAGE.changesFile) || [];
  const entry = {
    timestamp: new Date().toISOString(),
    summary: {
      added: changes.added.length,
      updated: changes.updated.length,
      removed: changes.removed.length,
    },
    details: changes,
  };
  existing.unshift(entry); // newest first

  // Keep only last 50 change entries
  const trimmed = existing.slice(0, 50);
  const filepath = saveJson(STORAGE.changesFile, trimmed);
  console.log(`  📋 saved change log → ${filepath}`);
  return filepath;
}
