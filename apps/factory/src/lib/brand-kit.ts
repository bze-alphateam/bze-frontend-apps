import { BRANDING_TEMPLATES } from '@bze/bze-ui-kit'
import type { BrandingTemplate } from '@bze/bze-ui-kit'

// The kit logic is ui-kit's, shared with the DAO's token actions.
export { changedFromTemplate, colorPickerValue, sameBranding, templateOfKit, withBrandingColor } from '@bze/bze-ui-kit'

/** The brand kit editor page (BFE-293): its own page, opened from the token page with `?return=`. */
export const BRAND_KIT_PATH = '/brand-kit'

export function brandKitHref(denom: string): string {
    return `${BRAND_KIT_PATH}?denom=${encodeURIComponent(denom)}`
}

/** The collapsed template box's line: which template the kit is based on and whether it was edited since. */
export function templateSummary(template: BrandingTemplate | undefined, changedCount: number): string {
    if (!template) return `${BRANDING_TEMPLATES.length} ready-made colour sets, each with a font. One click fills both palettes.`
    return `Based on ${template.name}${changedCount > 0 ? ' · edited' : ''}`
}

/** The Undo bar's text after a template was applied. */
export function undoText(template: BrandingTemplate, fontLabel: string, changedCount: number): string {
    const applied = `${template.name} set all eight colours and the font (${fontLabel}).`
    if (changedCount === 0) return applied
    return `${applied} You changed ${changedCount} ${changedCount === 1 ? 'field' : 'fields'} since.`
}
