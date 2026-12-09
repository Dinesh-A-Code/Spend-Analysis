import React from 'react';

/** ₹ amount in Indian grouping with the paise shown in grey, e.g. ₹12,700.00 */
export const Amount: React.FC<{ value: number; className?: string }> = ({ value, className = '' }) => {
  const [rupees, paise] = Math.abs(value).toFixed(2).split('.');
  return (
    <span className={`tabular-nums ${className}`}>
      {value < 0 ? '−' : ''}₹{Number(rupees).toLocaleString('en-IN')}
      <span className="text-[#A1A1AA]">.{paise}</span>
    </span>
  );
};

export default Amount;
