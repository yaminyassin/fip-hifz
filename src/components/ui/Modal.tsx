import type { ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/shadcn/button";
import { cn } from "@/lib/utils";

interface ModalProps {
  title: ReactNode;
  onClose: () => void;
  /** Wider or narrower than the default, e.g. "max-w-4xl". */
  className?: string;
  children: ReactNode;
  "data-testid"?: string;
}

/** A dialog over the page, open for as long as it is rendered. Escape, a click
 * next to it and the close button all close it. */
export function Modal({ title, onClose, className, children, ...props }: ModalProps) {
  const { t } = useTranslation();

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Dialog.Content
            {...props}
            aria-describedby={undefined}
            className={cn(
              "relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border-2 bg-background p-6 shadow-lg",
              className
            )}
          >
            <Dialog.Title className="mb-4 pr-10 text-xl font-semibold">{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button
                variant="outline"
                size="sm"
                className="absolute right-4 top-4 h-8 w-8 border-2 p-0"
                aria-label={t("common.close")}
              >
                <X className="h-4 w-4" />
              </Button>
            </Dialog.Close>
            {children}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
