'use client';

import {Notice, type ProposeBlock} from '@bze/bze-ui-kit';

/** The composer's top when the wallet certainly cannot propose: the same reason as the disabled New proposal button. */
export const ProposeBlockNotice = ({block}: {block: ProposeBlock}) => (
    <div data-testid="propose-blocked" data-cause={block.cause}>
        <Notice status="warning" title={block.title}>{block.message}</Notice>
    </div>
);
