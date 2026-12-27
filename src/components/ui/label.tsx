"use client"

import * as React from "react"
import * as LabelPrimitive from "@radix-ui/react-label"
import { useTranslation } from "react-i18next"

import { cn } from "@/lib/utils"

// optional: appends a muted "(optional)". Forms mark optional fields only, required ones stay unmarked (same as the app).
function Label({
  className,
  optional = false,
  children,
  ...props
}: React.ComponentProps<typeof LabelPrimitive.Root> & { optional?: boolean }) {
  const { t } = useTranslation()
  return (
    <LabelPrimitive.Root
      data-slot="label"
      className={cn(
        "flex items-center gap-2 text-sm leading-none font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className
      )}
      {...props}
    >
      {optional ? (
        // One inline element, so a wrapping label keeps "(optional)" right after its text
        <span>
          {children} <span className="font-normal text-muted-foreground">({t("common.optional")})</span>
        </span>
      ) : (
        children
      )}
    </LabelPrimitive.Root>
  )
}

export { Label }
