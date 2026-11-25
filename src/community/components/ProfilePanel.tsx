import { useEffect, useState } from "react";
import {
  fetchWireProfile,
  setFollowing,
  updateWireProfile,
  type WireProfile,
} from "../services/communitySocial";
import { Avatar } from "./Avatar";

export function ProfilePanel({
  userId,
  onError,
}: {
  userId?: string;
  onError?: (message: string) => void;
}) {
  const [profile, setProfile] = useState<WireProfile | null>(null);
  const [bio, setBio] = useState("");
  const [website, setWebsite] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    const p = await fetchWireProfile(userId);
    setProfile(p);
    setBio(p.bio);
    setWebsite(p.website ?? "");
  };

  useEffect(() => {
    let cancelled = false;
    void fetchWireProfile(userId).then(
      (p) => {
        if (cancelled) return;
        setProfile(p);
        setBio(p.bio);
        setWebsite(p.website ?? "");
      },
      (err: unknown) => {
        if (!cancelled) onError?.(err instanceof Error ? err.message : "Could not load profile.");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [userId, onError]);

  if (!profile) return <p className="cx-muted">Loading profile…</p>;

  const toggleFollow = async () => {
    setBusy(true);
    try {
      await setFollowing(profile.userId, !profile.followedByMe);
      await reload();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Could not update follow.");
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    try {
      await updateWireProfile({ bio, website: website || null });
      setEditing(false);
      await reload();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="cx-profile">
      <div className="cx-profile__banner" style={profile.bannerUrl ? { backgroundImage: `url(${profile.bannerUrl})` } : undefined} />
      <div className="cx-profile__head">
        <Avatar name={profile.displayName} src={profile.avatarUrl} />
        <div>
          <strong>{profile.displayName}</strong>
          {profile.handle ? <p className="cx-muted">@{profile.handle}</p> : null}
          <p className="cx-muted">
            {profile.followerCount} followers · {profile.followingCount} following
          </p>
        </div>
        {profile.isMe ? (
          <button type="button" className="cx-btn cx-btn--ghost" onClick={() => setEditing((v) => !v)}>
            {editing ? "Cancel" : "Edit profile"}
          </button>
        ) : (
          <button type="button" className={`cx-btn${profile.followedByMe ? " cx-btn--ghost" : ""}`} disabled={busy} onClick={() => void toggleFollow()}>
            {profile.followedByMe ? "Following" : "Follow"}
          </button>
        )}
      </div>
      {editing ? (
        <div className="cx-profile__edit">
          <textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={280} rows={3} aria-label="Bio" placeholder="Bio — crypto, tech, markets…" />
          <input value={website} onChange={(e) => setWebsite(e.target.value)} maxLength={200} aria-label="Website" placeholder="https://" />
          <button type="button" className="cx-btn" disabled={busy} onClick={() => void save()}>
            Save
          </button>
        </div>
      ) : (
        <>
          {profile.bio ? <p className="cx-profile__bio">{profile.bio}</p> : <p className="cx-muted">No bio yet.</p>}
          {profile.website ? (
            <a className="cx-profile__web" href={profile.website} target="_blank" rel="noreferrer noopener">
              {profile.website}
            </a>
          ) : null}
        </>
      )}
    </section>
  );
}
