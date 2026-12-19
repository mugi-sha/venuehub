export const formatRwf = (amount) => {
  if (amount === null || amount === undefined || amount === '') {
    return 'Price on request';
  }
  return `RWF ${Number(amount).toLocaleString('en-US')}`;
};

export const formatCompactRwf = (amount) => {
  if (amount === null || amount === undefined || amount === '') {
    return 'On request';
  }
  const value = Number(amount);
  if (value >= 1000000) {
    return `RWF ${(value / 1000000).toFixed(value % 1000000 === 0 ? 0 : 1)}M`;
  }
  if (value >= 1000) {
    return `RWF ${Math.round(value / 1000)}K`;
  }
  return `RWF ${value.toLocaleString('en-US')}`;
};

export const PRICING_META = {
  fixed: {
    label: 'Fixed Price',
    shortLabel: 'FIXED PRICE',
    className: 'pricing-fixed',
    note: 'per event',
  },
  semi_fixed: {
    label: 'Semi-Fixed Price',
    shortLabel: 'SEMI-FIXED PRICE',
    className: 'pricing-semi-fixed',
    note: 'base price + extras',
  },
  negotiable: {
    label: 'Negotiable Price',
    shortLabel: 'NEGOTIABLE PRICE',
    className: 'pricing-negotiable',
    note: 'negotiate with owner',
  },
};

export const getPricingMeta = (pricingType) => PRICING_META[pricingType] || PRICING_META.fixed;

export const PRICE_RANGES = [
  { value: 'under_500k', label: 'Under 500,000', heroLabel: 'Under RWF 500K', min: 0, max: 500000 },
  { value: '500k_1m', label: '500,000 – 1,000,000', heroLabel: 'RWF 500K – 1M', min: 500000, max: 1000000 },
  { value: '1m_2m', label: '1,000,000 – 2,000,000', heroLabel: 'RWF 1M – 2M', min: 1000000, max: 2000000 },
  { value: 'over_2m', label: 'Over 2,000,000', heroLabel: 'Over RWF 2M', min: 2000000, max: null },
];

export const getPriceRange = (value) => PRICE_RANGES.find((range) => range.value === value) || null;

export const getVenueTypeLabel = (venueType) => {
  if (venueType === 'indoor') return 'Indoor';
  if (venueType === 'outdoor') return 'Outdoor';
  return 'Indoor & Outdoor';
};

export const formatEventDate = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

export const formatRating = (rating) => {
  const numeric = Number(rating) || 0;
  return numeric.toFixed(1);
};
