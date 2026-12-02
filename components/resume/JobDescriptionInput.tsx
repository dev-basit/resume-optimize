"use client";

import type { ReactNode } from "react";
import { MAX_JD_CHARS } from "@/lib/validation";
import { Card, buttonStyles, cx, textareaStyles } from "./ui";

export function JobDescriptionInput({
  value,
  onChange,
  disabled,
  step = 2,
  heightClass = "h-[26rem]",
  title = "Job description",
  description = "Paste the complete posting: title, company, responsibilities, requirements, and nice-to-haves.",
  leading,
  footer,
  className,
  onClear,
  canClear,
  clearLabel = "Clear",
  clearVariant = "ghost",
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  step?: number;
  heightClass?: string;
  title?: string;
  /** Helper text under the title. Pass "" to hide it. */
  description?: string;
  /** Extra fields rendered above the description (e.g. job title). */
  leading?: ReactNode;
  /** Extra content rendered below the description (e.g. actions). */
  footer?: ReactNode;
  className?: string;
  /** Custom Clear action (e.g. also clear related fields). Defaults to clearing the description. */
  onClear?: () => void;
  /** Whether Clear is shown. Defaults to "the description is not empty". */
  canClear?: boolean;
  /** Label for the clear/reset button. */
  clearLabel?: ReactNode;
  /** Button style for the clear/reset button. */
  clearVariant?: "ghost" | "secondary";
}) {
  return (
    <Card
      className={className}
      step={step}
      title={title}
      description={description}
      actions={
        (canClear ?? Boolean(value)) ? (
          <button type="button" className={buttonStyles[clearVariant]} onClick={onClear ?? (() => onChange(""))} disabled={disabled}>
            {clearLabel}
          </button>
        ) : null
      }
    >
      {leading}
      {leading ? (
        <label htmlFor="job-description" className="mb-1.5 block text-sm font-medium text-zinc-800 dark:text-zinc-200">
          Job description
        </label>
      ) : null}
      <textarea
        id="job-description"
        className={cx(textareaStyles, heightClass)}
        value={value}
        maxLength={MAX_JD_CHARS}
        onChange={(e) => onChange(e.target.value)}
        placeholder={"Senior Software Engineer at …\n\nAbout the role …\nResponsibilities …\nRequirements …\nNice to have …"}
        disabled={disabled}
        aria-label="Job description"
      />
      <p className="mt-1.5 text-right text-xs text-zinc-500 dark:text-zinc-400">
        {value.length.toLocaleString()} / {MAX_JD_CHARS.toLocaleString()}
      </p>
      {footer}
    </Card>
  );
}
