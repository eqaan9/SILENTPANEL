import { forwardRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean
  leadingIcon?: ReactNode
  trailing?: ReactNode
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, invalid, leadingIcon, trailing, ...props },
  ref,
) {
  if (!leadingIcon && !trailing) {
    return (
      <input
        ref={ref}
        className={cn('field-input', className)}
        aria-invalid={invalid ? 'true' : props['aria-invalid']}
        {...props}
      />
    )
  }
  return (
    <div className="field-wrap">
      {leadingIcon ? (
        <span className="pointer-events-none absolute left-3 top-1/2 z-[1] -translate-y-1/2 text-muted-foreground [&_svg]:size-4">
          {leadingIcon}
        </span>
      ) : null}
      <input
        ref={ref}
        className={cn('field-input', leadingIcon && 'pl-9', trailing && 'pr-10', className)}
        aria-invalid={invalid ? 'true' : props['aria-invalid']}
        {...props}
      />
      {trailing ? <span className="absolute right-2 top-1/2 z-[1] -translate-y-1/2">{trailing}</span> : null}
    </div>
  )
})

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, invalid, children, ...props },
  ref,
) {
  return (
    <div className="field-wrap" data-select="true">
      <select
        ref={ref}
        className={cn('field-input', className)}
        aria-invalid={invalid ? 'true' : props['aria-invalid']}
        {...props}
      >
        {children}
      </select>
    </div>
  )
})

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, invalid, ...props },
  ref,
) {
  return (
    <textarea
      ref={ref}
      className={cn('field-input', className)}
      aria-invalid={invalid ? 'true' : props['aria-invalid']}
      {...props}
    />
  )
})

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: string
  htmlFor?: string
  hint?: string
  error?: string
  required?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <label className="field-label" htmlFor={htmlFor}>
        {label}
        {required ? <span className="ml-1 text-primary">*</span> : null}
      </label>
      {children}
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="field-hint">{hint}</p>
      ) : null}
    </div>
  )
}
