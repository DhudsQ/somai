import { useState } from "react";
import type { FormEvent } from "react";
import { usePreferences } from "../../app/preferences";
import type { Photo } from "../inspections/types";
import { errorMessage, request } from "../../services/api";
import type { Finding } from "./types";

interface FindingClosureProps {
  findingId: string;
  original: Photo;
  photos: Photo[];
  onClose: (updated: Finding) => void;
}

export function FindingClosure({ findingId, original, photos, onClose }: FindingClosureProps) {
  const { t } = usePreferences();
  const [evidenceId, setEvidenceId] = useState("");
  const [approved, setApproved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // The API returns fixed-width UTC timestamps, including microseconds.
  const candidates = photos
    .map((photo, index) => ({ photo, number: index + 1 }))
    .filter(({ photo }) => photo.created_at > original.created_at);
  const evidence = candidates.find(({ photo }) => photo.id === evidenceId)?.photo;

  async function closeFinding(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!evidence || !approved) return;

    setSaving(true);
    setError("");
    try {
      const updated = await request<Finding>(`/findings/${findingId}/close`, {
        method: "POST",
        body: JSON.stringify({ evidence_photo_id: evidence.id, evidence_approved: approved }),
      });
      onClose(updated);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  if (candidates.length === 0) {
    return <p className="text-sm text-muted">{t("laterPhotoRequired")}</p>;
  }

  return (
    <form className="grid gap-3 border-t border-line pt-3" onSubmit={closeFinding}>
      <label className="field">
        {t("closureEvidence")}
        <select
          value={evidenceId}
          disabled={saving}
          onChange={(event) => {
            setEvidenceId(event.currentTarget.value);
            setApproved(false);
            setError("");
          }}
          required
        >
          <option value="">{t("selectLaterPhoto")}</option>
          {candidates.map(({ photo, number }) => <option key={photo.id} value={photo.id}>{t("photoNumber", { number })}</option>)}
        </select>
      </label>
      {evidence && (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              { photo: original, label: t("before") },
              { photo: evidence, label: t("after") },
            ].map(({ photo, label }) => (
              <figure key={photo.id} className="overflow-hidden rounded-lg bg-surface">
                <img
                  className="h-36 w-full bg-subtle object-contain"
                  src={`/api/photos/${photo.id}`}
                  alt={`${t("evidence")}: ${label}`}
                  width={photo.width}
                  height={photo.height}
                />
                <figcaption className="px-2 py-1 text-xs font-semibold">{label}</figcaption>
              </figure>
            ))}
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input
              checked={approved}
              className="mt-1"
              disabled={saving}
              onChange={(event) => setApproved(event.currentTarget.checked)}
              required
              type="checkbox"
            />
            {t("approveEvidence")}
          </label>
        </>
      )}
      {error && <p className="error-message" role="alert">{error}</p>}
      <button className="button button-primary justify-self-start" disabled={saving || !approved} type="submit">
        {saving ? t("closing") : t("closeFinding")}
      </button>
    </form>
  );
}
