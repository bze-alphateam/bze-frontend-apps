// @vitest-environment jsdom
import {afterEach, describe, expect, it, vi} from 'vitest'
import {cleanup, fireEvent, render, screen, within} from '@testing-library/react'
import {ChakraProvider, defaultSystem} from '@chakra-ui/react'
import {RECORDED_PARAMS} from '../../query/dao.fixtures'
import {presetRules, type DaoRulePresetId} from '../../utils/dao/create'
import {DaoRulesForm} from './dao-rules-form'

const renderForm = (presetId: DaoRulePresetId = 'simple-majority', onChange = vi.fn()) =>
    render(
        <ChakraProvider value={defaultSystem}>
            <DaoRulesForm
                presetId={presetId}
                rules={presetRules(presetId === 'custom' ? 'simple-majority' : presetId)}
                onChange={onChange}
                params={RECORDED_PARAMS.params}
                voters="members"
                denoms={['ubze']}
                tickerOf={() => 'BZE'}
                decimalsOf={() => 6}
                nativeDenom="ubze"
            />
        </ChakraProvider>,
    )

/** Every piece of text the form shows on its own (the tips closed). */
const texts = (root: HTMLElement): string[] => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    const out: string[] = []
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const t = n.textContent?.trim()
        if (t) out.push(t)
    }
    return out
}

afterEach(() => cleanup())

describe('DaoRulesForm', () => {
    it('shows no long text: no rules sentence, no field hints, no preset summaries', () => {
        renderForm()
        const form = screen.getByTestId('rules-form')
        expect(screen.queryByTestId('rules-sentence')).toBeNull()
        for (const gone of [
            'A proposal passes',
            'Share of all members',
            'Between 1 hour and 90 days',
            'Paid on submit',
            'Held while voting',
            'A proposer can ask for a shorter vote',
            'only members can propose',
            '7-day vote',
            'Start from Simple majority',
        ]) expect(form.textContent).not.toContain(gone)
        // what is left are names, short lines, labels and options
        // (the Free proposals warning is the one sentence left, checked below)
        const long = texts(form).filter(t => t.length > 60 && !t.startsWith('Proposals are free:'))
        expect(long).toEqual([])
    })

    it('keeps each preset name and its for-whom line', () => {
        renderForm()
        const council = screen.getByTestId('preset-small-council')
        expect(council.textContent).toContain('Small council')
        expect(council.textContent).toContain('Member lists of 3–15 people who act fast.')
    })

    it('opens every tooltip on click, with its explanation', () => {
        renderForm('custom') // Every setting is open
        const tips = screen.getAllByRole('button', {name: /^About /})
        // 3 presets (Custom has none), 8 fields, 2 checkboxes
        expect(tips).toHaveLength(13)
        for (const tip of tips) {
            fireEvent.click(tip)
            expect(tip.getAttribute('aria-expanded')).toBe('true')
            const text = within(tip.parentElement!).getByRole('status').textContent ?? ''
            expect(text.length).toBeGreaterThan(5)
            fireEvent.click(tip)
            expect(tip.getAttribute('aria-expanded')).toBe('false')
        }
    })

    it('says what each tip is about', () => {
        renderForm('custom')
        fireEvent.click(screen.getByRole('button', {name: 'About Quorum (% of all voting power)'}))
        expect(screen.getByRole('status').textContent).toBe('Share of all members that must vote.')
        fireEvent.click(screen.getByRole('button', {name: 'About Quorum (% of all voting power)'}))

        fireEvent.click(screen.getByRole('button', {name: 'About Small council'}))
        expect(screen.getByRole('status').textContent).toContain('3-day vote')
    })

    it('a tip never picks its preset or ticks its checkbox', () => {
        const onChange = vi.fn()
        renderForm('custom', onChange)
        fireEvent.click(screen.getByRole('button', {name: 'About Small council'}))
        fireEvent.click(screen.getByRole('button', {name: 'About Allow expedited proposals'}))
        expect(onChange).not.toHaveBeenCalled()
    })

    it('the inputs keep their labels', () => {
        renderForm()
        expect((screen.getByLabelText('Voting period (days)') as HTMLInputElement).value).toBe('7')
    })

    it('warns about free proposals in one sentence with the real slot count', () => {
        renderForm()
        expect(screen.getByTestId('free-proposals').textContent).toBe('Proposals are free: anyone who can submit can fill all 10 proposal slots.')
    })
})
