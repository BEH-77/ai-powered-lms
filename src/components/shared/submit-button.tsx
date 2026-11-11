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
}: {
  children: ReactNode;
  pendingLabel?: string;
  variant?: "default" | "outline" | "destructive";
  className?: string;
  name?: string;
  value?: string;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      name={name}
      value={value}
      variant={variant}
      disabled={pending || disabled}
      className={cn(
        "h-10 px-4 text-sm font-semibold",
        variant === "outline" && "bg-card text-primary",
        className
      )}
    >
      {pending ? pendingLabel : children}
    </Button>
  );
}
