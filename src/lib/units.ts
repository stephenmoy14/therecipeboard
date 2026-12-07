// US ↔ metric for ingredient amounts and oven temperatures in steps.
// Conversions are approximate kitchen conversions, rounded to amounts you'd
// actually measure. "As written" shows the recipe untouched.
import { formatQty, scaledText, type Ingredient } from './ingredients'

export type UnitSystem = 'original' | 'us' | 'metric'

const ML: Record<string, number> = { cup: 240, tbsp: 15, tsp: 5, pint: 473, quart: 946 }
const GRAMS: Record<string, number> = { oz: 28.35, lb: 453.6, stick: 113 } // stick = stick of butter

function roundMetric(n: number): number {
  if (n < 10) return Math.round(n * 2) / 2
  if (n < 100) return Math.round(n / 5) * 5
  if (n < 1000) return Math.round(n / 10) * 10
  return Math.round(n / 50) * 50
}

function metric(amount: number, kind: 'ml' | 'g'): string {
  const v = roundMetric(amount)
  if (v >= 1000) return `${Math.round((v / 1000) * 10) / 10} ${kind === 'ml' ? 'l' : 'kg'}`
  return `${v} ${kind}`
}

function usVolume(ml: number): string {
  if (ml < 14) {
    const tsp = ml / 5
    return `${formatQty(tsp)} tsp`
  }
  if (ml < 59) return `${formatQty(ml / 15)} tbsp`
  const cups = ml / 240
  return `${formatQty(cups)} ${cups > 1.05 ? 'cups' : 'cup'}`
}

function usWeight(g: number): string {
  if (g < 440) {
    const oz = Math.round((g / 28.35) * 2) / 2
    return `${formatQty(oz)} oz`
  }
  const lb = g / 453.6
  return `${formatQty(Math.round(lb * 4) / 4)} lb`
}

/** One ingredient line, scaled by `factor` and shown in `system`. */
export function displayIngredient(ing: Ingredient, factor: number, system: UnitSystem): string {
  if (system === 'original' || ing.qty == null || !ing.unit) return scaledText(ing, factor)
  const qty = ing.qty * factor
  const rest = `${ing.item}${ing.note ? `, ${ing.note}` : ''}`
  const u = ing.unit

  if (system === 'metric') {
    if (ML[u]) return `${metric(qty * ML[u], 'ml')} ${rest}`
    if (GRAMS[u]) return `${metric(qty * GRAMS[u], 'g')} ${rest}`
  } else {
    if (u === 'ml') return `${usVolume(qty)} ${rest}`
    if (u === 'l') return `${usVolume(qty * 1000)} ${rest}`
    if (u === 'g') return `${usWeight(qty)} ${rest}`
    if (u === 'kg') return `${usWeight(qty * 1000)} ${rest}`
  }
  return scaledText(ing, factor)
}

const F_TEMP = /(\d{3})\s*(?:°\s*F\b|degrees?\s*(?:F\b|Fahrenheit))/gi
const C_TEMP = /(\d{2,3})\s*(?:°\s*C\b|degrees?\s*(?:C\b|Celsius))/gi

/** Oven temperatures inside step text: 350°F ↔ 175°C (nearest 5°C, nearest 25°F). */
export function displayStep(text: string, system: UnitSystem): string {
  if (system === 'metric') {
    return text.replace(F_TEMP, (_, f: string) => `${Math.round(((+f - 32) * 5) / 9 / 5) * 5}°C`)
  }
  if (system === 'us') {
    // US ovens and recipes go in 25° steps (180°C is "350°F").
    return text.replace(C_TEMP, (_, c: string) => `${Math.round(((+c * 9) / 5 + 32) / 25) * 25}°F`)
  }
  return text
}

const KEY = 'unit-system'
export function loadUnitSystem(): UnitSystem {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'us' || v === 'metric' ? v : 'original'
  } catch {
    return 'original'
  }
}
export function saveUnitSystem(v: UnitSystem) {
  try {
    localStorage.setItem(KEY, v)
  } catch {
    /* private mode: fine, just not remembered */
  }
}
