import type { ComponentProps, ReactNode } from "react";
import { inputClass } from "@/components/shared/ui";
import { cn } from "@/lib/utils";

// Form controls with the app's look. Pages use these instead of styling
// <input>, <textarea> and <select> themselves. Pair them with <Field>.

export function TextInput(props: Omit<ComponentProps<"input">, "className">) {
  return <input {...props} className={inputClass} />;
}

export function TextArea(props: Omit<ComponentProps<"textarea">, "className">) {
  return <textarea {...props} className={inputClass} />;
}

export function Select(props: Omit<ComponentProps<"select">, "className">) {
  return <select {...props} className={inputClass} />;
}

/**
 * A ready-made question or choice that submits its form in one click; the
 * form receives it under `name`.
 */
export function PromptButton({
  name,
  value,
  children,
}: {
  name: string;
  value: string;
  children: ReactNode;
}) {
  return (
    <button
      type="submit"
      name={name}
      value={value}
      className="block w-full rounded-lg border bg-background px-3.5 py-2.5 text-left text-sm transition duration-200 outline-none hover:border-primary/40 hover:bg-primary/5 focus-visible:ring-3 focus-visible:ring-primary/30"
    >
      {children}
    </button>
  );
}

/**
 * A checkbox with its label. The default is a full-width row (a resource, a
 * concept); `compact` is a small inline tick such as "Remove".
 */
export function CheckItem({
  id,
  type = "checkbox",
  required,
  name,
  value,
  defaultChecked,
  form,
  disabled,
  compact,
  label,
  description,
}: {
  id: string;
  type?: "checkbox" | "radio";
  required?: boolean;
  name: string;
  value: string;
  defaultChecked?: boolean;
  /** Id of the form the checkbox belongs to when it sits outside it. */
  form?: string;
  disabled?: boolean;
  compact?: boolean;
  label: ReactNode;
  description?: ReactNode;
}) {
  return (
    <label
      htmlFor={id}
      className={cn(
        "cursor-pointer text-sm has-disabled:cursor-default has-disabled:opacity-60",
        compact
          ? "inline-flex items-center gap-2 font-medium text-muted-foreground"
          : "flex items-start gap-3 rounded-lg border bg-background px-3.5 py-2.5 transition hover:border-primary/40 has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:ring-2 has-focus-visible:ring-ring"
      )}
    >
      <input
        type={type}
        required={required}
        id={id}
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        form={form}
        disabled={disabled}
        className={cn("size-4 shrink-0 accent-primary", !compact && "mt-0.5")}
      />
      <span className="min-w-0">
        <span className={cn(!compact && "font-medium")}>{label}</span>
        {description && <span className="block text-xs text-muted-foreground">{description}</span>}
      </span>
    </label>
  );
}
