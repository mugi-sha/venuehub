const STATUS_LABELS = {
  waiting: 'Waiting',
  uploading: 'Uploading',
  finalizing: 'Verifying',
  done: 'Uploaded',
  error: 'Failed',
};

const ImageUploadProgress = ({
  fileName,
  progress = 0,
  status = 'uploading',
  error = '',
}) => {
  const safeProgress = Math.min(100, Math.max(0, Math.round(progress)));
  const statusLabel = STATUS_LABELS[status] || status;

  return (
    <div className={`image-upload-progress is-${status}`}>
      <div className="image-upload-progress-head">
        <span className="image-upload-progress-name" title={fileName}>
          {fileName}
        </span>
        <span className="image-upload-progress-status">
          {status === 'error' ? 'Failed' : status === 'done' ? '✓ Uploaded' : `${statusLabel} ${safeProgress}%`}
        </span>
      </div>
      <div
        className="image-upload-progress-track"
        role="progressbar"
        aria-label={`Upload progress for ${fileName}`}
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow={safeProgress}
      >
        <span
          className="image-upload-progress-bar"
          style={{ width: `${status === 'done' ? 100 : safeProgress}%` }}
        />
      </div>
      {error && <p className="image-upload-progress-error">{error}</p>}
    </div>
  );
};

export default ImageUploadProgress;
