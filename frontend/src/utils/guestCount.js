// Exact guest-count validation shared by the homepage search panel,
// the venue search panel, and the sidebar filter.

// Existing venue capacity data tops out at 1,500 guests; 10,000 leaves generous
// headroom for larger listings while rejecting absurd values.
export const MAX_GUEST_COUNT = 10000;

export const GUEST_COUNT_ERROR =
  `Please enter a whole number of guests between 1 and ${MAX_GUEST_COUNT.toLocaleString('en-US')}.`;

/**
 * Validate one exact guest count. An empty value means "no guest filter".
 * Returns { valid, value, error } where value is the normalized integer string.
 */
export const validateGuestCount = (rawValue) => {
  const value = String(rawValue ?? '').trim();
  if (!value) {
    return { valid: true, value: '', error: '' };
  }
  if (!/^[0-9]+$/.test(value)) {
    return { valid: false, value: '', error: GUEST_COUNT_ERROR };
  }
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1 || number > MAX_GUEST_COUNT) {
    return { valid: false, value: '', error: GUEST_COUNT_ERROR };
  }
  return { valid: true, value: String(number), error: '' };
};

/** True for single-character keys that cannot belong to a positive integer. */
export const isDisallowedGuestKey = (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  if (event.key && event.key.length !== 1) return false;
  return !/^[0-9]$/.test(event.key || '');
};

export const formatNoVenuesForGuestsMessage = (guestCount) =>
  `No venues currently match your requirement of ${Number(guestCount).toLocaleString('en-US')} guests. Try another guest count or adjust your other search filters.`;
