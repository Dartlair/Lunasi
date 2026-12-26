import { ChangeEvent, InputHTMLAttributes, useLayoutEffect, useRef } from 'react';
import {
  countDigitsBeforeCursor,
  findCursorPosForDigitIndex,
  formatRupiahInputText,
  parseRupiahDigits,
} from '../utils/rupiahFormat';

interface RupiahInputProps
  extends Omit<
    InputHTMLAttributes<HTMLInputElement>,
    'type' | 'inputMode' | 'value' | 'onChange'
  > {
  value: number;
  onValueChange?: (nextValue: number) => void;
  onChange?: (nextValue: number) => void;
  allowEmpty?: boolean;
  max?: number;
}

export function RupiahInput({
  value,
  onValueChange,
  onChange,
  allowEmpty = false,
  max = 100_000_000_000,
  className = '',
  ...rest
}: RupiahInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingCaretDigitsRef = useRef<number | null>(null);

  const formatted = formatRupiahInputText(value, allowEmpty);

  useLayoutEffect(() => {
    const targetDigits = pendingCaretDigitsRef.current;
    const el = inputRef.current;
    if (targetDigits == null || !el || document.activeElement !== el) return;
    pendingCaretDigitsRef.current = null;
    const nextPos = findCursorPosForDigitIndex(formatted, targetDigits);
    try {
      el.setSelectionRange(nextPos, nextPos);
    } catch {
      // ignore selection range errors on unsupported inputs
    }
  }, [formatted]);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const cursor = e.target.selectionStart ?? raw.length;
    pendingCaretDigitsRef.current = countDigitsBeforeCursor(raw, cursor);
    const parsed = Math.min(max, Math.max(0, parseRupiahDigits(raw)));
    onValueChange?.(parsed);
    onChange?.(parsed);
  };

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode="numeric"
      value={formatted}
      onChange={handleChange}
      className={className}
      {...rest}
    />
  );
}
