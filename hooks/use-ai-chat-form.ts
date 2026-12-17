"use client";

import { useAILocalDraftStore } from "@/store/ai-local-draft-store";
import { ImageUploadAction, useImageUpload } from "@/hooks/use-image-upload";
import { imageUploadReducer } from "@/hooks/use-image-upload-reducer";
import { MAX_IMAGE_FILES, MAX_IMAGE_FILE_SIZE } from "@/lib/constants";
import { useDocumentDragAndDropIntent } from "@/hooks/use-document-drag-and-drop-intent";
import { convertJSONContentToPromptData } from "@/utils/ai/ai-prompt";
import { readyImagePayloads } from "@/utils/ai/image-upload";
import { JSONContent } from "@tiptap/react";
import { useCallback, useReducer, useEffect, useRef, useTransition } from "react";

export function useAIChatForm() {
  const {
    editorContentDraft,
    setEditorContentDraft,
    clearLocalDraft,
    imagesDraft,
    setImagesDraft,
  } = useAILocalDraftStore();

  const [isInitializing, startTransition] = useTransition();
  const hasInitialized = useRef(false);

  const [uploadedImages, rawDispatch] = useReducer(
    imageUploadReducer,
    [] // Always start with empty array to avoid stale initial state
  );

  // reducer 必须保持纯粹。原来把 zustand 写操作（setImagesDraft）放在 reducer 里，
  // React 会在渲染期调用 reducer（eager 计算下一个 state），于是这个写操作落在
  // ChatInput 的渲染过程中，触发 store 通知 → 报
  // "Cannot update a component (ChatInput) while rendering a different component"。
  // 现在只在「用户动作」时标记需要同步，真正的写盘放到 commit 之后的 effect 里。
  const shouldSyncDraft = useRef(false);
  const dispatch = useCallback((action: ImageUploadAction) => {
    shouldSyncDraft.current =
      action.type === "UPDATE_URL" ||
      action.type === "REMOVE" ||
      action.type === "REMOVE_BY_URL" ||
      action.type === "CLEAR";
    rawDispatch(action);
  }, []);

  useEffect(() => {
    if (!shouldSyncDraft.current) return;
    shouldSyncDraft.current = false;
    setImagesDraft(readyImagePayloads(uploadedImages));
  }, [uploadedImages, setImagesDraft]);

  // Initialize uploadedImages from persisted draft once
  useEffect(() => {
    if (!hasInitialized.current && imagesDraft.length > 0) {
      hasInitialized.current = true;

      startTransition(() => {
        dispatch({
          type: "INITIALIZE",
          payload: imagesDraft.map(({ url }) => ({ url })),
        });
      });
    }
  }, [imagesDraft, dispatch]);

  const {
    fileInputRef,
    handleImagesUpload,
    handleImageRemove,
    clearUploadedImages,
    isSomeImageUploading,
  } = useImageUpload({
    maxFiles: MAX_IMAGE_FILES,
    maxFileSize: MAX_IMAGE_FILE_SIZE,
    images: uploadedImages,
    dispatch,
  });

  const { isUserDragging } = useDocumentDragAndDropIntent();

  const promptData = convertJSONContentToPromptData(
    editorContentDraft || { type: "doc", content: [] }
  );

  const isEmptyPrompt =
    uploadedImages.length === 0 &&
    (!promptData?.content?.trim() || promptData.content.length === 0);

  const handleContentChange = (jsonContent: JSONContent) => {
    setEditorContentDraft(jsonContent);
  };

  return {
    editorContentDraft,
    handleContentChange,
    promptData,
    isEmptyPrompt,
    clearLocalDraft,
    uploadedImages,
    fileInputRef,
    handleImagesUpload,
    handleImageRemove,
    clearUploadedImages,
    isSomeImageUploading,
    isUserDragging,
    isInitializing,
  };
}
