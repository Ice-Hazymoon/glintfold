"use client";

import type * as React from "react";

import { Alert } from "@/toolcraft/ui";

import type { ToolcraftPanelActionFeedback } from "./controls-panel-actions";

export function PanelActionFeedback({
  feedback,
}: {
  feedback: ToolcraftPanelActionFeedback;
}): React.JSX.Element {
  return (
    <Alert
      className="m-3 max-h-[min(8rem,20dvh)] w-auto shrink-0 overflow-y-auto overscroll-contain wrap-anywhere"
      data-panel-action-feedback-code={feedback.code}
      data-slot="toolcraft-panel-action-feedback"
      variant="destructive"
    >
      {feedback.message}
    </Alert>
  );
}
