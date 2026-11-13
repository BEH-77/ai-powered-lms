"use client";

import { useRef, useState, type DragEvent } from "react";
import { Upload } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Drop zone that is also a normal file input (WF-09). It checks the type
 * and size in the browser for quick feedback; the server checks again.
 */
export function FileDrop({
  name,
  accept,
  extensions,
  maxMb,
  label,
}: {
  name: string;
  accept: string;
  extensions: string[];
  maxMb: number;
  label: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  function take(files: FileList | null) {
    const list = Array.from(files ?? []);
    const bad = list.find(
      (file) =>
        !extensions.some((ext) => file.name.toLowerCase().endsWith(`.${ext}`)) ||
        file.size > maxMb * 1024 * 1024
    );
    if (bad) {
      setProblem(`${bad.name} cannot be uploaded: only ${label} files of up to ${maxMb} MB.`);
      setChosen([]);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    setProblem(null);
    setChosen(list.map((file) => file.name));
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setOver(false);
    if (inputRef.current && event.dataTransfer.files.length > 0) {
      inputRef.current.files = event.dataTransfer.files;
      take(event.dataTransfer.files);
    }
  }

  return (
    <div>
      <label
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed px-4 py-7 text-center transition focus-within:ring-3 focus-within:ring-primary/30",
          over ? "border-primary bg-primary/10" : "border-input/70 bg-background hover:border-primary/50"
        )}
      >
        <Upload className="size-5 text-primary" aria-hidden />
        <span className="font-semibold">Drop {label} here</span>
        <span className="text-xs text-muted-foreground">
          or click to choose files · up to {maxMb} MB each
        </span>
        <input
          ref={inputRef}
          type="file"
          name={name}
          accept={accept}
          multiple
          required
          className="sr-only"
          onChange={(event) => take(event.target.files)}
        />
      </label>
      <div aria-live="polite" className="mt-2 text-sm">
        {problem && <p className="text-danger-ink">{problem}</p>}
        {chosen.length > 0 && (
          <p className="text-muted-foreground">
            Ready to upload: <span className="text-foreground">{chosen.join(", ")}</span>
          </p>
        )}
      </div>
    </div>
  );
}
