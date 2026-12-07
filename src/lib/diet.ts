// Diet labels are a fixed list (the database only accepts these), so they stay
// consistent and can be filtered on. Free-form tags are for everything else.

export const DIETS = [
  { key: 'vegetarian', label: 'Vegetarian', short: 'V' },
  { key: 'vegan', label: 'Vegan', short: 'VG' },
  { key: 'gluten_free', label: 'Gluten-free', short: 'GF' },
  { key: 'dairy_free', label: 'Dairy-free', short: 'DF' },
  { key: 'nut_free', label: 'Nut-free', short: 'NF' },
  { key: 'egg_free', label: 'Egg-free', short: 'EF' },
] as const

export type Diet = (typeof DIETS)[number]['key']
export const DIET_LABEL = Object.fromEntries(DIETS.map((d) => [d.key, d.label])) as Record<string, string>
export const DIET_SHORT = Object.fromEntries(DIETS.map((d) => [d.key, d.short])) as Record<string, string>

export const hasAllDiets = (r: { diet?: string[] }, selected: string[]) => selected.every((d) => (r.diet ?? []).includes(d))

// Tags: prefer a spelling that already exists ("desserts" → "dessert",
// "Soups" → "soup") so the tag list doesn't fill with near-duplicates.
export function matchExistingTag(tag: string, existing: string[]): string {
  const t = tag.trim().toLowerCase()
  if (!t || existing.includes(t)) return t
  const variants = [t.replace(/ies$/, 'y'), t.replace(/es$/, ''), t.replace(/s$/, ''), `${t}s`, `${t}es`, t.replace(/y$/, 'ies')]
  return variants.find((v) => existing.includes(v)) ?? t
}
