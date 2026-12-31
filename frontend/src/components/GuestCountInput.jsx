import {
  GUEST_COUNT_ERROR,
  MAX_GUEST_COUNT,
  isDisallowedGuestKey,
  validateGuestCount,
} from '../utils/guestCount';

/**
 * Shared numeric input for one exact expected guest count.
 * Keeps HTML constraints and keyboard/paste guards consistent across
 * the homepage search panel, venue search panel, and sidebar filters.
 */
const GuestCountInput = ({
  value,
  onChange,
  onInvalidInput,
  className = '',
  placeholder = '150',
  ...rest
}) => {
  const reportInvalid = (message) => {
    if (onInvalidInput) onInvalidInput(message);
  };

  const handleKeyDown = (event) => {
    if (isDisallowedGuestKey(event)) {
      event.preventDefault();
      reportInvalid(GUEST_COUNT_ERROR);
      return;
    }
    reportInvalid('');
  };

  const handlePaste = (event) => {
    const pasted = (event.clipboardData || window.clipboardData)?.getData('text') || '';
    const validation = validateGuestCount(pasted);
    if (!validation.valid) {
      event.preventDefault();
      reportInvalid(validation.error);
      return;
    }
    reportInvalid('');
  };

  const handleChange = (event) => {
    const rawValue = event.target.value;
    const validation = validateGuestCount(rawValue);
    reportInvalid(validation.error);
    onChange(rawValue);
  };

  return (
    <input
      type="number"
      inputMode="numeric"
      min="1"
      max={MAX_GUEST_COUNT}
      step="1"
      value={value}
      placeholder={placeholder}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
      className={className}
      {...rest}
    />
  );
};

export default GuestCountInput;
