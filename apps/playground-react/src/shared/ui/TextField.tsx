import { forwardRef, type InputHTMLAttributes } from 'react';

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, hint, ...rest },
  ref,
) {
  return (
    <label className="field">
      {label}
      <input ref={ref} type="text" {...rest} />
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
});
