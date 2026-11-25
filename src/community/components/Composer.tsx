import { useRef, type ChangeEvent } from "react";
import { THE_WIRE_NAME, THE_WIRE_PLACEHOLDER } from "../../config/community";
import type { CommunityRoom } from "../services/communityFeed";
import type { CommunityMediaKind } from "../services/communityMedia";

export type ComposerDraftMedia = {
  url: string;
  kind: CommunityMediaKind;
  preview: string;
};

export function Composer({
  guidelinesOk,
  draft,
  draftRoom,
  draftMedia,
  rooms,
  roomFilter,
  posting,
  composerError,
  quoteOf,
  pollEnabled,
  pollQuestion,
  pollOptions,
  onDraftChange,
  onDraftRoomChange,
  onClearMedia,
  onPickMedia,
  onSubmit,
  onAgree,
  onClearQuote,
  onTogglePoll,
  onPollQuestionChange,
  onPollOptionChange,
}: {
  guidelinesOk: boolean | null;
  draft: string;
  draftRoom: string;
  draftMedia: ComposerDraftMedia | null;
  rooms: CommunityRoom[];
  roomFilter: CommunityRoom | null;
  posting: boolean;
  composerError: string | null;
  quoteOf: { id: string; preview: string } | null;
  pollEnabled: boolean;
  pollQuestion: string;
  pollOptions: [string, string, string, string];
  onDraftChange: (value: string) => void;
  onDraftRoomChange: (value: string) => void;
  onClearMedia: () => void;
  onPickMedia: (event: ChangeEvent<HTMLInputElement>) => void;
  onSubmit: () => void;
  onAgree: () => void;
  onClearQuote: () => void;
  onTogglePoll: () => void;
  onPollQuestionChange: (value: string) => void;
  onPollOptionChange: (index: number, value: string) => void;
}) {
  const mediaInputRef = useRef<HTMLInputElement>(null);

  return (
    <section className="cx-composer">
      {guidelinesOk === false ? (
        <div className="cx-guidelines">
          <p>
            Before posting, agree to the community guidelines: be respectful, no scams or shilling, never ask
            for seed phrases or private keys, and disclose if you hold what you promote.
          </p>
          <button type="button" className="cx-btn" onClick={onAgree}>
            I agree — let me post
          </button>
        </div>
      ) : (
        <>
          {quoteOf ? (
            <div className="cx-composer__quote">
              <span className="cx-muted">Quoting</span>
              <p>{quoteOf.preview}</p>
              <button type="button" className="cx-btn cx-btn--ghost" onClick={onClearQuote}>
                Cancel quote
              </button>
            </div>
          ) : null}
          <textarea
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            placeholder={quoteOf ? "Add your take…" : THE_WIRE_PLACEHOLDER}
            maxLength={2000}
            rows={3}
            aria-label={`Post to ${THE_WIRE_NAME}`}
          />
          {draftMedia ? (
            <div className="cx-composer__preview">
              {draftMedia.kind === "video" ? (
                <video src={draftMedia.preview} controls playsInline />
              ) : (
                <img src={draftMedia.preview} alt="" />
              )}
              <button type="button" className="cx-composer__preview-remove" onClick={onClearMedia}>
                Remove media
              </button>
            </div>
          ) : null}
          {pollEnabled ? (
            <div className="cx-composer__poll">
              <input
                value={pollQuestion}
                onChange={(e) => onPollQuestionChange(e.target.value)}
                maxLength={200}
                placeholder="Poll question"
                aria-label="Poll question"
              />
              {pollOptions.map((opt, i) => (
                <input
                  key={i}
                  value={opt}
                  onChange={(e) => onPollOptionChange(i, e.target.value)}
                  maxLength={80}
                  placeholder={`Option ${i + 1}${i < 2 ? "" : " (optional)"}`}
                  aria-label={`Poll option ${i + 1}`}
                />
              ))}
            </div>
          ) : null}
          <div className="cx-composer__row">
            <select
              value={draftRoom}
              onChange={(e) => onDraftRoomChange(e.target.value)}
              aria-label="Post to community"
            >
              <option value="">{roomFilter ? roomFilter.name : THE_WIRE_NAME}</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="cx-btn cx-btn--ghost"
              disabled={posting}
              onClick={() => mediaInputRef.current?.click()}
            >
              Photo / video
            </button>
            <button type="button" className={`cx-btn cx-btn--ghost${pollEnabled ? " is-on" : ""}`} disabled={posting || Boolean(quoteOf)} onClick={onTogglePoll}>
              Poll
            </button>
            <span className="cx-muted">{draft.length}/2000</span>
            <button
              type="button"
              className="cx-btn"
              disabled={posting || (!draft.trim() && !draftMedia)}
              onClick={onSubmit}
            >
              {posting ? "Posting…" : quoteOf ? "Quote" : "Post"}
            </button>
          </div>
          <input
            ref={mediaInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
            hidden
            onChange={onPickMedia}
          />
        </>
      )}
      {composerError ? <p className="cx-error">{composerError}</p> : null}
    </section>
  );
}
