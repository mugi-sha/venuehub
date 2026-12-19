import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ImagePreview from './ImagePreview';
import ImageUploadProgress from './ImageUploadProgress';
import VenueImageCard from './VenueImageCard';
import VenueImageUploader from './VenueImageUploader';
import VenuePrimaryImage from './VenuePrimaryImage';
import {
  deleteVenueImage,
  getImageStorageConfig,
  getVenueImages,
  reorderVenueImages,
  requestImageUploadAuthorization,
  setVenuePrimaryImage,
  uploadVenueImageDirect,
} from '../services/venueImages';
import './VenueImages.css';

const FALLBACK_MAX_BYTES = 8 * 1024 * 1024;
const DEFAULT_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const normalizeMime = (mime) => {
  const value = (mime || '').toLowerCase();
  return value === 'image/jpg' ? 'image/jpeg' : value;
};

const apiErrorMessage = (error, fallback) =>
  error?.response?.data?.message || error?.message || fallback;

const VenueImageManager = ({ venueId, onImagesChanged }) => {
  const [images, setImages] = useState([]);
  const [storageConfig, setStorageConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [previewIndex, setPreviewIndex] = useState(null);
  const [replaceTarget, setReplaceTarget] = useState(null);
  const [replaceProgress, setReplaceProgress] = useState(null);
  const [replacing, setReplacing] = useState(false);

  const replaceInputRef = useRef(null);
  const replaceHideTimer = useRef(null);

  const refreshImages = useCallback(async () => {
    const response = await getVenueImages(venueId);
    const list = Array.isArray(response.data?.data) ? response.data.data : [];
    setImages(list);
    onImagesChanged?.(list.length);
    return list;
  }, [venueId, onImagesChanged]);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError('');
      const [imagesResult, configResult] = await Promise.allSettled([
        getVenueImages(venueId),
        getImageStorageConfig(),
      ]);

      if (cancelled) return;

      if (imagesResult.status === 'fulfilled') {
        const list = Array.isArray(imagesResult.value.data?.data)
          ? imagesResult.value.data.data
          : [];
        setImages(list);
        onImagesChanged?.(list.length);
      } else {
        setError(
          apiErrorMessage(imagesResult.reason, 'Could not load this venue’s photos.'),
        );
      }

      if (configResult.status === 'fulfilled') {
        setStorageConfig(configResult.value.data?.data || null);
      } else {
        setStorageConfig({
          enabled: false,
          accepted_types: DEFAULT_TYPES,
          max_upload_bytes: FALLBACK_MAX_BYTES,
          max_images_per_venue: 10,
        });
        setError((previous) =>
          previous ||
          'Photo storage configuration could not be loaded. Uploads may be unavailable.',
        );
      }

      setLoading(false);
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [venueId, onImagesChanged]);

  useEffect(
    () => () => {
      if (replaceHideTimer.current) window.clearTimeout(replaceHideTimer.current);
    },
    [],
  );

  const counts = useMemo(
    () =>
      images.reduce(
        (accumulator, image) => {
          const status = image.moderation_status || 'approved';
          accumulator.total += 1;
          accumulator[status] = (accumulator[status] || 0) + 1;
          return accumulator;
        },
        { total: 0, approved: 0, pending: 0, rejected: 0 },
      ),
    [images],
  );

  const previewImages = useMemo(
    () =>
      images.map((image) => ({
        src: image.image_url,
        caption: image.caption || image.original_filename || '',
      })),
    [images],
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    setError('');
    try {
      await refreshImages();
    } catch (refreshError) {
      setError(apiErrorMessage(refreshError, 'Could not refresh venue photos.'));
    } finally {
      setRefreshing(false);
    }
  };

  const handleUploaded = async () => {
    setError('');
    try {
      await refreshImages();
      setNotice(
        'Upload complete. New owner photos stay pending until an administrator reviews them.',
      );
    } catch (refreshError) {
      setError(
        apiErrorMessage(
          refreshError,
          'Photos were uploaded, but the gallery could not be refreshed. Use Refresh to reload.',
        ),
      );
    }
  };

  const handleSetPrimary = async (image) => {
    setBusyId(image.id);
    setError('');
    setNotice('');
    try {
      await setVenuePrimaryImage(venueId, image.id);
      await refreshImages();
      setNotice('Cover photo updated.');
    } catch (actionError) {
      setError(apiErrorMessage(actionError, 'Could not update the cover photo.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleMove = async (image, direction) => {
    const index = images.findIndex((entry) => entry.id === image.id);
    const targetIndex = direction === 'up' ? index - 1 : index + 1;

    if (index < 0 || targetIndex <= 0 || targetIndex >= images.length) return;
    if (images[targetIndex]?.is_primary) return;

    const reordered = [...images];
    [reordered[index], reordered[targetIndex]] = [reordered[targetIndex], reordered[index]];

    setBusyId(image.id);
    setError('');
    setNotice('');
    try {
      await reorderVenueImages(venueId, reordered.map((entry) => entry.id));
      await refreshImages();
      setNotice('Gallery order saved.');
    } catch (actionError) {
      setError(apiErrorMessage(actionError, 'Could not reorder the gallery.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setBusyId(target.id);
    setError('');
    setNotice('');
    try {
      await deleteVenueImage(venueId, target.id);
      setDeleteTarget(null);
      setPreviewIndex(null);
      await refreshImages();
      setNotice('Photo deleted.');
    } catch (actionError) {
      setError(apiErrorMessage(actionError, 'Could not delete this photo.'));
    } finally {
      setBusyId(null);
    }
  };

  const beginReplace = (image) => {
    if (busyId || replacing) return;
    setError('');
    setNotice('');
    setReplaceTarget(image);
    replaceInputRef.current?.click();
  };

  const handleReplaceFile = async (file) => {
    const target = replaceTarget;
    if (!file || !target) return;

    const acceptedTypes = storageConfig?.accepted_types?.length
      ? storageConfig.accepted_types.map(normalizeMime)
      : DEFAULT_TYPES;
    const maxBytes = Number(storageConfig?.max_upload_bytes) || FALLBACK_MAX_BYTES;

    if (!file.type || !acceptedTypes.includes(normalizeMime(file.type))) {
      setError('Replacement photos must be JPEG, PNG or WebP images.');
      setReplaceTarget(null);
      return;
    }
    if (file.size > maxBytes) {
      setError(
        `Replacement photos must be ${Math.round(maxBytes / (1024 * 1024))} MB or smaller.`,
      );
      setReplaceTarget(null);
      return;
    }
    if (!storageConfig?.enabled) {
      setError('Cloud photo storage is not configured, so a photo cannot be replaced right now.');
      setReplaceTarget(null);
      return;
    }

    setReplacing(true);
    setReplaceProgress({
      fileName: file.name,
      progress: 2,
      status: 'uploading',
      error: '',
    });

    try {
      const authResponse = await requestImageUploadAuthorization(
        venueId,
        [
          {
            filename: file.name,
            content_type: normalizeMime(file.type),
            size: file.size,
          },
        ],
        target.id,
      );
      const uploadData = authResponse.data?.data || {};
      const authorization = uploadData.files?.[0];
      if (!authorization) {
        throw new Error('The upload authorization was incomplete. Please try again.');
      }

      await uploadVenueImageDirect({
        venueId,
        file,
        authorization,
        uploadData,
        replaceImageId: target.id,
        onProgress: (event) => {
          const total = event?.total || file.size || 0;
          const percent = total ? Math.round((event.loaded / total) * 100) : 0;
          setReplaceProgress((previous) =>
            previous
              ? {
                  ...previous,
                  progress: Math.max(2, Math.min(90, Math.round(percent * 0.9))),
                }
              : previous,
          );
        },
      });

      setReplaceProgress({
        fileName: file.name,
        progress: 100,
        status: 'done',
        error: '',
      });
      await refreshImages();
      setNotice('Photo replaced. The new upload is pending administrator review.');

      if (replaceHideTimer.current) window.clearTimeout(replaceHideTimer.current);
      replaceHideTimer.current = window.setTimeout(() => setReplaceProgress(null), 2500);
    } catch (replaceError) {
      const message = apiErrorMessage(
        replaceError,
        'The replacement photo could not be uploaded. Please try again.',
      );
      setReplaceProgress((previous) =>
        previous ? { ...previous, status: 'error', error: message } : previous,
      );
    } finally {
      setReplacing(false);
      setReplaceTarget(null);
    }
  };

  const storageLabel = storageConfig?.enabled
    ? 'ImageKit cloud storage active'
    : import.meta.env.DEV
      ? 'Local development storage'
      : 'Cloud storage not configured';

  return (
    <section className="glass-card manage-section-card venue-image-manager" data-testid="venue-photo-manager">
      <div className="section-header-flex">
        <div>
          <h2 className="manage-section-heading">📸 Venue Photos</h2>
          <p className="manage-section-subtext">
            Upload gallery photos, choose the cover image, reorder the gallery, and replace or
            delete photos. New owner uploads are reviewed before they appear publicly.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleRefresh}
          disabled={loading || refreshing || Boolean(busyId) || replacing}
        >
          {refreshing ? 'Refreshing…' : '🔄 Refresh'}
        </button>
      </div>

      {error && (
        <div className="venue-image-manager-alert is-error" role="alert">
          <span>⚠ {error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss error">✕</button>
        </div>
      )}

      {notice && (
        <div className="venue-image-manager-alert is-success" role="status">
          <span>✓ {notice}</span>
          <button type="button" onClick={() => setNotice('')} aria-label="Dismiss notice">✕</button>
        </div>
      )}

      <div className="venue-image-summary">
        <span className="venue-image-summary-chip">Total <strong>{counts.total}</strong></span>
        <span className="venue-image-summary-chip is-approved">Approved <strong>{counts.approved}</strong></span>
        <span className="venue-image-summary-chip is-pending">Pending <strong>{counts.pending}</strong></span>
        <span className="venue-image-summary-chip is-rejected">Rejected <strong>{counts.rejected}</strong></span>
        <span className={`venue-image-summary-storage ${storageConfig?.enabled ? 'is-cloud' : ''}`}>
          {storageLabel}
        </span>
      </div>

      <VenueImageUploader
        venueId={venueId}
        storageConfig={storageConfig}
        currentCount={images.length}
        maxImages={storageConfig?.max_images_per_venue || 10}
        onUploaded={handleUploaded}
      />

      <input
        ref={replaceInputRef}
        type="file"
        className="venue-image-file-input"
        accept={(storageConfig?.accepted_types || DEFAULT_TYPES).join(',')}
        onChange={(event) => {
          const [file] = Array.from(event.target.files || []);
          event.target.value = '';
          handleReplaceFile(file);
        }}
        disabled={replacing}
        aria-label="Choose replacement photo"
      />

      {replaceProgress && (
        <div className="venue-image-replace-progress">
          <ImageUploadProgress
            fileName={replaceProgress.fileName}
            progress={replaceProgress.progress}
            status={replaceProgress.status}
            error={replaceProgress.error}
          />
          {replaceProgress.status === 'error' && (
            <button type="button" className="btn btn-secondary btn-xs" onClick={() => setReplaceProgress(null)}>
              Dismiss
            </button>
          )}
        </div>
      )}

      {loading ? (
        <div className="venue-image-manager-loading">
          <div className="loading-spinner"></div>
          <p>Loading venue photos…</p>
        </div>
      ) : images.length === 0 ? (
        <div className="manage-empty-state">
          <div className="empty-micon">📷</div>
          <h3 className="empty-mtitle">No Photos Yet</h3>
          <p className="empty-mtext">
            Add a few high-quality photos so customers can picture their event at your venue.
            The first approved photo becomes the public cover automatically.
          </p>
        </div>
      ) : (
        <div className="venue-image-grid">
          {images.map((image, index) => (
            <VenueImageCard
              key={image.id}
              image={image}
              index={index}
              total={images.length}
              busy={busyId === image.id || replacing}
              onPreview={setPreviewIndex}
              onSetPrimary={handleSetPrimary}
              onMoveUp={(entry) => handleMove(entry, 'up')}
              onMoveDown={(entry) => handleMove(entry, 'down')}
              onDelete={setDeleteTarget}
              onReplace={beginReplace}
            />
          ))}
        </div>
      )}

      {previewIndex !== null && (
        <ImagePreview
          images={previewImages}
          index={previewIndex}
          name="Venue photos"
          onClose={() => setPreviewIndex(null)}
        />
      )}

      {deleteTarget && (
        <div
          className="modal-overlay"
          onClick={() => {
            if (!busyId) setDeleteTarget(null);
          }}
        >
          <div
            className="glass-card modal-content confirmation-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 className="modal-title">Delete this photo?</h3>
            <div className="venue-image-delete-preview">
              <VenuePrimaryImage
                src={deleteTarget.image_url}
                alt={deleteTarget.caption || 'Selected venue photo'}
                preset="thumb"
                sizes="160px"
                fallbackCompact
              />
            </div>
            <p style={{ color: 'var(--text-muted)', margin: '1rem 0' }}>
              This permanently removes the photo from the gallery and cloud storage. This action
              cannot be undone.
            </p>
            <div className="modal-footer-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setDeleteTarget(null)}
                disabled={Boolean(busyId)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger-soft"
                onClick={handleDelete}
                disabled={Boolean(busyId)}
              >
                {busyId ? 'Deleting…' : 'Yes, Delete Photo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default VenueImageManager;
