import { useState, useCallback, useRef, useEffect } from "react";
import { useWindowResize } from "./useWindow";
import { useGlobalShortcuts } from "@/hooks";
import { MAX_FILES } from "@/config";
import {
  buildModelHistory,
  extractFileText,
  isImageFile,
  isSupportedUpload,
  withAttachedFileContext,
} from "@/lib/file-extract";
import { useApp } from "@/contexts";
import {
  fetchAIResponse,
  saveConversation,
  getConversationById,
  generateConversationTitle,
  shouldUseLocalAPI,
  MESSAGE_ID_OFFSET,
  generateConversationId,
  generateMessageId,
  generateRequestId,
  getResponseSettings,
  buildOcrUserMessage,
  prepareAccessibilityTextPayload,
  prepareScreenshotPayload,
  ScreenshotTextContext,
  AIResponseActivity,
  AIResponseRoute,
} from "@/lib";
import {
  INTERVIEWER_SPEECH_EVENT,
  withInterviewerContext,
} from "@/lib/interviewer-transcript";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

// Types for completion
interface AttachedFile {
  id: string;
  name: string;
  type: string;
  base64: string;
  size: number;
  /** Extracted document text (PDF/DOCX/CSV/ZIP/...); re-injected into
      model history on follow-ups so the file stays in context. */
  extractedText?: string;
  extractionNote?: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: number;
  attachedFiles?: AttachedFile[];
}

interface ChatConversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

interface CompletionState {
  input: string;
  response: string;
  isLoading: boolean;
  error: string | null;
  notice: string | null;
  attachedFiles: AttachedFile[];
  // Most recent image, pinned so follow-ups keep visual context.
  contextImages: AttachedFile[];
  ocrContexts: ScreenshotTextContext[];
  responseActivities: AIResponseActivity[];
  responseRoute: AIResponseRoute | null;
  currentConversationId: string | null;
  conversationHistory: ChatMessage[];
}

