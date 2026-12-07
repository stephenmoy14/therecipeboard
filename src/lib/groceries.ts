import { formatQty, type Ingredient } from './ingredients'
import { db } from './supabase'

export const AISLES = [
  { key: 'produce', label: 'Produce' },
  { key: 'meat', label: 'Meat & fish' },
  { key: 'dairy', label: 'Dairy & eggs' },
  { key: 'bakery', label: 'Bakery' },
  { key: 'pantry', label: 'Pantry' },
  { key: 'spices', label: 'Spices & baking' },
  { key: 'frozen', label: 'Frozen' },
  { key: 'drinks', label: 'Drinks' },
  { key: 'other', label: 'Other' },
] as const
export type Aisle = (typeof AISLES)[number]['key']

// First match wins, so more specific words come before general ones.
const AISLE_WORDS: [Aisle, string[]][] = [
  ['frozen', ['frozen', 'ice cream']],
  ['spices', ['salt', 'pepper', 'cinnamon', 'paprika', 'cumin', 'oregano', 'basil dried', 'thyme', 'nutmeg', 'vanilla', 'baking soda', 'baking powder', 'yeast', 'cocoa', 'chili powder', 'garlic powder', 'onion powder', 'bay leaf', 'cloves', 'ginger ground', 'sprinkles', 'extract']],
  ['dairy', ['milk', 'butter', 'cheese', 'cream', 'yogurt', 'yoghurt', 'egg', 'sour cream', 'buttermilk', 'parmesan', 'mozzarella', 'cheddar', 'ricotta', 'half-and-half']],
  ['meat', ['chicken', 'beef', 'pork', 'bacon', 'sausage', 'turkey', 'ham', 'lamb', 'steak', 'ground', 'shrimp', 'salmon', 'fish', 'tuna', 'cod', 'prosciutto', 'pepperoni']],
  ['bakery', ['bread', 'bun', 'roll', 'tortilla', 'pita', 'baguette', 'bagel', 'pie crust', 'croissant']],
  ['drinks', ['wine', 'beer', 'juice', 'soda', 'coffee', 'tea', 'sparkling', 'broth' /* kept out of drinks below */]],
  ['produce', ['onion', 'garlic', 'shallot', 'potato', 'tomato', 'carrot', 'celery', 'lettuce', 'spinach', 'kale', 'apple', 'banana', 'lemon', 'lime', 'orange', 'berries', 'berry', 'avocado', 'pepper bell', 'bell pepper', 'jalapeño', 'jalapeno', 'cilantro', 'parsley', 'basil', 'mint', 'dill', 'ginger', 'scallion', 'green onion', 'mushroom', 'zucchini', 'squash', 'cucumber', 'cabbage', 'broccoli', 'cauliflower', 'corn', 'peas', 'beans green', 'green beans', 'herb', 'fruit', 'grape', 'peach', 'pear', 'cherry', 'pumpkin', 'sweet potato', 'leek', 'radish', 'beet']],
  ['pantry', ['flour', 'sugar', 'rice', 'pasta', 'noodle', 'oil', 'vinegar', 'sauce', 'broth', 'stock', 'can', 'canned', 'beans', 'lentil', 'oats', 'cereal', 'honey', 'syrup', 'peanut butter', 'jam', 'nuts', 'almond', 'walnut', 'pecan', 'chocolate', 'chips', 'raisins', 'crackers', 'breadcrumbs', 'cornstarch', 'mustard', 'ketchup', 'mayonnaise', 'mayo', 'soy', 'salsa', 'tomato paste', 'coconut milk']],
]

export function aisleFor(text: string): Aisle {
  const t = ` ${text.toLowerCase()} `
  // A few phrases decide before single words do.
  if (/\b(broth|stock)\b/.test(t)) return 'pantry'
  if (/\bcoconut milk\b|\btomato paste\b|\bpeanut butter\b/.test(t)) return 'pantry'
  if (/\bbell pepper|\bjalape|\bgreen onion|\bsweet potato/.test(t)) return 'produce'
  for (const [aisle, words] of AISLE_WORDS) {
    if (words.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(t))) return aisle
  }
  return 'other'
}

// Things most kitchens already have; unticked by default when adding a recipe.
const STAPLES = /^(salt|kosher salt|sea salt|pepper|black pepper|ground black pepper|salt and pepper|water|ice|cooking spray|olive oil|vegetable oil)$/i
export const isStaple = (ing: Ingredient) =>
  STAPLES.test(ing.item.trim().replace(/[,\s]*(to taste|for serving|as needed|optional)$/i, ''))

export type GroceryDraft = { text: string; aisle: Aisle; recipe_id: string | null }

const singular = (s: string) => s.toLowerCase().trim().replace(/\s+/g, ' ').replace(/(es|s)$/, '')

/** Combine ingredients from several recipes: "1 cup sugar" + "½ cup sugar" → "1 ½ cup sugar". */
export function mergeIngredients(parts: { ing: Ingredient; factor: number; recipeId: string | null }[]): GroceryDraft[] {
  type Acc = { item: string; unit: string | null; qty: number | null; recipeIds: Set<string>; texts: string[] }
  const byKey = new Map<string, Acc>()
  for (const { ing, factor, recipeId } of parts) {
    const item = ing.item.trim()
    if (!item) continue
    const key = `${singular(item)}|${ing.unit ?? ''}|${ing.qty == null ? 'n' : 'q'}`
    const acc = byKey.get(key) ?? { item, unit: ing.unit, qty: ing.qty == null ? null : 0, recipeIds: new Set(), texts: [] }
    if (ing.qty != null && acc.qty != null) acc.qty += ing.qty * factor
    if (recipeId) acc.recipeIds.add(recipeId)
    acc.texts.push(ing.text)
    byKey.set(key, acc)
  }
  return [...byKey.values()].map((a) => {
    let text: string
    if (a.qty == null) text = a.texts.length === 1 ? a.texts[0] : a.item
    else {
      const unit = a.unit ? (a.qty > 1 && !['tbsp', 'tsp', 'oz', 'lb', 'g', 'kg', 'ml', 'l'].includes(a.unit) ? `${a.unit}s` : a.unit) : ''
      text = [formatQty(a.qty, a.unit), unit, a.item].filter(Boolean).join(' ')
    }
    return { text: text.slice(0, 200), aisle: aisleFor(a.item), recipe_id: a.recipeIds.size === 1 ? [...a.recipeIds][0] : null }
  })
}

// ---- data ----
export type GroceryItem = { id: string; text: string; aisle: Aisle; checked: boolean; recipe_id: string | null; created_at: string }

export async function listGroceries(): Promise<GroceryItem[]> {
  const { data, error } = await db.from('grocery_items').select('*').order('created_at')
  if (error) throw error
  return (data ?? []) as GroceryItem[]
}

export async function addGroceries(items: GroceryDraft[]) {
  if (!items.length) return
  const { error } = await db.from('grocery_items').insert(items)
  if (error) throw error
}

export async function setChecked(id: string, checked: boolean) {
  const { error } = await db.from('grocery_items').update({ checked }).eq('id', id)
  if (error) throw error
}

export async function updateGrocery(id: string, fields: Partial<Pick<GroceryItem, 'text' | 'aisle'>>) {
  const { error } = await db.from('grocery_items').update(fields).eq('id', id)
  if (error) throw error
}

export async function removeGroceries(ids: string[]) {
  if (!ids.length) return
  const { error } = await db.from('grocery_items').delete().in('id', ids)
  if (error) throw error
}
