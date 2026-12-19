import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import VenueImageCard from './VenueImageCard';

const baseImage = {
  id: 11,
  image_url: 'https://ik.imagekit.io/venuehub/venues/101/photo.jpg',
  caption: 'Garden at dusk',
  moderation_status: 'pending',
  provider: 'imagekit',
  width: 1200,
  height: 800,
  size_bytes: 2048,
  original_filename: 'garden.jpg',
  is_primary: false,
};

describe('VenueImageCard', () => {
  it('marks the cover photo and hides the set-cover action', () => {
    render(<VenueImageCard image={{ ...baseImage, is_primary: true }} isPrimary />);
    expect(screen.getByText('★ Cover')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Set cover' })).not.toBeInTheDocument();
  });

  it('shows moderation status, metadata, and rejection notes', () => {
    render(
      <VenueImageCard
        image={{
          ...baseImage,
          moderation_status: 'rejected',
          moderation_note: 'Blurry photo',
        }}
      />,
    );

    expect(screen.getByText('Rejected')).toBeInTheDocument();
    expect(screen.getByText('Reason: Blurry photo')).toBeInTheDocument();
    expect(screen.getByText(/1200 × 800/)).toBeInTheDocument();
    expect(screen.getByText(/ImageKit/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Set cover' })).toBeDisabled();
  });

  it('invokes owner actions with the image record', () => {
    const onSetPrimary = vi.fn();
    const onReplace = vi.fn();
    const onDelete = vi.fn();
    const onPreview = vi.fn();

    render(
      <VenueImageCard
        image={baseImage}
        index={1}
        total={3}
        onSetPrimary={onSetPrimary}
        onReplace={onReplace}
        onDelete={onDelete}
        onPreview={onPreview}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Set cover' }));
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Preview Garden at dusk' }));

    expect(onSetPrimary).toHaveBeenCalledWith(baseImage);
    expect(onReplace).toHaveBeenCalledWith(baseImage);
    expect(onDelete).toHaveBeenCalledWith(baseImage);
    expect(onPreview).toHaveBeenCalledWith(1);
  });

  it('exposes moderation actions to admins', () => {
    const onModerate = vi.fn();
    const onDelete = vi.fn();
    const adminImage = { ...baseImage, uploaded_by_name: 'Owner One' };

    render(
      <VenueImageCard
        image={adminImage}
        isAdmin
        onModerate={onModerate}
        onDelete={onDelete}
      />,
    );

    expect(screen.getByText('Uploaded by Owner One')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Set cover' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '✓ Approve' }));
    fireEvent.click(screen.getByRole('button', { name: '✕ Reject' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(onModerate).toHaveBeenNthCalledWith(1, adminImage, 'approved');
    expect(onModerate).toHaveBeenNthCalledWith(2, adminImage, 'rejected');
    expect(onDelete).toHaveBeenCalledWith(adminImage);
  });

  it('disables gallery actions while a card is busy', () => {
    render(<VenueImageCard image={baseImage} busy onSetPrimary={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Set cover' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Replace' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move Garden at dusk up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move Garden at dusk down' })).toBeDisabled();
  });
});
