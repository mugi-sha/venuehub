import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { InteractiveTrendChart } from './DashboardCharts';

const series = [
  { name: 'Customers', color: '#38bdf8', values: [1, 3, 6] },
  { name: 'Venue owners', color: '#a78bfa', values: [0, 1, 1] },
];

describe('InteractiveTrendChart', () => {
  it('renders real trend values and legend controls', () => {
    render(<InteractiveTrendChart labels={['Oct', 'Nov', 'Dec']} series={series} />);
    expect(screen.getByRole('img', { name: /Customers and Venue owners/ })).toBeInTheDocument();
    const customerButton = screen.getByRole('button', { name: /Customers/ });
    expect(customerButton).toHaveAttribute('aria-pressed', 'true');
  });

  it('toggles a series off when its legend button is clicked', () => {
    render(<InteractiveTrendChart labels={['Oct', 'Nov', 'Dec']} series={series} />);
    const ownerButton = screen.getByRole('button', { name: /Venue owners/ });
    fireEvent.click(ownerButton);
    expect(ownerButton).toHaveAttribute('aria-pressed', 'false');
  });
});
