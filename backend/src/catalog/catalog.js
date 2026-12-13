const CATEGORIES = [
  'Electronics',
  'Mobiles',
  'Fashion',
  'Home & Kitchen',
  'Appliances',
  'Books',
  'Audio',
  'Accessories',
];

const ADJECTIVES = [
  'Pro',
  'Ultra',
  'Smart',
  'Prime',
  'Lite',
  'Max',
  'Air',
  'Eco',
  'Studio',
  'Core',
];

const NOUNS = [
  'Wireless Earbuds',
  'Running Shoes',
  'Mechanical Keyboard',
  'Coffee Maker',
  'USB-C Hub',
  'Backpack',
  'Desk Lamp',
  'Bluetooth Speaker',
  'Water Bottle',
  'Phone Stand',
];

/**
 * Deterministic 32-bit FNV-1a string hash for generating consistent product attributes.
 * @param {string} key
 * @returns {number}
 */
function hashKey(key) {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Returns a deterministic product object for any product key (e.g. "prod_123").
 * @param {string} key
 * @returns {{ id: string, name: string, price: number, stock: number, category: string }}
 */
export function getProduct(key) {
  const h = hashKey(String(key));
  const adjective = ADJECTIVES[h % ADJECTIVES.length];
  const noun = NOUNS[(h >>> 4) % NOUNS.length];
  const category = CATEGORIES[(h >>> 8) % CATEGORIES.length];
  const price = 199 + ((h >>> 12) % 4800);
  const stock = 1 + ((h >>> 20) % 150);

  return {
    id: key,
    name: `${adjective} ${noun}`,
    price,
    stock,
    category,
  };
}
