import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export interface ToastMessage {
  id: number;
  type: "success" | "error" | "info";
  text: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null;

  const icon =
    toast.type === "success" ? (
      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
    ) : toast.type === "error" ? (
      <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
    ) : (
      <Info className="w-4 h-4 text-[#C2410C] shrink-0" />
    );

  const borderColor =
    toast.type === "success"
      ? "border-emerald-200 bg-emerald-50 text-emerald-950"
      : toast.type === "error"
      ? "border-red-200 bg-red-50 text-red-950"
      : "border-[#E6E2DA] bg-white text-[#18181B]";

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-16 md:top-20 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md pointer-events-none"
    >
      <div
        className={`pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-xl border shadow-lg text-sm font-medium ${borderColor}`}
      >
        {icon}
        <span className="flex-1 leading-snug">{toast.text}</span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="min-w-[32px] min-h-[32px] -mr-1 rounded-lg flex items-center justify-center opacity-60 hover:opacity-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
