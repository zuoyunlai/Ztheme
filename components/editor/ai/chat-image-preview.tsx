import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from "@/components/ui/revola";
import { cn } from "@/lib/utils";
import { ImageIcon } from "lucide-react";
import Image from "next/image";
import { ComponentProps } from "react";

interface ChatImagePreviewProps extends ComponentProps<typeof Image> {
  name?: string;
}

export function ChatImagePreview({ name, src, className, alt, ...props }: ChatImagePreviewProps) {
  return (
    <ResponsiveDialog onlyDialog>
      <ResponsiveDialogTrigger asChild>
        <div className="group/preview relative isolate size-full cursor-pointer overflow-hidden rounded-lg border-[length:var(--border-width)]">
          <Image
            width={250}
            height={250}
            src={src}
            className={cn(
              "h-auto max-h-[250px] w-auto max-w-[250px] object-cover object-center",
              className
            )}
            alt={alt || "图片预览"}
            title={name}
            {...props}
          />

          <div className="bg-accent/75 text-accent-foreground border-border/50! absolute right-2 bottom-2 z-1 flex items-center justify-end rounded-lg border-[length:var(--border-width)] p-1 opacity-0 backdrop-blur transition-opacity group-hover/preview:opacity-100">
            <ImageIcon className="size-3.5" />
          </div>
        </div>
      </ResponsiveDialogTrigger>

      <ResponsiveDialogContent
        closeButtonClassName="bg-white/10 backdrop-blur-md"
        className="size-fit max-h-[80dvh] overflow-hidden sm:max-w-[80vw]"
      >
        <ResponsiveDialogHeader className="sr-only">
          <ResponsiveDialogTitle>图片预览</ResponsiveDialogTitle>
        </ResponsiveDialogHeader>
        <Image
          src={src}
          width={500}
          height={500}
          alt="查看原图"
          className="size-auto max-h-[80vh] max-w-[80vw] object-contain"
        />
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
