import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

const ParamsDisplay = () => {
  const { venueId } = useParams();
  return <div>{venueId ? venueId : 'no venueId'}</div>;
};

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/owner/venues/:venueId/manage/*" element={<ParamsDisplay />} />
      </Routes>
    </MemoryRouter>
  );

describe('useParams test', () => {
  it('checks venueId with /owner/venues/101/manage?tab=photos', () => {
    renderAt('/owner/venues/101/manage?tab=photos');
    expect(screen.getByText(/101/)).toBeInTheDocument();
  });

  it('checks venueId with /owner/venues/101/manage', () => {
    renderAt('/owner/venues/101/manage');
    expect(screen.getByText(/101/)).toBeInTheDocument();
  });

  it('checks venueId with /owner/venues/101/manage/', () => {
    renderAt('/owner/venues/101/manage/');
    expect(screen.getByText(/101/)).toBeInTheDocument();
  });
});
