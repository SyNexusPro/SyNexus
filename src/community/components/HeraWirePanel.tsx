import { useEffect, useState } from "react";
import { timeAgo, type CommunityPost } from "../services/communityFeed";
import {
  askAndPersistHera,
  fetchHeraReplies,
  mentionsHera,
  type WireHeraReply,
} from "../services/wireHera";

const HERA_FACE = "/hera/hera-face.jpg?v=holo-v2";

export function HeraWirePanel({
  post,
  canAsk,
  seedQuestion,
  onError,
}: {
  post: CommunityPost;
  canAsk: boolean;
  seedQuestion?: string;
  onError?: (message: string) => void;
}) {
  const [replies, setReplies] = useState<WireHeraReply[]>([]);
  const [draft, setDraft] = useState(seedQuestion ?? "");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(Boolean(seedQuestion && mentionsHera(seedQuestion)));

  useEffect(() => {
    let cancelled = false;
    void fetchHeraReplies(post.id).then(
      (rows) => {
        if (!cancelled) {
          setReplies(rows);
          if (rows.length) setOpen(true);
        }
      },
      (err: unknown) => {
        if (!cancelled) onError?.(err instanceof Error ? err.message : "Could not load Hera answers.");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [post.id, onError]);

  useEffect(() => {
    if (!seedQuestion || !mentionsHera(seedQuestion) || !canAsk) return;
    let cancelled = false;
    setOpen(true);
    setBusy(true);
    void askAndPersistHera({
      postId: post.id,
      question: seedQuestion,
      postBody: post.body,
      postAuthor: post.authorName,
      sourceUrl: post.sourceUrl,
      persist: !post.fromWire,
    })
      .then(async (row) => {
        if (cancelled) return;
        if (post.fromWire) setReplies((prev) => [...prev, row]);
        else setReplies(await fetchHeraReplies(post.id));
        setDraft("");
      })
      .catch((err: unknown) => {
        if (!cancelled) onError?.(err instanceof Error ? err.message : "Hera could not answer.");
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
    // Auto-ask once when seeded from an @Hera post body.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post.id]);

  const ask = async () => {
    setBusy(true);
    try {
      const row = await askAndPersistHera({
        postId: post.id,
        question: draft,
        postBody: post.body,
        postAuthor: post.authorName,
        sourceUrl: post.sourceUrl,
        persist: !post.fromWire,
      });
      if (post.fromWire) setReplies((prev) => [...prev, row]);
      else setReplies(await fetchHeraReplies(post.id));
      setDraft("");
      setOpen(true);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Hera could not answer.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cx-hera">
      <button type="button" className="cx-hera__toggle" onClick={() => setOpen((v) => !v)}>
        <img src={HERA_FACE} alt="" className="cx-hera__face" />
        <span>Ask @Hera</span>
        {replies.length ? <span className="cx-muted">{replies.length}</span> : null}
      </button>
      {open ? (
        <div className="cx-hera__panel">
          <p className="cx-muted">
            Same Hera as the rest of SyNexus — research, fact-check, and analyze projects. Advisory only; never
            “safe.”
          </p>
          <ul className="cx-hera__list">
            {replies.map((r) => (
              <li key={r.id} className="cx-hera__reply">
                <header>
                  <img src={HERA_FACE} alt="" className="cx-hera__face" />
                  <strong>Hera</strong>
                  <span className="cx-muted">{timeAgo(r.createdAt)}</span>
                </header>
                <p className="cx-hera__q">Q: {r.question}</p>
                <p className="cx-hera__a">{r.answer}</p>
              </li>
            ))}
          </ul>
          {canAsk ? (
            <div className="cx-hera__composer">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={2}
                maxLength={2000}
                placeholder="Ask Hera — research, fact-check, or analyze…"
                aria-label="Ask Hera"
              />
              <button type="button" className="cx-btn" disabled={busy || !draft.trim()} onClick={() => void ask()}>
                {busy ? "Hera is thinking…" : "Ask Hera"}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
