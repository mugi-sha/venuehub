import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useParams } from 'react-router-dom';
import { describe, it } from 'vitest';

const ParamsDisplay = () => {
  const { venueId } = useParams();
  return <div>{venueId ? venueId : 'no venueId'}</div>;
};

describe('useParams test', () => {
  it('checks venueId with /owner/venues/101/manage?tab=photos', () => {
    render(
      <MemoryRouter initialEntries={['/owner/venues/101/manage?tab=photos']}>
        <ParamsDisplay />
      </MemoryRouter>
    );
    const element = screen.getByText(/101/);
    expect(element).toBeInTheDocument();
  });

  it('checks venueId with /owner/venues/101/manage', () => {
    render(
      <MemoryRouter initialEntries={['/owner/venues/101/manage']}>
        <ParamsDisplay />
      </MemoryRouter>
    );
    const element = screen.getByText(/101/);
    expect(element).toBeInTheDocument();
  });

  it('checks venueId with /owner/venues/101/manage/', () => {
    render(
      <MemoryRouter initialEntries={['/owner/venues/101/manage/']}>
        <ParamsDisplay />
      </MemoryRouter>
    );
    const element = screen.getByText(/101/);
    expect(element).toBeInTheDocument();
  });
});
