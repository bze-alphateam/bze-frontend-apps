import { describe, expect, it } from 'vitest'
import { BRANDING_TEMPLATES } from '@bze/bze-ui-kit'
import { brandKitHref, templateSummary, undoText } from './brand-kit'

const HONEY = BRANDING_TEMPLATES.find(t => t.id === 'honey')!

describe('brandKitHref', () => {
    it('opens the editor page for one denom', () => {
        expect(brandKitHref('factory/bze1abc/utok')).toBe('/brand-kit?denom=factory%2Fbze1abc%2Futok')
    })
})

describe('templateSummary / undoText', () => {
    it('says which template the kit is based on and whether it was edited', () => {
        expect(templateSummary(undefined, 0)).toMatch(/^20 ready-made colour sets/)
        expect(templateSummary(HONEY, 0)).toBe('Based on Honey')
        expect(templateSummary(HONEY, 2)).toBe('Based on Honey · edited')
    })

    it('counts the fields changed since the template', () => {
        expect(undoText(HONEY, 'Poppins', 0)).toBe('Honey set all eight colours and the font (Poppins).')
        expect(undoText(HONEY, 'Poppins', 1)).toBe('Honey set all eight colours and the font (Poppins). You changed 1 field since.')
        expect(undoText(HONEY, 'Poppins', 3)).toMatch(/You changed 3 fields since\.$/)
    })
})
