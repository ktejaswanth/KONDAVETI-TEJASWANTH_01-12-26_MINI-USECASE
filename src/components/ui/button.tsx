import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2ecc71] focus-visible:ring-offset-2 focus-visible:ring-offset-[#090d0b] disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-[#2ecc71] text-[#051b0e] font-semibold hover:bg-[#3ee082] shadow-[0_0_20px_rgba(46,204,113,0.22)]",
        emerald:
          "bg-[#2ecc71] text-[#051b0e] font-semibold hover:bg-[#3ee082] shadow-[0_0_20px_rgba(46,204,113,0.22)]",
        outline:
          "border border-white/15 bg-white/[0.04] text-slate-100 hover:bg-white/[0.09] hover:border-[#2ecc71]/40",
        secondary:
          "bg-[#16281f] text-[#86efac] border border-[#2ecc71]/25 hover:bg-[#1d3529]",
        ghost: "text-slate-300 hover:bg-white/[0.07] hover:text-white",
        destructive:
          "bg-red-600/90 text-white hover:bg-red-500 shadow-[0_0_16px_rgba(239,68,68,0.22)]",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 rounded-lg px-3 text-xs",
        lg: "h-11 rounded-xl px-6 text-base",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
);
Button.displayName = "Button";
