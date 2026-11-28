import { useState } from "react";
import type { FormEvent } from "react";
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
    return <p className="text-sm text-slate-600">Sube una foto posterior de esta inspección para cerrar el hallazgo.</p>;
  }

  return (
    <form className="grid gap-3 border-t border-slate-200 pt-3" onSubmit={closeFinding}>
      <label className="field">
        Evidencia de cierre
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
          <option value="">Selecciona una foto posterior</option>
          {candidates.map(({ photo, number }) => <option key={photo.id} value={photo.id}>Foto {number}</option>)}
        </select>
      </label>
      {evidence && (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              { photo: original, label: "Antes" },
              { photo: evidence, label: "Después" },
            ].map(({ photo, label }) => (
              <figure key={photo.id} className="overflow-hidden rounded-lg bg-white">
                <img
                  className="h-36 w-full bg-slate-100 object-contain"
                  src={`/api/photos/${photo.id}`}
                  alt={`Evidencia: ${label.toLowerCase()}`}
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
            La evidencia es comparable y confirma que el hallazgo se resolvió.
          </label>
        </>
      )}
      {error && <p className="error-message" role="alert">{error}</p>}
      <button className="button button-primary justify-self-start" disabled={saving || !approved} type="submit">
        {saving ? "Cerrando…" : "Cerrar hallazgo"}
      </button>
    </form>
  );
}
