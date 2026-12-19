import { CameraIcon } from './Icons';

const ImageFallback = ({ label = 'Photo coming soon', compact = false, className = '' }) => (
  <div
    className={`image-fallback ${compact ? 'image-fallback-compact' : ''} ${className}`.trim()}
    role="img"
    aria-label={label}
  >
    <CameraIcon size={compact ? 18 : 28} />
    {!compact && <span className="image-fallback-label">{label}</span>}
  </div>
);

export default ImageFallback;
