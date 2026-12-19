import { upload } from '@imagekit/react';
import api from './api';

/**
 * Thin API layer for venue image management. Axios interceptors attach the JWT,
 * and ImageKit credentials are always requested from Flask — never stored here.
 */

export const getImageStorageConfig = () => api.get('/venues/storage/config');

export const getVenueImages = (venueId) => api.get(`/venues/${venueId}/images`);

export const requestImageUploadAuthorization = (venueId, files, replaceImageId = null) => {
  const payload = { files };
  if (replaceImageId) payload.replace_image_id = replaceImageId;
  return api.post(`/venues/${venueId}/images/auth`, payload);
};

export const finalizeVenueImage = (venueId, payload) =>
  api.post(`/venues/${venueId}/images/finalize`, payload);

export const setVenuePrimaryImage = (venueId, imageId) =>
  api.patch(`/venues/${venueId}/images/${imageId}/primary`);

export const reorderVenueImages = (venueId, imageIds) =>
  api.patch(`/venues/${venueId}/images/reorder`, { image_ids: imageIds });

export const deleteVenueImage = (venueId, imageId) =>
  api.delete(`/venues/${venueId}/images/${imageId}`);

export const uploadLocalVenueImages = (venueId, files, onUploadProgress) => {
  const formData = new FormData();
  files.forEach((file) => formData.append('images', file));
  return api.post(`/venues/${venueId}/images`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress,
  });
};

export const adminGetVenueImages = (venueId) => api.get(`/admin/venues/${venueId}/images`);

export const adminModerateVenueImage = (venueId, imageId, status, note) =>
  api.patch(`/admin/venues/${venueId}/images/${imageId}/moderation`, { status, note });

/**
 * Upload one file directly to ImageKit with a server-issued signature, then ask
 * Flask to verify provider metadata and persist the MySQL record.
 */
export const uploadVenueImageDirect = async ({
  venueId,
  file,
  authorization,
  uploadData,
  onProgress,
  makePrimary = false,
  replaceImageId = null,
  abortSignal,
}) => {
  const result = await upload({
    file,
    fileName: authorization.file_name,
    folder: authorization.folder || uploadData.folder,
    token: authorization.token,
    expire: authorization.expire,
    signature: authorization.signature,
    publicKey: authorization.public_key || uploadData.public_key,
    useUniqueFileName: false,
    onProgress,
    abortSignal,
  });

  if (!result || !result.fileId) {
    throw new Error('The upload completed without a file reference. Please try again.');
  }

  const payload = {
    upload_session_id: authorization.session_id,
    file_id: result.fileId,
    make_primary: Boolean(makePrimary),
  };
  if (replaceImageId) payload.replace_image_id = replaceImageId;

  return finalizeVenueImage(venueId, payload);
};
