"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useClientReady } from "../lib/use-client-ready";

export function PreferencePicker<Value extends string>({ label, icon, values, selected, optionLabel, optionLanguage, onSelect }: {
  label: string;
  icon: ReactNode;
  values: readonly Value[];
  selected: Value;
  optionLabel: (value: Value) => string;
  optionLanguage?: (value: Value) => string;
  onSelect: (value: Value) => void;
}) {
  const ready = useClientReady();
  const disclosure = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);

  useEffect(() => {
    function dismiss(event: PointerEvent) {
      const details = disclosure.current;
      if (details?.open && event.target instanceof Node && !details.contains(event.target)) details.open = false;
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);

  function close() {
    if (disclosure.current) disclosure.current.open = false;
    trigger.current?.focus();
  }

  return (
    <details className="preference-picker" name="appearance-preference" ref={disclosure} onKeyDown={(event) => {
      if (event.key !== "Escape" || !event.currentTarget.open) return;
      event.preventDefault();
      close();
    }}>
      <summary ref={trigger} aria-label={label} title={label}>{icon}</summary>
      <div className="preference-options" role="group" aria-label={label}>
        {values.map((value) => <button type="button" key={value} lang={optionLanguage?.(value)} disabled={!ready}
          aria-pressed={selected === value} onClick={() => {
            close();
            if (value !== selected) onSelect(value);
          }}>
          {optionLabel(value)}
          {selected === value && <span aria-hidden="true" className="preference-check" />}
        </button>)}
      </div>
    </details>
  );
}
