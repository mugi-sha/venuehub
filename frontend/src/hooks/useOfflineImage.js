import { useCallback, useEffect, useState } from 'react';
import {
  getImageSrcSet,
  getOfflineImageUrl,
  getOptimizedImageUrl,
} from '../utils/media';

/**
 * Image props with an offline fallback.
 *
 * When the original source fails to load (cloud CDN unreachable, no internet,
 * missing asset) the image is swapped for a bundled local photo from
 * /offline/. If that also fails, `showFallback` tells the caller to render its
 * generic placeholder instead. The hook never retries the broken remote URL,
 * which keeps the UI responsive on poor connections.
 */
export const useOfflineImage = (src, preset = 'card') => {
  const [failedOriginal, setFailedOriginal] = useState(null);
  const [failedOffline, setFailedOffline] = useState(null);
  const offlineSrc = src ? getOfflineImageUrl(src) : '';

  useEffect(() => {
    setFailedOriginal(null);
    setFailedOffline(null);
  }, [src]);

  const usingOffline = Boolean(src)
    && failedOriginal === src
    && failedOffline !== src
    && offlineSrc !== src;

  const showFallback = Boolean(src)
    && (failedOffline === src || (failedOriginal === src && offlineSrc === src));

  const handleError = useCallback(() => {
    if (usingOffline) setFailedOffline(src);
    else setFailedOriginal(src);
  }, [src, usingOffline]);

  return {
    usingOffline,
    showFallback,
    imgProps: {
      src: usingOffline ? offlineSrc : getOptimizedImageUrl(src, preset),
      srcSet: usingOffline ? undefined : getImageSrcSet(src, preset),
      onError: handleError,
    },
  };
};

export default useOfflineImage;
