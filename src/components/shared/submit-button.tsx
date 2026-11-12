"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Submit button that disables itself while its form's action is running. */
export function SubmitButton({
  children,
  pendingLabel = "Saving…",
  variant = "default",
  className,
  name,
  value,
  disabled,
  formAction,
  formNoValidate,
}: {
  children: ReactNode;
  pendingLabel?: string;
  variant?: "default" | "outline" | "destructive";
  className?: string;
  name?: string;
  value?: string;
  disabled?: boolean;
  /** For a form with two buttons that do different things (e.g. hint / submit). */
  formAction?: (formData: FormData) => void | Promise<void>;
  formNoValidate?: boolean;
}) {
  const { pending, action } = useFormStatus();
  // With its own action, the button only shows its pending label for its own click.
  const mine = pending && (formAction === undefined || action === formAction);
  return (
    <Button
      type="submit"
      name={name}
      value={value}
      variant={variant}
      formAction={formAction}
      formNoValidate={formNoValidate}
      disabled={pending || disabled}
      className={cn(
        "h-10 px-4 text-sm font-semibold",
        variant === "outline" && "bg-card text-primary",
        className
      )}
    >
      {mine ? pendingLabel : children}
    </Button>
  );
}
