import { useEffect, useState, type InputHTMLAttributes } from "react";

export const numRegex = /^([0-9]+((\.)|(\.[0-9]{0,3}))?)?$/;
export const nameRegex = /^([0-9a-zA-Z &'(),.:#/+-]){0,40}$/;

type SmartInputValue = string | number | null | undefined;

interface SmartInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "onBlur"> {
  regex: RegExp;
  numeric?: boolean;
  initValue?: SmartInputValue;
  /** Receives a string, or a number/null when `numeric` is set. Returning false rejects the change. */
  handleUpdate(newVal: string | number | null): boolean | void;
}

/** A text input that only accepts values matching `regex`, reporting parsed values upward on each change. */
export default function SmartInput({ regex, numeric, initValue = "", handleUpdate, ...rest }: SmartInputProps) {
  const [value, setValue] = useState<SmartInputValue>(initValue);

  useEffect(() => setValue(initValue), [initValue]);

  function onUpdate(raw: string) {
    if (!regex.test(raw)) return;
    const previous = value;
    setValue(raw);
    const parsed = numeric ? (raw !== "" && !isNaN(Number(raw)) ? parseFloat(raw) : null) : raw;
    if (handleUpdate(parsed) === false) setValue(previous);
  }

  return (
    <input
      type="text"
      inputMode={numeric ? "decimal" : undefined}
      autoComplete="off"
      value={value ?? ""}
      onChange={(e) => onUpdate(e.target.value)}
      onBlur={(e) => {
        const trimmed = e.target.value.trim();
        if (trimmed !== e.target.value) onUpdate(trimmed);
      }}
      maxLength={numeric ? 8 : 40}
      {...rest}
    />
  );
}
