import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { usePreferences } from "../../app/preferences";
import { errorMessage, request } from "../../services/api";
import { InspectionEvidence } from "./InspectionEvidence";
import { MAX_UPLOAD_BYTES, PhotoPicker } from "./PhotoPicker";
import type { Catalog, Inspection, InspectionDetail } from "./types";

export function InspectionWorkspace() {
  const { locale, t } = usePreferences();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [inspections, setInspections] = useState<Inspection[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [newInspection, setNewInspection] = useState<InspectionDetail>();
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [loadVersion, setLoadVersion] = useState(0);
  const history = useRef<HTMLDialogElement>(null);
  const resultSection = useRef<HTMLDivElement>(null);
  const lastSubmission = useRef<{ id: string; photo: File }>(null);
  const inspectionDate = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([
      request<Catalog>("/inspections/catalog", options),
      request<Inspection[]>("/inspections", options),
    ])
      .then(([catalog, items]) => {
        setCatalog(catalog);
        setInspections(items);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, [loadVersion]);

  useEffect(() => {
    if (!photo || !["image/jpeg", "image/png"].includes(photo.type)) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  useEffect(() => {
    if (activeId) resultSection.current?.scrollIntoView({ block: "start" });
  }, [activeId]);

  function pickPhoto(file: File) {
    if (file.size > MAX_UPLOAD_BYTES) {
      setSaveError(t("photoSizeLimit"));
      return;
    }
    setPhoto(file);
    setSaveError("");
  }

  const updateArea = useCallback((inspectionId: string, areaId: string) => {
    setInspections((items) => items.map((item) => item.id === inspectionId && item.area_id !== areaId
      ? { ...item, area_id: areaId }
      : item));
  }, []);

  async function saveInspection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!photo || saving) return;
    const values = new FormData();
    const previous = lastSubmission.current;
    const id = previous?.photo === photo ? previous.id : crypto.randomUUID();
    lastSubmission.current = { id, photo };
    values.set("request_id", id);
    values.set("photo", photo);
    setSaving(true);
    setSaveError("");
    try {
      const inspection = await request<InspectionDetail>("/inspections/with-photo", {
        method: "POST",
        body: values,
      });
      setInspections((items) => [inspection, ...items.filter((item) => item.id !== inspection.id)].slice(0, 50));
      setNewInspection(inspection);
      setActiveId(inspection.id);
      lastSubmission.current = null;
      setPhoto(null);
    } catch (error) {
      setSaveError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  if (loadError) {
    return (
      <div className="space-y-3">
        <p className="error-message" role="alert">{loadError}</p>
        <button
          className="button"
          onClick={() => {
            setLoadError("");
            setLoadVersion((version) => version + 1);
          }}
          type="button"
        >
          {t("retry")}
        </button>
      </div>
    );
  }
  if (!catalog) return <p role="status">{t("loadingInspections")}</p>;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{t("inspections")}</h1>
          <p className="mt-1 text-sm text-muted">{catalog.company} / {catalog.site} / {catalog.region}</p>
        </div>
        <button className="button" type="button" onClick={() => history.current?.showModal()}>
          <span aria-hidden="true" className="material-icons app-icon">history</span>
          {t("inspectionHistory")}
        </button>
      </div>
      <form className="panel grid max-w-3xl gap-5" onSubmit={saveInspection}>
        <fieldset className="grid min-w-0 gap-4 border-0 p-0" disabled={saving}>
          <div className="grid gap-3 rounded-lg border border-dashed border-control bg-canvas p-4">
            <h2 className="text-lg font-bold">{t("inspectionPhotoPrompt")}</h2>
            {preview && <img className="max-h-48 max-w-full rounded-lg object-contain" src={preview} alt={t("inspectionPhotoPreview")} />}
            {photo && (
              <div className="flex flex-wrap items-center gap-2">
                <p className="min-w-0 text-sm font-medium wrap-anywhere">{photo.name}</p>
                <button className="button" type="button" onClick={() => setPhoto(null)}>{t("removeInspectionPhoto")}</button>
              </div>
            )}
            <PhotoPicker disabled={saving} onPick={pickPhoto} />
          </div>
          <p className="text-sm text-muted">{t("detectWorkArea")}</p>
        </fieldset>
        {saveError && <p className="error-message" role="alert">{saveError}</p>}
        <button className="button button-primary justify-self-start" disabled={!photo || saving} type="submit">
          {saving ? t("savingPhoto") : t("inspectPhoto")}
        </button>
      </form>
      <dialog
        aria-labelledby="inspection-history-title"
        className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-xl rounded-xl border border-line bg-surface p-5 text-ink backdrop:bg-black/55"
        ref={history}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold" id="inspection-history-title">{t("inspectionHistory")}</h2>
          <form method="dialog"><button className="button" type="submit">{t("close")}</button></form>
        </div>
            {inspections.length === 0 && <p className="text-sm text-muted">{t("noInspections")}</p>}
            <ul className="grid gap-2">
              {inspections.map((item) => (
                <li key={item.id}>
                  <button
                    className="w-full rounded-lg border border-line px-3 py-2 text-left hover:bg-subtle aria-pressed:border-accent aria-pressed:bg-accent-soft"
                    aria-pressed={item.id === activeId}
                    onClick={() => {
                      setNewInspection(undefined);
                      setActiveId(item.id);
                      history.current?.close();
                    }}
                    type="button"
                  >
                    <span className="block text-sm font-semibold">
                      {item.area_id === "unclassified"
                        ? t("unclassifiedArea")
                        : catalog.areas.find((area) => area.id === item.area_id)?.name ?? item.area_id}
                    </span>
                    <time className="text-xs text-muted" dateTime={item.inspected_on}>{inspectionDate.format(new Date(item.inspected_on))}</time>
                  </button>
                </li>
              ))}
            </ul>
      </dialog>
      {activeId && (
        <div ref={resultSection} className="scroll-mt-4">
          <InspectionEvidence
            inspectionId={activeId}
            initialDetail={newInspection?.id === activeId ? newInspection : undefined}
            areas={catalog.areas}
            onAreaDetected={updateArea}
            key={activeId}
          />
        </div>
      )}
    </>
  );
}
