"use client";

import { PillActionButton } from "@/components/editor/ai/pill-action-button";
import { useImageUpload } from "@/hooks/use-image-upload";
import { imageUploadReducer } from "@/hooks/use-image-upload-reducer";
import { MAX_IMAGE_FILE_SIZE } from "@/lib/constants";
import { AIPromptData } from "@/types/ai";
import { createCurrentThemePrompt } from "@/utils/ai/ai-prompt";
import { PROMPTS } from "@/utils/ai/prompts";
import { ImageIcon, Palette, Sparkles } from "lucide-react";
import { useEffect, useReducer, useState } from "react";
import { StyleLibraryDialog } from "@/components/editor/ai/style-library-dialog";

export function SuggestedPillActions({
  onThemeGeneration,
  isGeneratingTheme,
}: {
  onThemeGeneration: (promptData: AIPromptData) => void;
  isGeneratingTheme: boolean;
}) {
  const [uploadedImages, dispatch] = useReducer(imageUploadReducer, []);
  const [libraryOpen, setLibraryOpen] = useState(false);

  const {
    fileInputRef,
    handleImagesUpload,
    clearUploadedImages,
    canUploadMore,
    isSomeImageUploading,
  } = useImageUpload({
    maxFiles: 1,
    maxFileSize: MAX_IMAGE_FILE_SIZE,
    images: uploadedImages,
    dispatch,
  });

  // Automatically send prompt when an image is selected and loaded
  useEffect(() => {
    if (uploadedImages.length > 0 && !isSomeImageUploading) {
      const images = uploadedImages.slice(0, 1);
      // 发出去后就清空：maxFiles 为 1 时残留的图片会让「从图片」永久失效
      clearUploadedImages();
      onThemeGeneration({
        content: "", // No text prompt
        mentions: [], // No mentions
        images,
      });
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploadedImages, isSomeImageUploading]);

  const handleSetPrompt = async (prompt: string) => {
    const promptData = createCurrentThemePrompt({ prompt });
    onThemeGeneration(promptData);
  };

  const handleImageButtonClick = () => {
    if (canUploadMore && fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files;
    if (!fileList) return;

    const files = Array.from(fileList);
    handleImagesUpload(files);
  };

  return (
    <>
      <PillActionButton onClick={handleImageButtonClick} disabled={isGeneratingTheme}>
        <input
          type="file"
          accept="image/*"
          multiple={false}
          ref={fileInputRef}
          onChange={handleImageUpload}
          disabled={isGeneratingTheme}
          style={{ display: "none" }}
        />
        <ImageIcon />  从图片
      </PillActionButton>

      {Object.entries(PROMPTS).map(([key, { label, prompt }]) => (
        <PillActionButton
          key={key}
          onClick={() => handleSetPrompt(prompt)}
          disabled={isGeneratingTheme}
        >
          <Sparkles /> {label}
        </PillActionButton>
      ))}

      <PillActionButton onClick={() => setLibraryOpen(true)} disabled={isGeneratingTheme}>
        <Palette /> 更多风格
      </PillActionButton>

      <StyleLibraryDialog
        open={libraryOpen}
        onOpenChange={setLibraryOpen}
        onSelect={(prompt) => void handleSetPrompt(prompt)}
      />
    </>
  );
}
