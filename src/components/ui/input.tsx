import * as React from "react";
import { cn } from "@/lib/utils";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        "flex h-9 w-full rounded-xl border border-white/15 bg-[#0a100d]/90 px-3 py-1.5 text-sm text-white placeholder:text-slate-500 focus:border-[#2ecc71] focus:outline-none focus:ring-2 focus:ring-[#2ecc71]/25 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
);
Input.displayName = "Input";

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        "flex min-h-[80px] w-full rounded-xl border border-white/15 bg-[#0a100d]/90 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-[#2ecc71] focus:outline-none focus:ring-2 focus:ring-[#2ecc71]/25 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
);
Textarea.displayName = "Textarea";

export type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement>;

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        "flex h-9 w-full rounded-xl border border-white/15 bg-[#0a100d]/95 px-3 py-1.5 text-sm text-white focus:border-[#2ecc71] focus:outline-none focus:ring-2 focus:ring-[#2ecc71]/25 disabled:cursor-not-allowed disabled:opacity-50 [color-scheme:dark]",
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
);
Select.displayName = "Select";
