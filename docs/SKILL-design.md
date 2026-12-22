# SKILL-design.md — Standard visuel et cinétique Ferméo / Nodexia

## 1. Règle couleur 60/30/10 stricte
- **Mode sombre :** `60 %` Vert forêt `#122213` · `30 %` Crème `#F3EDE4` · `10 %` Lime rare `#56E048` (uniquement CTA, état actif, focus).
- **Mode clair :** `60 %` Crème `#F3EDE4` · `30 %` Surfaces `#FFFFFF` & encre `#122213` · `10 %` Vert forêt vif `#1A6B3C`.
- Ne jamais saturer l'écran avec la couleur accent : c'est sa rareté qui crée le rendu haut de gamme.

## 2. Typographie & Icônes (règles strictes)
- **2 polices maximum** par projet, **auto-hébergées via Fontsource (`pnpm`)** pour rester nettes même hors ligne :
  - Titres : `@fontsource-variable/plus-jakarta-sans`
  - UI & tableaux : `@fontsource-variable/inter` (avec `font-variant-numeric: tabular-nums`)
- **1 seule famille d'icônes** par projet : `lucide-react` (React) / `lucide` (HTML pur). Ne jamais mélanger Lucide, Phosphor et Tabler sur un même produit.

## 3. Grammaire d'animations autorisées (GPU `transform` + `opacity` uniquement)
- **Une seule transition d'entrée/page** : Rideau avec logo (`BrandSplash`, `< 900 ms`) + balayage doux entre onglets.
- **Micro-interactions actives dans Ferméo v6.1 :**
  1. `Shake on error` (champs auth/formulaires)
  2. `Icon morph` + `Copier -> Copié` (`CopyButton`)
  3. `Number ticker` (une seule fois sur KPI)
  4. `Staggered animation` (65 ms de décalage sur cartes/FAB)
  5. `Animated accordion` (FAQ landing `+` -> `−`)
  6. `Stacked toasts` via **`sonner`**
  7. `Swipe to delete` sur mobile (`SwipeRow`)
  8. `Spotlight hover` (desktop uniquement via `@media (hover: hover) and (pointer: fine)`)
  9. `Text scramble` (une seule fois sur le mot-clé du hero, jamais sur paragraphe)
  10. `Toggle switch` animé (`ToggleSwitch`), `Press and hold` (`PressHoldButton`), `Menu + flottant` (FAB mobile), `Liquid glass`
  11. `Thinking Orbs` à 9 points (`ThinkingOrb`) avec pause automatique hors écran (`IntersectionObserver`)
- Respect systématique de `@media (prefers-reduced-motion: reduce)`.

## 4. Banques autorisées (`pnpm` uniquement — jamais `npm`)
- **UI & Motion React :** `lucide-react`, `sonner`, `motion`, `radix-ui`, `vaul`, `@number-flow/react`, `pnpm dlx shadcn@latest init`
- **Polices Fontsource :** `@fontsource-variable/plus-jakarta-sans`, `@fontsource-variable/inter`, `@fontsource-variable/geist`, `@fontsource-variable/manrope`, `@fontsource-variable/fraunces`
- **Pack minimal Ferméo :** `lucide-react`, `sonner`, `@fontsource-variable/plus-jakarta-sans`, `@fontsource-variable/inter`.
