import { useCallback, useEffect, useState } from "react";
import { usePreferences } from "../../app/preferences";
import { errorMessage, request } from "../../services/api";
import { PhotoReview } from "../findings/PhotoReview";
import { MAX_UPLOAD_BYTES, PhotoPicker } from "./PhotoPicker";
import type { Catalog, InspectionDetail, Photo } from "./types";

interface InspectionEvidenceProps {
  inspectionId: string;
  initialDetail?: InspectionDetail;
  areas: Catalog["areas"];
  onAreaDetected: (inspectionId: string, areaId: string) => void;
}

export function InspectionEvidence({ inspectionId, initialDetail, areas, onAreaDetected }: InspectionEvidenceProps) {
  const { t } = usePreferences();
  const [inspection, setInspection] = useState<InspectionDetail | null>(initialDetail ?? null);
  const [activePhoto, setActivePhoto] = useState<Photo | null>(initialDetail?.photos[0] ?? null);
  const [newPhotoId, setNewPhotoId] = useState<string | null>(initialDetail?.photos[0]?.id ?? null);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [loadVersion, setLoadVersion] = useState(0);
  const updateArea = useCallback((areaId: string) => {
    setInspection((current) => current && current.area_id !== areaId ? { ...current, area_id: areaId } : current);
    onAreaDetected(inspectionId, areaId);
  }, [inspectionId, onAreaDetected]);

  useEffect(() => {
    if (initialDetail) return;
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
  }, [initialDetail, inspectionId, loadVersion]);

  async function upload(photo: File) {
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
      setNewPhotoId(uploaded.id);
      setActivePhoto(uploaded);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setUploading(false);
    }
  }

  const areaName = inspection?.area_id === "unclassified"
    ? t("unclassifiedArea")
    : areas.find((area) => area.id === inspection?.area_id)?.name;

  return (
    <section className="panel min-w-0 space-y-4">
      <h2 className="text-xl font-bold">{t("photoEvidence")}</h2>
      {error && <p className="error-message" role="alert">{error}</p>}
      {inspection ? (
        <>
          {areaName && <p className="text-sm text-muted">{t("detectedArea", { area: areaName })}</p>}
          <details className="rounded-lg border border-line p-3">
            <summary className="cursor-pointer text-sm font-semibold">{t("addInspectionEvidence")}</summary>
            <div className="mt-3"><PhotoPicker disabled={uploading} onPick={upload} /></div>
          </details>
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
            ? <PhotoReview
                photo={activePhoto}
                photos={inspection.photos}
                analyzeOnLoad={activePhoto.id === newPhotoId}
                onAreaDetected={updateArea}
                key={activePhoto.id}
              />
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
