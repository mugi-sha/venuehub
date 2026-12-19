import { useEffect, useMemo, useRef, useState } from 'react';
import ImageUploadProgress from './ImageUploadProgress';
import {
  requestImageUploadAuthorization,
  uploadLocalVenueImages,
  uploadVenueImageDirect,
} from '../services/venueImages';

const FALLBACK_MAX_BYTES = 8 * 1024 * 1024;
const DEFAULT_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const normalizeMime = (mime) => {
  const value = (mime || '').toLowerCase();
  return value === 'image/jpg' ? 'image/jpeg' : value;
};

const normalizeAcceptedTypes = (types) => {
  if (!Array.isArray(types) || !types.length) return DEFAULT_TYPES;
  return Array.from(new Set(types.map(normalizeMime).filter(Boolean)));
};

const formatMegabytes = (bytes) => `${Math.round(bytes / (1024 * 1024))} MB`;

const createQueueId = () =>
  `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

const apiErrorMessage = (error, fallback) =>
  error?.response?.data?.message || error?.message || fallback;

const VenueImageUploader = ({
  venueId,
  storageConfig,
  currentCount = 0,
  maxImages = 10,
  onUploaded,
}) => {
  const [queue, setQueue] = useState([]);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);

  const inputRef = useRef(null);
  const mountedRef = useRef(true);
  const uploadingRef = useRef(false);
  const queueRef = useRef(queue);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      queueRef.current.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    };
  }, []);

  const acceptedTypes = useMemo(
    () => normalizeAcceptedTypes(storageConfig?.accepted_types),
    [storageConfig?.accepted_types],
  );
  const maxBytes = Number(storageConfig?.max_upload_bytes) || FALLBACK_MAX_BYTES;
  const cloudEnabled = storageConfig?.enabled === true;
  const devFallback = storageConfig?.enabled === false && import.meta.env.DEV;
  const canUpload = Boolean(storageConfig) && (cloudEnabled || devFallback);
  const activeCount = queue.filter((item) =>
    ['waiting', 'uploading', 'finalizing'].includes(item.status),
  ).length;
  const remaining = Math.max(0, Number(maxImages || 10) - currentCount - activeCount);

  const updateItem = (id, patch) => {
    if (!mountedRef.current) return;
    setQueue((previous) =>
      previous.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  };

  const clearFinished = () => {
    if (uploading) return;
    setQueue((previous) => {
      previous.forEach((item) => {
        if ((item.status === 'done' || item.status === 'error') && item.previewUrl) {
          URL.revokeObjectURL(item.previewUrl);
        }
      });
      return previous.filter((item) => item.status !== 'done' && item.status !== 'error');
    });
  };

  const removeItem = (item) => {
    if (uploading) return;
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    setQueue((previous) => previous.filter((entry) => entry.id !== item.id));
  };

  const validateFiles = (files) => {
    if (!canUpload) {
      return 'Photo uploads are not available right now. Ask an administrator to configure image storage.';
    }
    if (files.length > remaining) {
      return remaining === 0
        ? 'This gallery is full. Delete a photo before uploading another.'
        : `You can add ${remaining} more photo${remaining === 1 ? '' : 's'} to this venue.`;
    }

    for (const file of files) {
      if (!file.type || !acceptedTypes.includes(normalizeMime(file.type))) {
        return `"${file.name}" is not a supported image. Use JPEG, PNG or WebP.`;
      }
      if (file.size === 0) {
        return `"${file.name}" is empty. Choose a valid image file.`;
      }
      if (file.size > maxBytes) {
        return `"${file.name}" is larger than ${formatMegabytes(maxBytes)}.`;
      }
    }

    return '';
  };

  const uploadFiles = async (fileList) => {
    if (uploadingRef.current) return;

    const files = Array.from(fileList || []);
    if (!files.length) return;

    const validationError = validateFiles(files);
    if (validationError) {
      setError(validationError);
      return;
    }

    const items = files.map((file) => ({
      id: createQueueId(),
      file,
      previewUrl: URL.createObjectURL(file),
      progress: 0,
      status: 'waiting',
      error: '',
    }));

    setError('');
    setQueue((previous) => [...previous, ...items]);
    uploadingRef.current = true;
    setUploading(true);
    let successCount = 0;

    try {
      if (cloudEnabled) {
        let authorizations = [];
        let authData = {};
        try {
          const authResponse = await requestImageUploadAuthorization(
            venueId,
            items.map(({ file }) => ({
              filename: file.name,
              content_type: normalizeMime(file.type),
              size: file.size,
            })),
          );
          authData = authResponse.data?.data || {};
          authorizations = authData.files || [];
        } catch (authError) {
          const message = apiErrorMessage(
            authError,
            'Could not prepare the photo upload. Please try again.',
          );
          items.forEach((item) => updateItem(item.id, { status: 'error', error: message }));
          setError(message);
          return;
        }

        if (authorizations.length !== items.length) {
          const message = 'The upload authorization was incomplete. Please try again.';
          items.forEach((item) => updateItem(item.id, { status: 'error', error: message }));
          setError(message);
          return;
        }

        for (let index = 0; index < items.length; index += 1) {
          const item = items[index];
          updateItem(item.id, { status: 'uploading', progress: 2, error: '' });

          try {
            await uploadVenueImageDirect({
              venueId,
              file: item.file,
              authorization: authorizations[index],
              uploadData: authData,
              makePrimary: currentCount === 0 && index === 0 && successCount === 0,
              onProgress: (event) => {
                const total = event?.total || item.file.size || 0;
                const percent = total ? Math.round((event.loaded / total) * 100) : 0;
                updateItem(item.id, {
                  status: 'uploading',
                  progress: Math.max(2, Math.min(90, Math.round(percent * 0.9))),
                });
              },
            });

            updateItem(item.id, { status: 'done', progress: 100, error: '' });
            successCount += 1;
          } catch (uploadError) {
            updateItem(item.id, {
              status: 'error',
              error: apiErrorMessage(
                uploadError,
                'The photo could not be uploaded. Please try again.',
              ),
            });
          }
        }
      } else {
        for (const item of items) {
          updateItem(item.id, { status: 'uploading', progress: 2, error: '' });
          try {
            await uploadLocalVenueImages(venueId, [item.file], (progressEvent) => {
              const total = progressEvent.total || item.file.size || 0;
              const percent = total ? Math.round((progressEvent.loaded / total) * 100) : 0;
              updateItem(item.id, {
                status: 'uploading',
                progress: Math.max(2, Math.min(90, Math.round(percent * 0.9))),
              });
            });
            updateItem(item.id, { status: 'done', progress: 100, error: '' });
            successCount += 1;
          } catch (uploadError) {
            updateItem(item.id, {
              status: 'error',
              error: apiErrorMessage(
                uploadError,
                'The photo could not be stored on this server.',
              ),
            });
          }
        }
      }

      if (successCount > 0) {
        onUploaded?.();
      }
    } finally {
      uploadingRef.current = false;
      if (mountedRef.current) setUploading(false);
    }
  };

  const openFilePicker = () => {
    if (!canUpload || uploading || remaining === 0) return;
    inputRef.current?.click();
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setDragging(false);
    if (!canUpload || uploading) return;
    uploadFiles(event.dataTransfer?.files);
  };

  return (
    <section className="venue-image-uploader">
      <div className="venue-image-uploader-head">
        <div>
          <h3>Upload photos</h3>
          <p>
            JPEG, PNG or WebP · up to {formatMegabytes(maxBytes)} each ·{' '}
            {currentCount} / {maxImages} photos used
          </p>
        </div>
        {cloudEnabled && <span className="venue-image-uploader-mode">ImageKit cloud</span>}
        {devFallback && <span className="venue-image-uploader-mode is-local">Local dev mode</span>}
      </div>

      {!storageConfig && (
        <p className="venue-image-uploader-notice">Checking photo storage configuration…</p>
      )}

      {storageConfig && !cloudEnabled && (
        <p className={`venue-image-uploader-notice ${devFallback ? 'is-warning' : 'is-error'}`}>
          {devFallback
            ? 'Cloud storage is not configured. Local development uploads are enabled and stored on this server.'
            : 'Photo uploads are not configured. An administrator must add ImageKit credentials before owners can upload gallery photos.'}
        </p>
      )}

      <div
        className={`venue-image-dropzone ${dragging ? 'is-dragging' : ''} ${!canUpload ? 'is-disabled' : ''}`}
        role="button"
        tabIndex={canUpload && !uploading && remaining > 0 ? 0 : -1}
        aria-disabled={!canUpload || uploading || remaining === 0}
        onClick={openFilePicker}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openFilePicker();
          }
        }}
        onDragEnter={(event) => {
          event.preventDefault();
          if (canUpload && !uploading) setDragging(true);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false);
        }}
        onDrop={handleDrop}
      >
        <input
          ref={inputRef}
          type="file"
          accept={acceptedTypes.join(',')}
          multiple
          className="venue-image-file-input"
          onChange={(event) => {
            uploadFiles(event.target.files);
            event.target.value = '';
          }}
          disabled={!canUpload || uploading || remaining === 0}
        />
        <span className="venue-image-dropzone-icon" aria-hidden="true">📷</span>
        <strong>
          {remaining === 0
            ? 'Gallery is full'
            : uploading
              ? 'Uploading photos…'
              : 'Drag photos here or choose files'}
        </strong>
        <span>
          {remaining === 0
            ? 'Delete a photo to free a slot.'
            : `${remaining} slot${remaining === 1 ? '' : 's'} available. Photos are reviewed before appearing publicly.`}
        </span>
        {canUpload && remaining > 0 && !uploading && (
          <span className="venue-image-browse">Choose photos</span>
        )}
      </div>

      {error && (
        <div className="venue-image-uploader-error" role="alert">
          <span>⚠ {error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss upload error">
            ✕
          </button>
        </div>
      )}

      {queue.length > 0 && (
        <div className="venue-image-upload-queue">
          <div className="venue-image-upload-queue-head">
            <span>Upload activity</span>
            <button type="button" onClick={clearFinished} disabled={uploading}>
              Clear completed
            </button>
          </div>
          {queue.map((item) => (
            <div className="venue-image-upload-row" key={item.id}>
              <img className="venue-image-upload-thumb" src={item.previewUrl} alt="" />
              <ImageUploadProgress
                fileName={item.file.name}
                progress={item.progress}
                status={item.status}
                error={item.error}
              />
              {!uploading && (item.status === 'done' || item.status === 'error') && (
                <button
                  type="button"
                  className="venue-image-upload-remove"
                  onClick={() => removeItem(item)}
                  aria-label={`Remove ${item.file.name} from the upload list`}
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export default VenueImageUploader;