export const useCompletion = () => {
  const {
    selectedAIProvider,
    allAiProviders,
    systemPrompt,
    screenshotConfiguration,
    setScreenshotConfiguration,
    onSetSelectedAIProvider,
  } = useApp();
  const globalShortcuts = useGlobalShortcuts();

  const [state, setState] = useState<CompletionState>({
    input: "",
    response: "",
    isLoading: false,
    error: null,
    notice: null,
    attachedFiles: [],
    contextImages: [],
    ocrContexts: [],
    responseActivities: [],
    responseRoute: null,
    currentConversationId: null,
    conversationHistory: [],
  });
  const [micOpen, setMicOpen] = useState(false);
  const [enableVAD, setEnableVAD] = useState(false);
  const [messageHistoryOpen, setMessageHistoryOpen] = useState(false);
  const [isFilesPopoverOpen, setIsFilesPopoverOpen] = useState(false);
  const [isScreenshotLoading, setIsScreenshotLoading] = useState(false);
  const [keepEngaged, setKeepEngaged] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const isProcessingScreenshotRef = useRef(false);
  const screenshotConfigRef = useRef(screenshotConfiguration);
  const hasCheckedPermissionRef = useRef(false);
  const screenshotInitiatedByThisContext = useRef(false);
  const submittingRef = useRef(false);

  const { resizeWindow } = useWindowResize();

  useEffect(() => {
    screenshotConfigRef.current = screenshotConfiguration;
  }, [screenshotConfiguration]);

  useEffect(() => {
    const isThinking = state.isLoading || isScreenshotLoading;
    if (isThinking) {
      document.body.setAttribute("data-phantom-thinking", "true");
    } else {
      document.body.removeAttribute("data-phantom-thinking");
    }

    return () => {
      document.body.removeAttribute("data-phantom-thinking");
    };
  }, [state.isLoading, isScreenshotLoading]);

  const scrollAreaRef = useRef<HTMLDivElement>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const currentRequestIdRef = useRef<string | null>(null);

  const setInput = useCallback((value: string) => {
    setState((prev) => ({ ...prev, input: value }));
  }, []);

  const setResponse = useCallback((value: string) => {
    setState((prev) => ({ ...prev, response: value }));
  }, []);

  const appendResponseActivity = useCallback((activity: AIResponseActivity) => {
    setState((prev) => ({
      ...prev,
      responseActivities: [...prev.responseActivities, activity].slice(-6),
    }));
  }, []);

  const setResponseRoute = useCallback((route: AIResponseRoute | null) => {
    setState((prev) => ({
      ...prev,
      responseRoute: route,
    }));
  }, []);

  const addFile = useCallback(async (file: File) => {
    try {
      if (!isSupportedUpload(file)) {
        throw new Error(
          `".${file.name.split(".").pop() || "?"}" files aren't supported yet. Supported: images, PDF, DOCX, XLSX, PPTX, CSV/TSV, ZIP, and text/code files.`
        );
      }
      // Images go to the model as images. Documents are extracted to text
      // once here; the text is stored on the message and re-injected into
      // the model history on every follow-up, so context is never lost.
      const attachedFile: AttachedFile = isImageFile(file)
        ? {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            name: file.name,
            type: file.type,
            base64: await fileToBase64(file),
            size: file.size,
          }
        : await extractFileText(file).then((extracted) => ({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            name: file.name,
            type: file.type,
            // Extracted text is the payload; don't bloat the DB with the
            // original binary as base64.
            base64: "",
            size: file.size,
            extractedText: extracted.text,
            extractionNote: extracted.note,
          }));

      setState((prev) => ({
        ...prev,
        error: null,
        notice: attachedFile.extractedText
          ? `${file.name} attached (${attachedFile.extractionNote}). It stays in context for follow-up questions in this chat.`
          : prev.notice,
        attachedFiles: [...prev.attachedFiles, attachedFile].slice(0, MAX_FILES),
      }));
    } catch (error) {
      console.error("Failed to process file:", error);
      setState((prev) => ({
        ...prev,
        error:
          error instanceof Error
            ? error.message
            : `Could not read "${file.name}".`,
      }));
    }
  }, []);

  const removeFile = useCallback((fileId: string) => {
    setState((prev) => ({
      ...prev,
      attachedFiles: prev.attachedFiles.filter((f) => f.id !== fileId),
    }));
  }, []);

  const clearFiles = useCallback(() => {
    setState((prev) => ({ ...prev, attachedFiles: [], ocrContexts: [] }));
  }, []);

  const clearImageContext = useCallback(() => {
    setState((prev) => ({ ...prev, contextImages: [] }));
  }, []);

  const submit = useCallback(
    async (
      speechText?: string,
      transientFiles: AttachedFile[] = [],
      transientOcrContexts: ScreenshotTextContext[] = [],
      transientNotice: string | null = null
    ) => {
      const activeFiles = transientFiles.length
        ? transientFiles
        : state.attachedFiles;
      const input =
        speechText ||
        state.input ||
        (activeFiles.length
          ? "Analyze the attached file(s) and summarize the key points."
          : "");
      const activeOcrContexts = transientOcrContexts.length
        ? transientOcrContexts
        : state.ocrContexts;
      const inputWithOcr = buildOcrUserMessage(input, activeOcrContexts);

      if (!input.trim() || submittingRef.current) {
        return;
      }
      submittingRef.current = true;
      let requestId = "";

      try {
        if (speechText) {
          setState((prev) => ({
            ...prev,
            input: speechText,
          }));
        }

        // Generate unique request ID
        requestId = generateRequestId();
        currentRequestIdRef.current = requestId;

        // Cancel any existing request
        if (abortControllerRef.current) {
          abortControllerRef.current.abort();
        }

        abortControllerRef.current = new AbortController();
        const signal = abortControllerRef.current.signal;

        try {
          // Prepare message history for the AI
          const messageHistory = buildModelHistory(state.conversationHistory);

          // New images win. With no new image or screen-text context, resend
          // the pinned image so follow-ups keep visual context instead of
          // sticking to the first answer.
          const newImageFiles = activeFiles.filter((file) =>
            file.type.startsWith("image/")
          );
          const usingPinnedContext =
            newImageFiles.length === 0 &&
            activeOcrContexts.length === 0 &&
            state.contextImages.length > 0;
          const imagesBase64 = (
            newImageFiles.length ? newImageFiles : usingPinnedContext ? state.contextImages : []
          ).map((file) => file.base64);
          const userMessageForModel = withAttachedFileContext(
            usingPinnedContext
              ? `${inputWithOcr}\n\n[Context: the attached image is the same image from earlier in this conversation. Use it to answer this follow-up.]`
              : inputWithOcr,
            activeFiles
          );
          let imageOcrText = "";

          let fullResponse = "";

          const useLocalAPI = await shouldUseLocalAPI();
          // Check if AI provider is configured
          if (!selectedAIProvider.provider && !useLocalAPI) {
            setState((prev) => ({
              ...prev,
              isLoading: false,
              notice: null,
              error:
                "No AI provider is configured. Open Dev Space and add your API key and model name.",
            }));
            return;
          }

          const provider = allAiProviders.find(
            (p) => p.id === selectedAIProvider.provider
          );
          if (!provider && !useLocalAPI) {
            setState((prev) => ({
              ...prev,
              isLoading: false,
              notice: null,
              error: "The selected AI provider is no longer available.",
            }));
            return;
          }

          // Clear previous response and set loading state
          setState((prev) => ({
            ...prev,
            isLoading: true,
            error: null,
            notice: transientNotice,
            response: "",
            responseActivities: [],
            responseRoute: null,
          }));

          try {
            // Use the fetchAIResponse function with signal
            for await (const chunk of fetchAIResponse({
              provider: useLocalAPI ? undefined : provider,
              selectedProvider: selectedAIProvider,
              systemPrompt: withInterviewerContext(systemPrompt),
              history: messageHistory,
              userMessage: userMessageForModel,
              imagesBase64,
              signal,
              onFallbackActivity: appendResponseActivity,
              onResolvedRoute: setResponseRoute,
              onResolvedSelectedProvider: onSetSelectedAIProvider,
              onImageOcrText: (ocrText) => {
                imageOcrText = ocrText;
              },
            })) {
              // Only update if this is still the current request
              if (currentRequestIdRef.current !== requestId) {
                return; // Request was superseded, stop processing
              }

              // Check if request was aborted
              if (signal.aborted) {
                return; // Request was cancelled, stop processing
              }

              fullResponse += chunk;
              setState((prev) => ({
                ...prev,
                response: prev.response + chunk,
              }));
            }
          } catch (e: any) {
            // Only show error if this is still the current request and not aborted
            if (currentRequestIdRef.current === requestId && !signal.aborted) {
              setState((prev) => ({
                ...prev,
                isLoading: false,
                notice: null,
                error: e.message || "An error occurred",
              }));
            }
            return;
          }

          // Only proceed if this is still the current request
          if (currentRequestIdRef.current !== requestId || signal.aborted) {
            return;
          }

          if (fullResponse) {
            // If the image had to be read with OCR, save that text into the
            // user message so later follow-ups still have it in history.
            const ocrAlreadyInHistory =
              imageOcrText &&
              state.conversationHistory.some((msg) =>
                msg.content.includes(imageOcrText.slice(0, 200))
              );
            const savedUserMessage =
              imageOcrText && !ocrAlreadyInHistory
                ? `${inputWithOcr}\n\n[Text read from the attached image by OCR]\n"""\n${imageOcrText}\n"""`
                : inputWithOcr;

            // isLoading stays true until the save finishes, so a fast
            // follow-up cannot race stale conversation history.
            await saveCurrentConversation(
              savedUserMessage,
              fullResponse,
              activeFiles.length ? activeFiles : []
            );
            setState((prev) => ({
              ...prev,
              isLoading: false,
              input: "",
              attachedFiles: [],
              contextImages: newImageFiles.length
                ? [newImageFiles[newImageFiles.length - 1]]
                : prev.contextImages,
              ocrContexts: [],
            }));
          } else {
            setState((prev) => ({ ...prev, isLoading: false }));
          }

          // Focus input after AI response is complete
          setTimeout(() => {
            inputRef.current?.focus();
          }, 100);
        } catch (error) {
          // Only show error if not aborted
          if (!signal?.aborted && currentRequestIdRef.current === requestId) {
            setState((prev) => ({
              ...prev,
              error: error instanceof Error ? error.message : "An error occurred",
              isLoading: false,
              notice: null,
            }));
          }
        }
      } finally {
        // Only release the guard if this request still owns it; a cancel or
        // a newer request may already have taken over.
        if (currentRequestIdRef.current === requestId) {
          submittingRef.current = false;
        }
      }
    },
    [
      state.input,
      state.attachedFiles,
      state.contextImages,
      state.ocrContexts,
      selectedAIProvider,
      allAiProviders,
      systemPrompt,
      state.conversationHistory,
      appendResponseActivity,
      setResponseRoute,
      onSetSelectedAIProvider,
    ]
  );

  const cancel = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    currentRequestIdRef.current = null;
    submittingRef.current = false;
    setState((prev) => ({ ...prev, isLoading: false }));
  }, []);

  const reset = useCallback(() => {
    // Don't reset if keep engaged mode is active
    if (keepEngaged) {
      return;
    }
    cancel();
    setState((prev) => ({
      ...prev,
      input: "",
      response: "",
      error: null,
      notice: null,
      attachedFiles: [],
      contextImages: [],
      ocrContexts: [],
    }));
  }, [cancel, keepEngaged]);

  // Helper function to convert file to base64
  const fileToBase64 = useCallback(async (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const base64 = (reader.result as string)?.split(",")[1] || "";
        resolve(base64);
      };
      reader.onerror = reject;
    });
  }, []);

  // Note: saveConversation, getConversationById, and generateConversationTitle
  // are now imported from lib/database/chat-history.action.ts

  const loadConversation = useCallback((conversation: ChatConversation) => {
    // Restore the most recent image in the conversation as pinned context.
    let restoredContextImages: AttachedFile[] = [];
    for (let i = conversation.messages.length - 1; i >= 0; i -= 1) {
      const files = (conversation.messages[i].attachedFiles || []).filter(
        (file) => file.type?.startsWith("image/") && file.base64
      );
      if (files.length) {
        restoredContextImages = [files[files.length - 1]];
        break;
      }
    }
    setState((prev) => ({
      ...prev,
      currentConversationId: conversation.id,
      conversationHistory: conversation.messages,
      input: "",
      response: "",
      error: null,
      notice: null,
      isLoading: false,
      attachedFiles: [],
      contextImages: restoredContextImages,
      ocrContexts: [],
      responseActivities: [],
    }));
  }, []);

  const startNewConversation = useCallback(() => {
    setState((prev) => ({
      ...prev,
      currentConversationId: null,
      conversationHistory: [],
      input: "",
      response: "",
      error: null,
      notice: null,
      isLoading: false,
      attachedFiles: [],
      contextImages: [],
      ocrContexts: [],
      responseActivities: [],
    }));
  }, []);

  const saveCurrentConversation = useCallback(
    async (
      userMessage: string,
      assistantResponse: string,
      _attachedFiles: AttachedFile[]
    ) => {
      // Validate inputs
      if (!userMessage || !assistantResponse) {
        console.error("Cannot save conversation: missing message content");
        return;
      }

      const conversationId =
        state.currentConversationId || generateConversationId("chat");
      const timestamp = Date.now();

      const userMsg: ChatMessage = {
        id: generateMessageId("user", timestamp),
        role: "user",
        content: userMessage,
        timestamp,
        attachedFiles:
          _attachedFiles.length > 0 ? [..._attachedFiles] : undefined,
      };

      const assistantMsg: ChatMessage = {
        id: generateMessageId("assistant", timestamp + MESSAGE_ID_OFFSET),
        role: "assistant",
        content: assistantResponse,
        timestamp: timestamp + MESSAGE_ID_OFFSET,
      };

      const newMessages = [...state.conversationHistory, userMsg, assistantMsg];

      // Get existing conversation if updating
      let existingConversation = null;
      if (state.currentConversationId) {
        try {
          existingConversation = await getConversationById(
            state.currentConversationId
          );
        } catch (error) {
          console.error("Failed to get existing conversation:", error);
        }
      }

      const title =
        state.conversationHistory.length === 0
          ? generateConversationTitle(userMessage)
          : existingConversation?.title ||
            generateConversationTitle(userMessage);

      const conversation: ChatConversation = {
        id: conversationId,
        title,
        messages: newMessages,
        createdAt: existingConversation?.createdAt || timestamp,
        updatedAt: timestamp,
      };

      try {
        await saveConversation(conversation);

        setState((prev) => ({
          ...prev,
          currentConversationId: conversationId,
          conversationHistory: newMessages,
        }));
      } catch (error) {
        console.error("Failed to save conversation:", error);
        // Show error to user
        setState((prev) => ({
          ...prev,
          error: "Failed to save conversation. Please try again.",
          notice: null,
        }));
      }
    },
    [state.currentConversationId, state.conversationHistory]
  );

  const saveInterviewAnswer = useCallback(
    async (answer: string) => {
      const conversationId =
        state.currentConversationId || generateConversationId("chat");
      const timestamp = Date.now();

      const assistantMsg: ChatMessage = {
        id: generateMessageId("assistant", timestamp),
        role: "assistant",
        content: answer,
        timestamp,
      };
      const newMessages = [...state.conversationHistory, assistantMsg];

      let existingConversation = null;
      if (state.currentConversationId) {
        try {
          existingConversation = await getConversationById(
            state.currentConversationId
          );
        } catch (error) {
          console.error("Failed to get existing conversation:", error);
        }
      }

      const conversation: ChatConversation = {
        id: conversationId,
        title:
          existingConversation?.title ||
          `Interview ${new Date(timestamp).toLocaleString([], {
            dateStyle: "medium",
            timeStyle: "short",
          })}`,
        messages: newMessages,
        createdAt: existingConversation?.createdAt || timestamp,
        updatedAt: timestamp,
      };

      try {
        await saveConversation(conversation);
        setState((prev) => ({
          ...prev,
          currentConversationId: conversationId,
          conversationHistory: newMessages,
        }));
      } catch (error) {
        console.error("Failed to save interview answer:", error);
      }
    },
    [state.currentConversationId, state.conversationHistory]
  );

  // Interviewer questions are sent to the model but never shown or saved;
  // only the streamed answer is displayed and persisted.
  const answerInterviewerSpeech = useCallback(
    async (transcription: string) => {
      const question = transcription.trim();
      if (!question) return;

      const requestId = generateRequestId();
      currentRequestIdRef.current = requestId;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      abortControllerRef.current = new AbortController();
      const signal = abortControllerRef.current.signal;

      const useLocalAPI = await shouldUseLocalAPI();
      const provider = allAiProviders.find(
        (p) => p.id === selectedAIProvider.provider
      );
      if (!useLocalAPI && (!selectedAIProvider.provider || !provider)) {
        setState((prev) => ({
          ...prev,
          isLoading: false,
          notice: null,
          error:
            "No AI provider is configured. Open Dev Space and add your API key and model name.",
        }));
        return;
      }

      setState((prev) => ({
        ...prev,
        isLoading: true,
        error: null,
        notice: null,
        response: "",
        responseActivities: [],
        responseRoute: null,
      }));

      const messageHistory = buildModelHistory(state.conversationHistory);

      let fullResponse = "";
      try {
        for await (const chunk of fetchAIResponse({
          provider: useLocalAPI ? undefined : provider,
          selectedProvider: selectedAIProvider,
          systemPrompt: withInterviewerContext(systemPrompt),
          history: messageHistory,
          userMessage: `The interviewer just said: "${question}"\n\nReply with exactly what I should say back, in first person, ready to speak aloud.`,
          imagesBase64: [],
          signal,
          onFallbackActivity: appendResponseActivity,
          onResolvedRoute: setResponseRoute,
          onResolvedSelectedProvider: onSetSelectedAIProvider,
        })) {
          if (currentRequestIdRef.current !== requestId || signal.aborted) {
            return;
          }
          fullResponse += chunk;
          setState((prev) => ({
            ...prev,
            response: prev.response + chunk,
          }));
        }
      } catch (e: any) {
        if (currentRequestIdRef.current === requestId && !signal.aborted) {
          setState((prev) => ({
            ...prev,
            isLoading: false,
            notice: null,
            error: e?.message || "An error occurred",
          }));
        }
        return;
      }

      if (currentRequestIdRef.current !== requestId || signal.aborted) {
        return;
      }

      setState((prev) => ({ ...prev, isLoading: false }));

      if (fullResponse) {
        await saveInterviewAnswer(fullResponse);
      }
    },
    [
      selectedAIProvider,
      allAiProviders,
      systemPrompt,
      state.conversationHistory,
      appendResponseActivity,
      setResponseRoute,
      onSetSelectedAIProvider,
      saveInterviewAnswer,
    ]
  );

  const answerInterviewerSpeechRef = useRef(answerInterviewerSpeech);
  answerInterviewerSpeechRef.current = answerInterviewerSpeech;

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;

    listen<string>(INTERVIEWER_SPEECH_EVENT, (event) => {
      void answerInterviewerSpeechRef.current(String(event.payload || ""));
    }).then((fn) => {
      if (disposed) {
        fn();
      } else {
        unlisten = fn;
      }
    });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  // Listen for conversation events from the main ChatHistory component
  useEffect(() => {
    const handleConversationSelected = async (event: any) => {
      console.log(event, "event");
      // Only the conversation ID is passed through the event
      const { id } = event.detail;
      console.log(id, "id");
      if (!id || typeof id !== "string") {
        console.error("No conversation ID provided");
        setState((prev) => ({
          ...prev,
          error: "Invalid conversation selected",
          notice: null,
        }));
        return;
      }
      console.log(id, "id");
      try {
        // Fetch the full conversation from SQLite
        const conversation = await getConversationById(id);

        if (conversation) {
          loadConversation(conversation);
        } else {
          console.error(`Conversation ${id} not found in database`);
          setState((prev) => ({
            ...prev,
            error: "Conversation not found. It may have been deleted.",
            notice: null,
          }));
        }
      } catch (error) {
        console.error("Failed to load conversation:", error);
        setState((prev) => ({
          ...prev,
          error: "Failed to load conversation. Please try again.",
          notice: null,
        }));
      }
    };

    const handleNewConversation = () => {
      startNewConversation();
    };

    const handleConversationDeleted = (event: any) => {
      const deletedId = event.detail;
      // If the currently active conversation was deleted, start a new one
      if (state.currentConversationId === deletedId) {
        startNewConversation();
      }
    };

    const handleStorageChange = async (e: StorageEvent) => {
      if (e.key === "phantom-conversation-selected" && e.newValue) {
        try {
          const data = JSON.parse(e.newValue);
          const { id } = data;
          if (id && typeof id === "string") {
            const conversation = await getConversationById(id);
            if (conversation) {
              loadConversation(conversation);
            }
          }
        } catch (error) {
          console.error("Failed to parse conversation selection:", error);
        }
      }
    };

    window.addEventListener("conversationSelected", handleConversationSelected);
    window.addEventListener("newConversation", handleNewConversation);
    window.addEventListener("conversationDeleted", handleConversationDeleted);
    window.addEventListener("storage", handleStorageChange);

    return () => {
      window.removeEventListener(
        "conversationSelected",
        handleConversationSelected
      );
      window.removeEventListener("newConversation", handleNewConversation);
      window.removeEventListener(
        "conversationDeleted",
        handleConversationDeleted
      );
      window.removeEventListener("storage", handleStorageChange);
    };
  }, [loadConversation, startNewConversation, state.currentConversationId]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const remaining = Math.max(0, MAX_FILES - state.attachedFiles.length);
    files.slice(0, remaining).forEach((file) => {
      void addFile(file);
    });
    if (files.length > remaining) {
      setState((prev) => ({
        ...prev,
        error: `You can only upload ${MAX_FILES} files`,
      }));
    }

    // Reset input so same file can be selected again
    e.target.value = "";
  };

  const handleScreenshotSubmit = useCallback(
    async (base64: string, prompt?: string) => {
      // Auto-submit shares the submit guard so it cannot race a follow-up.
      if (prompt && submittingRef.current) {
        return;
      }
      if (prompt) {
        submittingRef.current = true;
      }
      let screenshotRequestId = "";
      const config = screenshotConfigRef.current;
      if (
        state.attachedFiles.length >= MAX_FILES &&
        config.payloadMode !== "ocr_text"
      ) {
        setState((prev) => ({
          ...prev,
          error: `You can only upload ${MAX_FILES} files`,
          notice: null,
        }));
        if (prompt) {
          submittingRef.current = false;
        }
        return;
      }

      try {
        const payload = await prepareScreenshotPayload(base64, config);

        if (prompt) {
          const attachedFile: AttachedFile | null =
            payload.kind === "image"
              ? {
                  id: Date.now().toString(),
                  name: `screenshot_${Date.now()}.png`,
                  type: "image/png",
                  base64: payload.imageBase64,
                  size: payload.imageBase64.length,
                }
              : null;
          const userMessage =
            payload.kind === "ocr_text"
              ? buildOcrUserMessage(prompt, [payload.context])
              : prompt;
          const imagesBase64 =
            payload.kind === "image" ? [payload.imageBase64] : [];
          let imageOcrText = "";

          // Generate unique request ID
          const requestId = generateRequestId();
          screenshotRequestId = requestId;
          currentRequestIdRef.current = requestId;

          // Cancel any existing request
          if (abortControllerRef.current) {
            abortControllerRef.current.abort();
          }

          abortControllerRef.current = new AbortController();
          const signal = abortControllerRef.current.signal;

          try {
            setState((prev) => ({
              ...prev,
              input: prompt,
              isLoading: true,
              error: null,
              notice: payload.notice || null,
              response: "",
              ocrContexts: [],
              responseActivities: [],
              responseRoute: null,
            }));

            // Prepare message history for the AI
            const messageHistory = buildModelHistory(state.conversationHistory);

            let fullResponse = "";

            const useLocalAPI = await shouldUseLocalAPI();
            // Check if AI provider is configured
            if (!selectedAIProvider.provider && !useLocalAPI) {
              setState((prev) => ({
                ...prev,
                isLoading: false,
                notice: null,
                error:
                  "No AI provider is configured. Open Dev Space and add your API key and model name.",
              }));
              return;
            }

            const provider = allAiProviders.find(
              (p) => p.id === selectedAIProvider.provider
            );
            if (!provider && !useLocalAPI) {
              setState((prev) => ({
                ...prev,
                isLoading: false,
                notice: null,
                error: "The selected AI provider is no longer available.",
              }));
              return;
            }

            // Use the fetchAIResponse function with image and signal
            for await (const chunk of fetchAIResponse({
              provider: useLocalAPI ? undefined : provider,
              selectedProvider: selectedAIProvider,
              systemPrompt: withInterviewerContext(systemPrompt),
              history: messageHistory,
              userMessage,
              imagesBase64,
              signal,
              onFallbackActivity: appendResponseActivity,
              onResolvedRoute: setResponseRoute,
              onResolvedSelectedProvider: onSetSelectedAIProvider,
              onImageOcrText: (ocrText) => {
                imageOcrText = ocrText;
              },
            })) {
              // Only update if this is still the current request
              if (currentRequestIdRef.current !== requestId || signal.aborted) {
                return; // Request was superseded or cancelled
              }

              fullResponse += chunk;
              setState((prev) => ({
                ...prev,
                response: prev.response + chunk,
              }));
            }

            // Only proceed if this is still the current request
            if (currentRequestIdRef.current !== requestId || signal.aborted) {
              return;
            }

            // Save the conversation after successful completion. The
            // ocr_text payload already carries its text in userMessage via
            // buildOcrUserMessage; an image payload read by OCR fallback
            // gets that text appended here so history keeps it.
            if (fullResponse) {
              const savedUserMessage =
                imageOcrText && !userMessage.includes(imageOcrText.slice(0, 200))
                  ? `${userMessage}\n\n[Text read from the attached image by OCR]\n"""\n${imageOcrText}\n"""`
                  : userMessage;
              // isLoading stays true until the save finishes (the finally
              // below clears it), so follow-ups cannot race stale history.
              await saveCurrentConversation(
                savedUserMessage,
                fullResponse,
                attachedFile ? [attachedFile] : []
              );
              setState((prev) => ({
                ...prev,
                input: "",
                contextImages: attachedFile
                  ? [attachedFile]
                  : prev.contextImages,
              }));
            }

            // Focus input after screenshot AI response is complete
            setTimeout(() => {
              inputRef.current?.focus();
            }, 100);
          } catch (e: any) {
            // Only show error if this is still the current request and not aborted
            if (currentRequestIdRef.current === requestId && !signal.aborted) {
              setState((prev) => ({
                ...prev,
                notice: null,
                error: e.message || "An error occurred",
              }));
            }
          } finally {
            // Only update loading state if this is still the current request
            if (currentRequestIdRef.current === requestId && !signal.aborted) {
              setState((prev) => ({ ...prev, isLoading: false }));
            }
          }
        } else {
          if (payload.kind === "ocr_text") {
            setState((prev) => ({
              ...prev,
              ocrContexts: [...prev.ocrContexts, payload.context],
              response: "",
              error: null,
              notice: `${payload.notice} Add a prompt and press Enter to send the extracted text.`,
              responseActivities: [],
            }));
            return;
          }

          if (state.attachedFiles.length >= MAX_FILES) {
            setState((prev) => ({
              ...prev,
              error: `You can only upload ${MAX_FILES} files`,
              notice: null,
            }));
            return;
          }

          const attachedFile: AttachedFile = {
            id: Date.now().toString(),
            name: `screenshot_${Date.now()}.png`,
            type: "image/png",
            base64: payload.imageBase64,
            size: payload.imageBase64.length,
          };

          setState((prev) => ({
            ...prev,
            attachedFiles: [...prev.attachedFiles, attachedFile],
            response: "",
            error: null,
            notice: `${payload.notice ? `${payload.notice} ` : ""}Screenshot attached (${prev.attachedFiles.length + 1}/${MAX_FILES}). Add a prompt and press Enter to send it, or switch screenshots to Auto Submit.`,
            responseActivities: [],
            responseRoute: null,
          }));
        }
      } catch (error) {
        console.error("Failed to process screenshot:", error);
        setState((prev) => ({
          ...prev,
          error:
            error instanceof Error
              ? error.message
              : "An error occurred processing screenshot",
          isLoading: false,
          notice: null,
        }));
      } finally {
        if (
          prompt &&
          (!screenshotRequestId ||
            currentRequestIdRef.current === screenshotRequestId)
        ) {
          submittingRef.current = false;
        }
      }
    },
    [
      state.attachedFiles.length,
      state.conversationHistory,
      selectedAIProvider,
      allAiProviders,
      systemPrompt,
      saveCurrentConversation,
      inputRef,
      appendResponseActivity,
      setResponseRoute,
      onSetSelectedAIProvider,
    ]
  );

  const onRemoveAllFiles = () => {
    clearFiles();
    setIsFilesPopoverOpen(false);
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!state.isLoading && (state.input.trim() || state.attachedFiles.length > 0)) {
        submit();
      }
    }
  };

  const handlePaste = useCallback(
    async (e: React.ClipboardEvent) => {
      // Check if clipboard contains images
      const items = e.clipboardData?.items;
      if (!items) return;

      const hasFiles = Array.from(items).some(
        (item) => item.kind === "file"
      );

      // If we have files, prevent default text pasting and attach them
      if (hasFiles) {
        e.preventDefault();

        const processedFiles: File[] = [];

        Array.from(items).forEach((item) => {
          if (
            item.kind === "file" &&
            state.attachedFiles.length + processedFiles.length < MAX_FILES
          ) {
            const file = item.getAsFile();
            if (file) {
              processedFiles.push(file);
            }
          }
        });

        // Process all files
        await Promise.all(processedFiles.map((file) => addFile(file)));
      }
    },
    [state.attachedFiles.length, addFile]
  );

  const isPopoverOpen =
    state.isLoading ||
    state.response !== "" ||
    state.error !== null ||
    state.notice !== null ||
    keepEngaged;

  const resolveScreenshotPrompt = useCallback(
    (configuredPrompt?: string) => {
      const typedPrompt = state.input.trim();
      const savedPrompt = configuredPrompt?.trim();

      return (
        typedPrompt ||
        savedPrompt ||
        "Analyze this screenshot and provide insights"
      );
    },
    [state.input]
  );

  const handleUltraInstinctCapture = useCallback(
    async (prompt?: string) => {
      const payload = await prepareAccessibilityTextPayload();

      if (payload.kind === "no_accessibility_text") {
        setState((prev) => ({
          ...prev,
          response: "",
          error: null,
          notice: payload.notice,
          isLoading: false,
          responseActivities: [],
        }));
        return;
      }

      if (payload.kind === "image") {
        const attachedFile: AttachedFile = {
          id: Date.now().toString(),
          name: `window_${Date.now()}.png`,
          type: "image/png",
          base64: payload.imageBase64,
          size: payload.imageBase64.length,
        };
        if (prompt) {
          await submit(prompt, [attachedFile], [], payload.notice);
          return;
        }
        setState((prev) => ({
          ...prev,
          attachedFiles: [...prev.attachedFiles, attachedFile],
          response: "",
          error: null,
          notice: `${payload.notice} Add a prompt and press Enter to send it.`,
          responseActivities: [],
        }));
        return;
      }

      if (prompt) {
        await submit(prompt, [], [payload.context], payload.notice);
        return;
      }

      setState((prev) => ({
        ...prev,
        ocrContexts: [...prev.ocrContexts, payload.context],
        response: "",
        error: null,
        notice: `${payload.notice} Add a prompt and press Enter to send the extracted text.`,
        responseActivities: [],
      }));
    },
    [submit]
  );

  useEffect(() => {
    resizeWindow(micOpen || messageHistoryOpen || isFilesPopoverOpen);
  }, [micOpen, messageHistoryOpen, resizeWindow, isFilesPopoverOpen]);

  useEffect(() => {
    const syncResponseWindow = async () => {
      if (!isPopoverOpen) {
        await invoke("hide_response_window");
        return;
      }

      await invoke("update_response_window", {
        state: {
          open: true,
          isLoading: state.isLoading,
          error: state.error,
          notice: state.notice,
          response: state.response,
          activities: state.responseActivities,
          route: state.responseRoute,
          keepEngaged,
          conversationHistory: state.conversationHistory,
        },
      });
    };

    syncResponseWindow().catch((error) => {
      console.error("Failed to sync response window:", error);
    });
  }, [
    isPopoverOpen,
    state.isLoading,
    state.error,
    state.notice,
    state.response,
    state.responseActivities,
    state.responseRoute,
    keepEngaged,
    state.conversationHistory,
  ]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;

    listen("response-window-action", (event: any) => {
      const action = event.payload?.action;
      if (action === "set_keep_engaged") {
        setKeepEngaged(Boolean(event.payload?.checked));
        return;
      }

      if (action === "submit_follow_up") {
        const text = String(event.payload?.text || "").trim();
        if (!text || state.isLoading) {
          return;
        }

        setKeepEngaged(true);
        setMessageHistoryOpen(false);
        submit(text);
        return;
      }

      if (action === "close") {
        cancel();
        if (keepEngaged) {
          setKeepEngaged(false);
          startNewConversation();
        } else {
          setState((prev) => ({
            ...prev,
            input: "",
            response: "",
            error: null,
            notice: null,
            isLoading: false,
            attachedFiles: [],
            contextImages: [],
            ocrContexts: [],
            responseActivities: [],
          }));
        }
      }
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      unlisten?.();
    };
  }, [
    state.isLoading,
    keepEngaged,
    cancel,
    reset,
    startNewConversation,
    submit,
  ]);

  // Fill shortcut (Ctrl+Shift+F): focus is in the target app, so fill the
  // currently focused field with the latest answer. User-triggered only.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen("autofill-requested", async () => {
      const answer = state.response.trim();
      if (!answer || state.isLoading) {
        setState((prev) => ({
          ...prev,
          notice: state.isLoading
            ? "Wait for the answer to finish, then press Ctrl+Shift+F to fill it."
            : "No answer to fill yet. Ask a question first, click into the field, then press Ctrl+Shift+F.",
        }));
        return;
      }
      try {
        const result = await invoke<{
          ok: boolean;
          method: string | null;
          appended: boolean;
          error: string | null;
        }>("autofill_answer", { text: answer, mode: "focused" });
        if (result.ok) {
          setState((prev) => ({
            ...prev,
            error: null,
            notice: result.appended
              ? "Filled — answer appended after the existing text."
              : "Filled the focused field with the latest answer.",
          }));
        } else {
          try {
            await navigator.clipboard.writeText(answer);
          } catch {}
          setState((prev) => ({
            ...prev,
            notice: `${result.error || "Autofill failed."} The answer was copied — paste it with Ctrl+V.`,
          }));
        }
      } catch (error) {
        try {
          await navigator.clipboard.writeText(answer);
        } catch {}
        setState((prev) => ({
          ...prev,
          notice: `Autofill failed${
            error instanceof Error ? `: ${error.message}` : ""
          }. The answer was copied — paste it with Ctrl+V.`,
        }));
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [state.response, state.isLoading]);

  // Auto scroll to bottom when response updates
  useEffect(() => {
    const responseSettings = getResponseSettings();
    if (
      !keepEngaged &&
      state.response &&
      scrollAreaRef.current &&
      responseSettings.autoScroll
    ) {
      const scrollElement = scrollAreaRef.current.querySelector(
        "[data-radix-scroll-area-viewport]"
      );
      if (scrollElement) {
        scrollElement.scrollTo({
          top: scrollElement.scrollHeight,
          behavior: "smooth",
        });
      }
    }
  }, [state.response, keepEngaged]);

  // Keyboard arrow key support for scrolling
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isPopoverOpen) return;

      const activeScrollRef = scrollAreaRef.current || scrollAreaRef.current;
      const scrollElement = activeScrollRef?.querySelector(
        "[data-radix-scroll-area-viewport]"
      ) as HTMLElement;

      if (!scrollElement) return;

      const scrollAmount = 100; // pixels to scroll

      if (e.key === "ArrowDown") {
        e.preventDefault();
        scrollElement.scrollBy({ top: scrollAmount, behavior: "smooth" });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        scrollElement.scrollBy({ top: -scrollAmount, behavior: "smooth" });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPopoverOpen, scrollAreaRef]);

  // Keyboard shortcut for toggling keep engaged mode (Cmd+K / Ctrl+K)
  useEffect(() => {
    const handleToggleShortcut = (e: KeyboardEvent) => {
      // Only trigger when popover is open
      if (!isPopoverOpen) return;

      // Check for Cmd+K (Mac) or Ctrl+K (Windows/Linux)
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setKeepEngaged((prev) => !prev);
        // Focus the input after toggle (with delay to ensure DOM is ready)
        setTimeout(() => {
          inputRef.current?.focus();
        }, 100);
      }
    };

    window.addEventListener("keydown", handleToggleShortcut);
    return () => window.removeEventListener("keydown", handleToggleShortcut);
  }, [isPopoverOpen]);

  const captureScreenshot = useCallback(async () => {
    if (!handleScreenshotSubmit) return;

    const config = screenshotConfigRef.current;
    screenshotInitiatedByThisContext.current = true;
    setIsScreenshotLoading(true);
    setState((prev) => ({
      ...prev,
      response: "",
      error: null,
      notice: config.ultraInstinctEnabled
        ? "Ai.Intvra Live Read is reading active-window text..."
        : config.enabled
        ? "Capturing screenshot..."
        : "Select an area to capture. The response panel will update after capture.",
      responseActivities: [],
    }));

    try {
      if (config.ultraInstinctEnabled) {
        await handleUltraInstinctCapture(
          config.mode === "auto"
            ? resolveScreenshotPrompt(config.autoPrompt)
            : undefined
        );
        screenshotInitiatedByThisContext.current = false;
        return;
      }

      // Check screen recording permission on macOS
      const platform = navigator.platform.toLowerCase();
      if (platform.includes("mac") && !hasCheckedPermissionRef.current) {
        const {
          checkScreenRecordingPermission,
          requestScreenRecordingPermission,
        } = await import("tauri-plugin-macos-permissions-api");

        const hasPermission = await checkScreenRecordingPermission();

        if (!hasPermission) {
          // Request permission
          await requestScreenRecordingPermission();

          // Wait a moment and check again
          await new Promise((resolve) => setTimeout(resolve, 2000));

          const hasPermissionNow = await checkScreenRecordingPermission();

          if (!hasPermissionNow) {
            setState((prev) => ({
              ...prev,
              error:
                "Screen Recording permission required. Please enable it by going to System Settings > Privacy & Security > Screen & System Audio Recording. If you don't see Ai.Intvra in the list, click the '+' button to add it. If it's already listed, make sure it's enabled. Then restart the app.",
              notice: null,
            }));
            setIsScreenshotLoading(false);
            screenshotInitiatedByThisContext.current = false;
            return;
          }
        }
        hasCheckedPermissionRef.current = true;
      }

      if (config.enabled) {
        const base64 = await invoke("capture_to_base64");

        if (config.mode === "auto") {
          await handleScreenshotSubmit(
            base64 as string,
            resolveScreenshotPrompt(config.autoPrompt)
          );
        } else {
          await handleScreenshotSubmit(base64 as string);
        }
        screenshotInitiatedByThisContext.current = false;
      } else {
        // Selection Mode: Open overlay to select an area
        isProcessingScreenshotRef.current = false;
        await invoke("start_screen_capture");
      }
    } catch (error) {
      setState((prev) => ({
        ...prev,
        error:
          error instanceof Error
            ? error.message
            : "Failed to capture screenshot. Please try again.",
        notice: null,
      }));
      isProcessingScreenshotRef.current = false;
      screenshotInitiatedByThisContext.current = false;
    } finally {
      if (config.enabled || config.ultraInstinctEnabled) {
        setIsScreenshotLoading(false);
      }
    }
  }, [handleScreenshotSubmit, handleUltraInstinctCapture, resolveScreenshotPrompt]);

  useEffect(() => {
    let unlisten: any;

    const setupListener = async () => {
      unlisten = await listen("captured-selection", async (event: any) => {
        if (!screenshotInitiatedByThisContext.current) {
          return;
        }

        if (isProcessingScreenshotRef.current) {
          return;
        }

        isProcessingScreenshotRef.current = true;
        const base64 = event.payload;
        const config = screenshotConfigRef.current;

        try {
          if (config.mode === "auto") {
            await handleScreenshotSubmit(
              base64 as string,
              resolveScreenshotPrompt(config.autoPrompt)
            );
          } else {
            await handleScreenshotSubmit(base64 as string);
          }
        } catch (error) {
          console.error("Error processing selection:", error);
        } finally {
          setIsScreenshotLoading(false);
          screenshotInitiatedByThisContext.current = false;
          setTimeout(() => {
            isProcessingScreenshotRef.current = false;
          }, 100);
        }
      });
    };

    setupListener();

    return () => {
      if (unlisten) {
        unlisten();
      }
    };
  }, [handleScreenshotSubmit, resolveScreenshotPrompt]);

  useEffect(() => {
    const unlisten = listen("capture-closed", () => {
      setIsScreenshotLoading(false);
      isProcessingScreenshotRef.current = false;
      screenshotInitiatedByThisContext.current = false;
    });

    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  const toggleRecording = useCallback(() => {
    setEnableVAD(!enableVAD);
    setMicOpen(!micOpen);
  }, [enableVAD, micOpen]);

  // Cleanup abort controller on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      currentRequestIdRef.current = null;
    };
  }, []);

  // register callbacks for global shortcuts
  useEffect(() => {
    globalShortcuts.registerAudioCallback(toggleRecording);
    globalShortcuts.registerInputRef(inputRef.current);
    globalShortcuts.registerScreenshotCallback(captureScreenshot);
  }, [
    globalShortcuts.registerAudioCallback,
    globalShortcuts.registerInputRef,
    globalShortcuts.registerScreenshotCallback,
    toggleRecording,
    captureScreenshot,
    inputRef,
  ]);

  return {
    input: state.input,
    setInput,
    response: state.response,
    setResponse,
    isLoading: state.isLoading,
    error: state.error,
    notice: state.notice,
    attachedFiles: state.attachedFiles,
    contextImages: state.contextImages,
    clearImageContext,
    addFile,
    removeFile,
    clearFiles,
    submit,
    cancel,
    reset,
    setState,
    enableVAD,
    setEnableVAD,
    micOpen,
    setMicOpen,
    currentConversationId: state.currentConversationId,
    conversationHistory: state.conversationHistory,
    loadConversation,
    startNewConversation,
    messageHistoryOpen,
    setMessageHistoryOpen,
    screenshotConfiguration,
    setScreenshotConfiguration,
    handleScreenshotSubmit,
    handleFileSelect,
    handleKeyPress,
    handlePaste,
    isPopoverOpen,
    scrollAreaRef,
    resizeWindow,
    isFilesPopoverOpen,
    setIsFilesPopoverOpen,
    onRemoveAllFiles,
    inputRef,
    captureScreenshot,
    isScreenshotLoading,
    keepEngaged,
    setKeepEngaged,
  };
};
