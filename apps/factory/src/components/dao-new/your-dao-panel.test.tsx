import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { ChakraProvider, defaultSystem } from '@chakra-ui/react'
import { YourDaoPanel } from './your-dao-panel'

const renderPanel = (props: React.ComponentProps<typeof YourDaoPanel>) => render(<ChakraProvider value={defaultSystem}><YourDaoPanel {...props} /></ChakraProvider>)

describe('YourDaoPanel', () => {
    it('lists the host answers, then the flow answers, with names only', () => {
        renderPanel({ leading: [{ label: 'Token', value: 'CTR stakers' }], panel: { rows: [{ label: 'Name', value: 'Hive Council' }, { label: 'Admin', value: 'Hive Council' }] } })
        const rows = screen.getAllByTestId('your-dao-row').map(r => r.textContent)
        expect(rows).toEqual(['TokenCTR stakers', 'NameHive Council', 'AdminHive Council'])
        expect(screen.queryByTestId('your-dao-pay')).not.toBeInTheDocument()
    })

    it('shows what the wallet pays and whether it is enough', () => {
        renderPanel({ leading: [], panel: { rows: [], pay: { fee: '50,000 BZE', holds: '120,000 BZE', enough: true } } })
        const pay = within(screen.getByTestId('your-dao-pay'))
        expect(pay.getByText('50,000 BZE')).toBeInTheDocument()
        expect(pay.getByText(/You hold 120,000 BZE/)).toBeInTheDocument()
        expect(pay.getByText('✓ enough')).toBeInTheDocument()
    })

    it('says not enough, and shows a hint before anything is answered', () => {
        renderPanel({ leading: [], panel: { rows: [], pay: { fee: '50,000 BZE', holds: '1 BZE', enough: false } } })
        expect(screen.getByText('not enough')).toBeInTheDocument()
        expect(screen.getByText('Your answers appear here as you go.')).toBeInTheDocument()
    })
})
