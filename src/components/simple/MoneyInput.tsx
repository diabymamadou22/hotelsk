import React, { forwardRef } from 'react';
import { formatSpacedNumber } from '../../lib/format';

export interface MoneyInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'type' | 'value' | 'onChange' | 'inputMode'
  > {
  /** Raw numeric string (e.g. "15000") or empty string "". */
  value: string | number;
  /** Called with digits only (e.g. "15000") or "". */
  onValueChange: (rawDigits: string) => void;
  /** Optional suffix displayed inside the right edge (e.g. "FCFA"). */
  suffix?: string;
}

/**
 * Formatted numeric input that inserts a space every 3 digits while typing
 * (e.g. 15 000, 1 250 000) and emits raw digit strings to keep form math simple.
 */
export const MoneyInput = forwardRef<HTMLInputElement, MoneyInputProps>(
  function MoneyInput(
    { value, onValueChange, suffix, className = '', placeholder = '0', ...rest },
    ref
  ) {
    const rawStr =
      value === null || value === undefined ? '' : String(value).replace(/[^\d]/g, '');
    const displayValue = rawStr === '' ? '' : formatSpacedNumber(rawStr);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const cleaned = e.target.value.replace(/[^\d]/g, '');
      onValueChange(cleaned);
    };

    if (suffix) {
      return (
        <div className="relative flex items-center w-full">
          <input
            {...rest}
            ref={ref}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={displayValue}
            onChange={handleChange}
            placeholder={placeholder}
            className={`${className} pr-14`}
          />
          <span className="pointer-events-none absolute right-3 text-[11px] font-semibold text-[#6B7280] select-none">
            {suffix}
          </span>
        </div>
      );
    }

    return (
      <input
        {...rest}
        ref={ref}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={displayValue}
        onChange={handleChange}
        placeholder={placeholder}
        className={className}
      />
    );
  }
);
