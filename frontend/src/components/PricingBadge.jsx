import { getPricingMeta } from '../utils/format';
import './PricingBadge.css';

const PricingBadge = ({ pricingType, variant = 'pill' }) => {
  const meta = getPricingMeta(pricingType);

  return (
    <span className={`pricing-badge pricing-badge-${variant} ${meta.className}`}>
      {meta.label}
    </span>
  );
};

export default PricingBadge;
