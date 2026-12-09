// @vitest-environment jsdom
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import {ChakraProvider} from '@chakra-ui/react';
import type {ReactNode} from 'react';
import {createHiveGlowSystem} from '../theme';
import {VERIFIED_DISCLAIMER, VERIFIED_SUMMARY, VerifiedBadge, verifiedReason} from './verified-badge';

const ui = (node: ReactNode) => render(<ChakraProvider value={createHiveGlowSystem('dex')}>{node}</ChakraProvider>);
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const badge = () => screen.getByRole('button', {name: 'Verified'});
const expanded = () => badge().getAttribute('aria-expanded');

// a real tap: the pointer is a finger, the click that follows carries detail 1
const tap = (el: HTMLElement) => {
    fireEvent.pointerDown(el, {pointerType: 'touch'});
    fireEvent.click(el, {detail: 1});
};
// a mouse click: hover shows the tip, the click must not toggle it
const mouseClick = (el: HTMLElement) => {
    fireEvent.pointerDown(el, {pointerType: 'mouse'});
    fireEvent.click(el, {detail: 1});
};
// Enter / Space: a click with no pointer behind it (detail 0)
const press = (el: HTMLElement) => fireEvent.click(el, {detail: 0});

const FACTORY = {type: 'Factory'};

// jsdom has no PointerEvent, so fireEvent.pointerDown would drop pointerType: the badge tells taps from clicks by it
class TestPointerEvent extends MouseEvent {
    pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerType = init.pointerType ?? '';
    }
}

beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    vi.stubGlobal('PointerEvent', TestPointerEvent);
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe('VerifiedBadge', () => {
    it('draws the "Verified" pill as a button named Verified, closed at first', () => {
        ui(<VerifiedBadge asset={FACTORY}/>);
        expect(badge().textContent).toBe('Verified');
        expect(expanded()).toBe('false');
    });

    it('a tap opens the explanation and a second tap closes it', async () => {
        ui(<VerifiedBadge asset={FACTORY} testId="vb"/>);
        tap(badge());
        await settle();
        expect(expanded()).toBe('true');
        expect(screen.getByTestId('vb-tip').textContent).toContain('minting power has been permanently given up');

        tap(badge());
        await settle();
        expect(expanded()).toBe('false');
    });

    it('Enter opens it and a second Enter keeps it open (focus may have opened it already)', async () => {
        ui(<VerifiedBadge asset={FACTORY}/>);
        press(badge());
        await settle();
        expect(expanded()).toBe('true');
        press(badge());
        await settle();
        expect(expanded()).toBe('true');
    });

    it('a mouse click does not toggle it: hover does the showing', async () => {
        ui(<VerifiedBadge asset={FACTORY}/>);
        mouseClick(badge());
        await settle();
        expect(expanded()).toBe('false');
    });

    it('Enter after a mouse press that ended elsewhere still opens it', async () => {
        ui(<VerifiedBadge asset={FACTORY}/>);
        fireEvent.pointerDown(badge(), {pointerType: 'mouse'});
        press(badge());
        await settle();
        expect(expanded()).toBe('true');
    });

    it('Escape closes it', async () => {
        ui(<VerifiedBadge asset={FACTORY}/>);
        press(badge());
        await settle();
        fireEvent.keyDown(badge(), {key: 'Escape'});
        await settle();
        expect(expanded()).toBe('false');
    });

    it('a tap elsewhere closes it', async () => {
        ui(<><VerifiedBadge asset={FACTORY}/><button type="button">elsewhere</button></>);
        tap(badge());
        await settle();
        fireEvent.pointerDown(screen.getByRole('button', {name: 'elsewhere'}));
        await settle();
        expect(expanded()).toBe('false');
    });

    it('keeps clicks on the badge and on its tip from reaching the row it sits in', async () => {
        const row = vi.fn();
        ui(<div onClick={row}><VerifiedBadge asset={FACTORY} testId="vb"/></div>);
        tap(badge());
        await settle();
        fireEvent.click(screen.getByTestId('vb-tip'));
        expect(row).not.toHaveBeenCalled();
    });

    it('without an asset the tip gives every reason', async () => {
        ui(<VerifiedBadge testId="vb"/>);
        tap(badge());
        await settle();
        expect(screen.getByTestId('vb-tip').textContent).toContain(VERIFIED_SUMMARY);
    });

    it('without info it is a plain pill, not a button, for use inside links', () => {
        ui(<VerifiedBadge info={false} testId="vb"/>);
        expect(screen.queryByRole('button')).toBeNull();
        expect(screen.getByTestId('vb').textContent).toBe('Verified');
    });

    it('the icon variant without info is an image named Verified', () => {
        ui(<VerifiedBadge variant="icon" info={false}/>);
        expect(screen.getByRole('img', {name: 'Verified'})).toBeTruthy();
    });
});

describe('verifiedReason', () => {
    it('says why each kind of coin is verified', () => {
        expect(verifiedReason({type: 'Native'})).toBe("This is the BeeZee chain's own coin.");
        expect(verifiedReason({type: 'IBC', scan: {counterparty: {prettyName: 'Noble'}}}))
            .toBe('Bridged from Noble over the official IBC channel listed in the Cosmos chain registry.');
        expect(verifiedReason({type: 'IBC'})).toBe('Bridged over the official IBC channel listed in the Cosmos chain registry.');
        expect(verifiedReason({type: 'LP'})).toBe('Shares of a liquidity pool on the BZE DEX.');
        expect(verifiedReason({type: 'Factory'})).toMatch(/minting power has been permanently given up and its team is active/);
    });

    it('never claims a bridged coin or BZE gave up minting', () => {
        for (const type of ['Native', 'IBC', 'LP']) expect(verifiedReason({type})).not.toMatch(/minting/);
    });

    it('the disclaimer and the summary say it is no endorsement', () => {
        expect(VERIFIED_DISCLAIMER).toMatch(/not an endorsement or investment advice/);
        expect(VERIFIED_SUMMARY).toContain(VERIFIED_DISCLAIMER);
    });
});
