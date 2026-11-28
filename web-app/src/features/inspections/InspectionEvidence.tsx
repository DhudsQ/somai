import { useEffect, useState } from "react";
import type { ChangeEvent } from "react";
import { usePreferences } from "../../app/preferences";
import { errorMessage, request } from "../../services/api";
import { PhotoReview } from "../findings/PhotoReview";
import type { InspectionDetail, Photo } from "./types";

interface InspectionEvidenceProps {
  inspectionId: string;
}

const ACCEPTED_IMAGES = "image/jpeg,image/png,image/heic,image/heif,.heic,.heif";
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function InspectionEvidence({ inspectionId }: InspectionEvidenceProps) {
  const { t } = usePreferences();
  const [inspection, setInspection] = useState<InspectionDetail | null>(null);
  const [activePhoto, setActivePhoto] = useState<Photo | null>(null);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [loadVersion, setLoadVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    request<InspectionDetail>(`/inspections/${inspectionId}`, { signal: controller.signal })
      .then((detail) => {
        setInspection(detail);
        setActivePhoto(detail.photos[0] ?? null);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      });
    return () => controller.abort();
  }, [inspectionId, loadVersion]);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const photo = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!photo) return;
    if (photo.size > MAX_UPLOAD_BYTES) {
      setError(t("photoSizeLimit"));
      return;
    }

    setUploading(true);
    setError("");
    const form = new FormData();
    form.append("photo", photo);
    try {
      const uploaded = await request<Photo>(`/inspections/${inspectionId}/photos`, {
        method: "POST",
        body: form,
      });
      setInspection((current) => current && { ...current, photos: [...current.photos, uploaded] });
      setActivePhoto(uploaded);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="panel min-w-0 space-y-4">
      <h2 className="text-xl font-bold">{t("photoEvidence")}</h2>
      {error && <p className="error-message" role="alert">{error}</p>}
      {inspection ? (
        <>
          {inspection.description && <p className="text-sm text-muted">{inspection.description}</p>}
          <div className="flex flex-wrap gap-2">
            <label className="button cursor-pointer focus-within:outline-2 focus-within:outline-accent">
              {t("takePhoto")}
              <input
                accept="image/*"
                capture="environment"
                className="sr-only"
                disabled={uploading}
                onChange={upload}
                type="file"
              />
            </label>
            <label className="button cursor-pointer focus-within:outline-2 focus-within:outline-accent">
              {t("uploadFromGallery")}
              <input
                accept={ACCEPTED_IMAGES}
                className="sr-only"
                disabled={uploading}
                onChange={upload}
                type="file"
              />
            </label>
          </div>
          <p className="text-xs text-muted">{t("acceptedPhotos")}</p>
          {uploading && <p role="status">{t("savingPhoto")}</p>}
          {inspection.photos.length > 1 && (
            <label className="field">
              {t("photoToReview")}
              <select
                value={activePhoto?.id ?? ""}
                onChange={(event) => {
                  setActivePhoto(inspection.photos.find((photo) => photo.id === event.target.value) ?? null);
                }}
              >
                {inspection.photos.map((photo, index) => (
                  <option value={photo.id} key={photo.id}>{t("photoNumber", { number: index + 1 })}</option>
                ))}
              </select>
            </label>
          )}
          {activePhoto
            ? <PhotoReview photo={activePhoto} photos={inspection.photos} key={activePhoto.id} />
            : <p className="text-sm text-muted">{t("attachPhotoForAnalysis")}</p>}
        </>
      ) : error ? (
        <button
          className="button"
          onClick={() => {
            setError("");
            setLoadVersion((version) => version + 1);
          }}
          type="button"
        >
          {t("retry")}
        </button>
      ) : (
        <p role="status">{t("loadingEvidence")}</p>
      )}
    </section>
  );
}
