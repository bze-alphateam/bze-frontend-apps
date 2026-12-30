import { BRANDING_COLOR_KEYS, BRANDING_PALETTES } from '../../constants/branding'
import { BRANDING_TEMPLATES } from '../../constants/branding_templates'
import type { BrandingColorKey, BrandingPalette, BrandingTemplate, DenomBranding } from '../../types/branding'
import { isValidBrandingColor, type BrandingField } from '../branding'

/** Where a token without a kit starts: Honey, which passes AA in both modes. */
export const STARTING_BRANDING_TEMPLATE: BrandingTemplate = BRANDING_TEMPLATES.find(t => t.id === 'honey') ?? BRANDING_TEMPLATES[0]

export const BRANDING_PALETTE_LABELS: Record<BrandingPalette, string> = { light: 'Light', dark: 'Dark' }

export const BRANDING_COLOR_LABELS: Record<BrandingColorKey, string> = {
    background: 'Background',
    text: 'Text',
    primary: 'Primary',
    secondary: 'Secondary',
}

/** One colour's name on its own: "Light background". */
export function brandingColorName(palette: BrandingPalette, key: BrandingColorKey): string {
    return `${BRANDING_PALETTE_LABELS[palette]} ${BRANDING_COLOR_LABELS[key].toLowerCase()}`
}

/** A copy of `kit` with one colour replaced. */
export function withBrandingColor(kit: DenomBranding, palette: BrandingPalette, key: BrandingColorKey, value: string): DenomBranding {
    return { ...kit, [palette]: { ...kit[palette], [key]: value } }
}

/**
 * The value for a native colour picker, which only takes lowercase `#rrggbb`: the typed hex when
 * it is valid, black while it is still being typed.
 */
export function colorPickerValue(hex: string): string {
    return isValidBrandingColor(hex) ? hex.toLowerCase() : '#000000'
}

/**
 * Whether two kits store the same thing. The chain keeps hex digits verbatim, so a case-only
 * change (#ABCDEF → #abcdef) is a real change and is not normalised away here.
 */
export function sameBranding(a: DenomBranding | null, b: DenomBranding | null): boolean {
    return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * The fields of `kit` that no longer match `template` (font included), for the "changed from
 * the template" marks. Hex case is ignored: #b45309 is still the template's colour.
 */
export function changedFromTemplate(kit: DenomBranding, template: BrandingTemplate): BrandingField[] {
    const changed: BrandingField[] = kit.font === template.branding.font ? [] : ['font']
    for (const palette of BRANDING_PALETTES) {
        for (const key of BRANDING_COLOR_KEYS) {
            if (kit[palette][key].toLowerCase() !== template.branding[palette][key].toLowerCase()) changed.push(`${palette}.${key}`)
        }
    }
    return changed
}

/** The template a stored kit is exactly (hex case ignored), so an untouched template kit reads "Based on Honey". */
export function templateOfKit(kit: DenomBranding | null): BrandingTemplate | undefined {
    if (!kit) return undefined
    return BRANDING_TEMPLATES.find(t => changedFromTemplate(kit, t).length === 0)
}
