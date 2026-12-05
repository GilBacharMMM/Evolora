import { useEffect } from 'react'

// The four class elements (REQ-5.37, D-114). Their colours are set once, in index.css (--fire and so on).
export const ELEMENTS = ['fire', 'earth', 'air', 'water'] as const
export type Element = (typeof ELEMENTS)[number]

export function asElement(e: unknown): Element | null {
  return typeof e === 'string' && (ELEMENTS as readonly string[]).includes(e) ? (e as Element) : null
}

const PATHS: Record<Element, string> = {
  fire: 'M12 22c4 0 7-2.8 7-6.8 0-3.5-2.3-5.6-4-8.2-.6 2-1.6 3-3 3.5.6-3-1-6-3.5-8.5C8.2 6 5 9 5 15.2 5 19.2 8 22 12 22z M12 22c-1.8 0-3-1.3-3-3 0-1.9 1.4-3 3-5 1.6 2 3 3.1 3 5 0 1.7-1.2 3-3 3z',
  earth: 'M2 20h20 M3 20l6-10 4 6 3-4 5 8 M15 7c0-2 1.5-3.5 3.5-3.5 0 2-1.5 3.5-3.5 3.5z',
  air: 'M3 8h11a3 3 0 1 0-3-3 M3 12h16a3 3 0 1 1-3 3 M3 16h7',
  water: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z M9 14.5a3 3 0 0 0 3 3',
}

// The element's symbol: a flame, a mountain, wind lines or a drop. Decoration only: the name is always written beside it.
export function ElementIcon({ element, size = 20 }: { element: Element; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[element]} />
    </svg>
  )
}

// While a class page or a class's lesson is open, buttons, links and highlights take the class colour (REQ-12.7).
export function useClassTheme(color: string | null | undefined) {
  useEffect(() => {
    if (!color) return
    const root = document.documentElement
    root.style.setProperty('--primary', color)
    root.classList.add('class-theme')
    return () => {
      root.style.removeProperty('--primary')
      root.classList.remove('class-theme')
    }
  }, [color])
}
