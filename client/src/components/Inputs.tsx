import { useId, useRef, useState, type InputHTMLAttributes, type Ref } from "react";
import { MAX_NAME_LENGTH } from "../../../common/course";

export const numRegex = /^([0-9]+((\.)|(\.[0-9]{0,3}))?)?$/;
/** Letters and digits in any language (with accents), spaces, and a little punctuation. */
export const nameRegex = new RegExp(`^[\\p{L}\\p{M}\\p{N} &'(),.:#/+-]{0,${MAX_NAME_LENGTH}}$`, "u");

type BaseProps = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "onFocus" | "onBlur">;

/**
 * Keeps what the user is typing separate from the saved value, and starts over from the saved value
 * whenever it changes from outside (e.g. moving a row, or a weight reset by the weighting mode).
 */
function useDraft(saved: string) {
  const [draft, setDraft] = useState(saved);
  const [lastSaved, setLastSaved] = useState(saved);
  if (saved !== lastSaved) {
    setLastSaved(saved);
    setDraft(saved);
  }
  return [draft, setDraft] as const;
}

interface TextInputProps extends BaseProps {
  value: string;
  onChange: (value: string) => void;
  /** Keystrokes that would make the text stop matching are ignored. */
  regex: RegExp;
  /** Why some text can't be used (e.g. the name is taken), or null if it can. */
  problem?: (text: string) => string | null;
  ref?: Ref<HTMLInputElement>;
}

/**
 * A text input that only accepts text matching `regex`. Spaces at either end are trimmed when it loses focus.
 *
 * Text with a `problem` can be typed, since it may be on the way to something fine ("Quiz 1" to "Quiz 10"),
 * but it isn't reported, and the reason shows below the input. Leaving the input then brings back the value from
 * before the edit.
 */
export function TextInput({ value, onChange, regex, problem, ...rest }: TextInputProps) {
  const [draft, setDraft] = useDraft(value);
  const valueOnFocus = useRef(value);
  /** The message goes away once the saved value changes from `value` some other way. */
  const [error, setError] = useState<{ message: string; value: string } | null>(null);
  const errorId = useId();
  const shownError = error?.value === value ? error.message : null;

  function update(text: string) {
    if (!regex.test(text)) return;
    setDraft(text);
    const message = problem?.(text) ?? null;
    setError(message === null ? null : { message, value });
    if (message === null) onChange(text);
  }

  function finish() {
    const message = problem?.(draft) ?? null;
    if (message === null) {
      if (draft.trim() !== draft) update(draft.trim());
      return;
    }
    const before = valueOnFocus.current;
    setDraft(before);
    setError({ message: `${message} ${before ? "The previous name was kept." : "Choose a different name."}`, value: before });
    if (before !== value) onChange(before);
  }

  return (
    <>
      <input
        type="text"
        autoComplete="off"
        maxLength={MAX_NAME_LENGTH}
        {...rest}
        value={draft}
        aria-invalid={(problem?.(draft) ?? null) !== null || undefined}
        aria-describedby={shownError ? errorId : undefined}
        onChange={(e) => update(e.target.value)}
        onFocus={() => {
          valueOnFocus.current = value;
        }}
        onBlur={finish}
      />
      {shownError && (
        <span id={errorId} role="alert" className="fieldError">
          {shownError}
        </span>
      )}
    </>
  );
}

type NumberInputProps = BaseProps & {
  /** Keystrokes that would make the text stop matching are ignored. Defaults to a positive decimal with up to 3 places. */
  regex?: RegExp;
} & (
    | { value: number | null; onChange: (value: number | null) => void; allowEmpty: true }
    | { value: number; onChange: (value: number) => void; allowEmpty?: false }
  );

/**
 * A text input for a number. It reports each new number as it's typed.
 * With `allowEmpty`, clearing it reports null. Without it, clearing it reports nothing,
 * and leaving the field shows the saved number again.
 */
export function NumberInput(props: NumberInputProps) {
  // `props` stays whole so that checking props.allowEmpty also narrows props.onChange
  const { value, onChange: _onChange, allowEmpty: _allowEmpty, regex = numRegex, ...rest } = props;
  const saved = value === null ? "" : String(value);
  const [draft, setDraft] = useDraft(saved);

  function update(text: string) {
    if (!regex.test(text)) return;
    setDraft(text);
    if (text !== "") props.onChange(parseFloat(text));
    else if (props.allowEmpty) props.onChange(null);
  }

  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      maxLength={8}
      {...rest}
      value={draft}
      onChange={(e) => update(e.target.value)}
      onBlur={() => {
        // Only if it differs: React can queue an update that changes nothing, and apply it after `saved` next changes
        if (draft !== saved) setDraft(saved);
      }}
    />
  );
}
