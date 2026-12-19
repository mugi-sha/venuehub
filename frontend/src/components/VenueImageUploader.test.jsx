import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import VenueImageUploader from './VenueImageUploader';
import {
  requestImageUploadAuthorization,
  uploadLocalVenueImages,
  uploadVenueImageDirect,
} from '../services/venueImages';

vi.mock('../services/venueImages', () => ({
  requestImageUploadAuthorization: vi.fn(),
  uploadVenueImageDirect: vi.fn(),
  uploadLocalVenueImages: vi.fn(),
}));

const cloudConfig = {
  enabled: true,
  accepted_types: ['image/jpeg', 'image/png', 'image/webp'],
  max_upload_bytes: 8 * 1024 * 1024,
  max_images_per_venue: 10,
};

const makeFile = (name = 'venue.jpg', type = 'image/jpeg', bytes = 2048) =>
  new File([new Uint8Array(bytes)], name, { type });

const authorization = {
  session_id: 'session-1',
  file_name: 'venue.jpg',
  folder: '/venuehub/venues/101',
  token: 'token-1',
  expire: 1893456000,
  signature: 'signature-1',
  public_key: 'public-key-1',
};

const chooseFile = (container, file) => {
  const input = container.querySelector('input[type="file"]');
  fireEvent.change(input, { target: { files: [file] } });
  return input;
};

describe('VenueImageUploader', () => {
  beforeEach(() => {
    requestImageUploadAuthorization.mockReset();
    uploadVenueImageDirect.mockReset();
    uploadLocalVenueImages.mockReset();
  });

  it('shows a configuration notice and disables uploads when cloud storage is off in production', () => {
    const originalDev = import.meta.env.DEV;
    import.meta.env.DEV = false;

    try {
      render(
        <VenueImageUploader
          venueId={101}
          storageConfig={{ ...cloudConfig, enabled: false }}
        />,
      );

      expect(screen.getByText(/Photo uploads are not configured/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Drag photos here/ })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
    } finally {
      import.meta.env.DEV = originalDev;
    }
  });

  it('rejects files that exceed the configured size limit before uploading', () => {
    const { container } = render(
      <VenueImageUploader
        venueId={101}
        storageConfig={{ ...cloudConfig, max_upload_bytes: 1024 * 1024 }}
      />,
    );

    chooseFile(container, makeFile('huge.jpg', 'image/jpeg', 2 * 1024 * 1024));

    expect(screen.getByRole('alert')).toHaveTextContent('larger than 1 MB');
    expect(requestImageUploadAuthorization).not.toHaveBeenCalled();
    expect(uploadVenueImageDirect).not.toHaveBeenCalled();
  });

  it('rejects unsupported MIME types before uploading', () => {
    const { container } = render(
      <VenueImageUploader venueId={101} storageConfig={cloudConfig} />,
    );

    chooseFile(container, makeFile('document.pdf', 'application/pdf', 1024));

    expect(screen.getByRole('alert')).toHaveTextContent('is not a supported image');
    expect(requestImageUploadAuthorization).not.toHaveBeenCalled();
  });

  it('blocks new uploads when the gallery already has the maximum number of photos', () => {
    const { container } = render(
      <VenueImageUploader
        venueId={101}
        storageConfig={cloudConfig}
        currentCount={10}
        maxImages={10}
      />,
    );

    expect(screen.getByText('Gallery is full')).toBeInTheDocument();
    expect(container.querySelector('input[type="file"]')).toBeDisabled();
  });

  it('requests authorization, uploads directly, and finalizes the image', async () => {
    const onUploaded = vi.fn();
    requestImageUploadAuthorization.mockResolvedValue({
      data: {
        data: {
          folder: '/venuehub/venues/101',
          public_key: 'public-key-1',
          files: [authorization],
        },
      },
    });
    uploadVenueImageDirect.mockResolvedValue({ data: { data: { id: 501 } } });

    const { container } = render(
      <VenueImageUploader
        venueId={101}
        storageConfig={cloudConfig}
        currentCount={0}
        onUploaded={onUploaded}
      />,
    );

    chooseFile(container, makeFile());

    await waitFor(() => expect(uploadVenueImageDirect).toHaveBeenCalledTimes(1));
    expect(requestImageUploadAuthorization).toHaveBeenCalledWith(101, [
      { filename: 'venue.jpg', content_type: 'image/jpeg', size: 2048 },
    ]);
    expect(uploadVenueImageDirect).toHaveBeenCalledWith(
      expect.objectContaining({
        venueId: 101,
        authorization,
        makePrimary: true,
      }),
    );
    await waitFor(() => expect(onUploaded).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('✓ Uploaded')).toBeInTheDocument();
  });

  it('surfaces authorization errors without attempting the remote upload', async () => {
    requestImageUploadAuthorization.mockRejectedValue({
      response: { data: { message: 'This gallery is full.' } },
    });

    const { container } = render(
      <VenueImageUploader venueId={101} storageConfig={cloudConfig} />,
    );

    chooseFile(container, makeFile());

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('This gallery is full.'),
    );
    expect(uploadVenueImageDirect).not.toHaveBeenCalled();
  });

  it('falls back to the local upload endpoint during development when cloud storage is off', async () => {
    uploadLocalVenueImages.mockResolvedValue({ data: { status: 'success' } });
    const onUploaded = vi.fn();

    const { container } = render(
      <VenueImageUploader
        venueId={101}
        storageConfig={{ ...cloudConfig, enabled: false }}
        onUploaded={onUploaded}
      />,
    );

    expect(screen.getByText('Local dev mode')).toBeInTheDocument();
    chooseFile(container, makeFile());

    await waitFor(() => expect(uploadLocalVenueImages).toHaveBeenCalledTimes(1));
    expect(uploadLocalVenueImages).toHaveBeenCalledWith(
      101,
      [expect.any(File)],
      expect.any(Function),
    );
    await waitFor(() => expect(onUploaded).toHaveBeenCalledTimes(1));
  });
});
