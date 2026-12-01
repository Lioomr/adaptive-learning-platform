"use client";
import { cn } from "@/lib/utils";
import { useInstructor } from "@/features/instructor/portal/context";
import { fieldClass } from "@/features/instructor/portal/forms";

/** Rights reference and confirmation fields of the live upload forms (Materials, Semester Preparation). */
export function RightsFields({ confirmed, reference, onConfirmed, onReference, wide = "sm:col-span-3" }: {
  confirmed: boolean;
  reference: string;
  onConfirmed: (value: boolean) => void;
  onReference: (value: string) => void;
  wide?: string;
}) {
  const { t } = useInstructor();
  return <>
    <label className="space-y-1"><span className="text-xs font-semibold text-muted-foreground">{t("Rights reference", "مرجع الحقوق")}</span>
      <input className={cn(fieldClass, "h-10")} placeholder={t("At least 5 characters", "٥ أحرف على الأقل")} value={reference} onChange={e => onReference(e.target.value)} /></label>
    <label className={cn("flex items-start gap-2 text-sm", wide)}><input type="checkbox" className="mt-1 size-4" checked={confirmed} onChange={e => onConfirmed(e.target.checked)} />
      {t("I confirm I have the right to use this material in the course.", "أؤكد أن لدي الحق في استخدام هذه المادة في المقرر.")}</label>
  </>;
}
