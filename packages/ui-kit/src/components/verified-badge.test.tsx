// @vitest-environment jsdom
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import {ChakraProvider} from '@chakra-ui/react';
import type {ReactNode} from 'react';
import {createHiveGlowSystem} from '../theme';
import {VERIFIED_EXPLANATION, VerifiedBadge} from './verified-badge';

const ui = (node: ReactNode) => render(<ChakraProvider value={createHiveGlowSystem('dex')}>{node}</ChakraProvider>);
const tip = () => screen.queryByText(VERIFIED_EXPLANATION);
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe('VerifiedBadge', () => {
    it('draws the "Verified" pill as a button named Verified, closed at first', () => {
        ui(<VerifiedBadge testId="vb"/>);
        const badge = screen.getByRole('button', {name: 'Verified'});
        expect(badge.textContent).toBe('Verified');
        expect(badge.getAttribute('aria-expanded')).toBe('false');
        expect(tip()).toBeNull();
    });

    it('a tap opens the explanation and a second tap closes it', async () => {
        ui(<VerifiedBadge testId="vb"/>);
        const badge = screen.getByRole('button', {name: 'Verified'});
        fireEvent.pointerDown(badge, {pointerType: 'touch'});
        fireEvent.click(badge);
        await settle();
        expect(badge.getAttribute('aria-expanded')).toBe('true');
        expect(tip()).not.toBeNull();

        fireEvent.pointerDown(badge, {pointerType: 'touch'});
        fireEvent.click(badge);
        await settle();
        expect(badge.getAttribute('aria-expanded')).toBe('false');
    });

    it('a tap elsewhere closes it', async () => {
        ui(<><VerifiedBadge/><button type="button">elsewhere</button></>);
        const badge = screen.getByRole('button', {name: 'Verified'});
        fireEvent.click(badge);
        await settle();
        expect(badge.getAttribute('aria-expanded')).toBe('true');
        fireEvent.pointerDown(screen.getByRole('button', {name: 'elsewhere'}));
        await settle();
        expect(badge.getAttribute('aria-expanded')).toBe('false');
    });

    it('keeps its click from reaching the row it sits in', () => {
        const row = vi.fn();
        ui(<div onClick={row}><VerifiedBadge/></div>);
        fireEvent.click(screen.getByRole('button', {name: 'Verified'}));
        expect(row).not.toHaveBeenCalled();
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

    it('says that Verified is not an endorsement', () => {
        expect(VERIFIED_EXPLANATION).toMatch(/minting power has been permanently given up/);
        expect(VERIFIED_EXPLANATION).toMatch(/not an endorsement or investment advice/);
    });
});
