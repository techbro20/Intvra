import { Input as InputComponent } from "@/components";
import { UseCompletionReturn } from "@/types";
import { MessageHistory } from "./MessageHistory";
import { ImageIcon, XIcon } from "lucide-react";

export const Input = ({
  isLoading,
  input,
  setInput,
  handleKeyPress,
  handlePaste,
  currentConversationId,
  conversationHistory,
  startNewConversation,
  messageHistoryOpen,
  setMessageHistoryOpen,
  inputRef,
  isHidden,
  contextImages,
  clearImageContext,
  attachedFiles,
}: UseCompletionReturn & { isHidden: boolean }) => {
  const showImageContext =
    contextImages.length > 0 && attachedFiles.length === 0 && !isLoading;
  return (
    <div className="relative min-w-0 flex-1">
      <div className="relative select-none">
        <InputComponent
          ref={inputRef as any}
          placeholder="Ask anything..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyPress={handleKeyPress}
          onPaste={handlePaste}
          disabled={isLoading || isHidden}
          className={`phantom-command-input ${
            isLoading
              ? "is-thinking pr-16"
              : showImageContext &&
                currentConversationId &&
                conversationHistory.length > 0
              ? "pr-[8.5rem]"
              : showImageContext
              ? "pr-24"
              : currentConversationId && conversationHistory.length > 0
              ? "pr-14"
              : "pr-2"
          }`}
        />

        {showImageContext && (
          <div
            className={`phantom-image-context-chip absolute select-none top-1/2 -translate-y-1/2 ${
              currentConversationId && conversationHistory.length > 0
                ? "right-14"
                : "right-1"
            }`}
            title="Image context active - follow-ups reuse the last image"
          >
            <ImageIcon className="h-3 w-3" />
            <span>Image</span>
            <button
              type="button"
              onClick={clearImageContext}
              title="Remove image context"
              aria-label="Remove image context"
            >
              <XIcon className="h-3 w-3" />
            </button>
          </div>
        )}

        {currentConversationId && conversationHistory.length > 0 && !isLoading && (
          <div className="absolute select-none right-1 top-1/2 -translate-y-1/2 flex items-center gap-1">
            <MessageHistory
              conversationHistory={conversationHistory}
              currentConversationId={currentConversationId}
              onStartNewConversation={startNewConversation}
              messageHistoryOpen={messageHistoryOpen}
              setMessageHistoryOpen={setMessageHistoryOpen}
            />
          </div>
        )}

        {isLoading && (
          <div
            className="phantom-thinking-indicator absolute right-2 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          >
            <span />
            <span />
            <span />
          </div>
        )}
      </div>
    </div>
  );
};
