import {ACCEPT_SHORTCUT, SHORTCUT_PARAM, type Shortcut} from '@bze/bze-ui-kit';

// The composer links of this app's routes; ui-kit reads them back (`composerLinkOf`).

export const shortcutHref = (daoId: string, shortcut: Shortcut): string => `/dao/${daoId}/propose?${SHORTCUT_PARAM}=${shortcut}`;

export const acceptShortcutHref = (daoId: string, nominatingId: string): string => `/dao/${daoId}/propose?${SHORTCUT_PARAM}=${ACCEPT_SHORTCUT}&dao=${nominatingId}`;
