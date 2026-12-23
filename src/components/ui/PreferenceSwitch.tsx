import { useId, type ReactNode } from "react";

type Choice<T> = { value: T; label: string; content: ReactNode };

type PreferenceSwitchProps<T extends string> = {
  label: string;
  options: [Choice<T>, Choice<T>];
  value: T;
  onChange: (value: T) => void;
};

export function PreferenceSwitch<T extends string>({ label, options, value, onChange }: PreferenceSwitchProps<T>) {
  const name = useId();

  return (
    <div className="preference-switch" role="radiogroup" aria-label={label}
      data-second={options[1].value === value}>
      {options.map(option => (
        <label key={option.value} title={option.label}>
          <input type="radio" name={name} value={option.value} aria-label={option.label}
            checked={option.value === value} onChange={() => onChange(option.value)} />
          <span aria-hidden="true">{option.content}</span>
        </label>
      ))}
    </div>
  );
}
