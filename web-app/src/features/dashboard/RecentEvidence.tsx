import { useEffect, useRef, useState } from "react";
import { usePreferences } from "../../app/preferences";
import type { Photo } from "../inspections/types";
import { errorMessage, request } from "../../services/api";

interface RecentPhoto extends Photo {
  area_name: string;
}

export function RecentEvidence() {
  const { locale, t } = usePreferences();
  const [photos, setPhotos] = useState<RecentPhoto[] | null>(null);
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    request<RecentPhoto[]>("/dashboard/photos", { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setPhotos(data);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      });
    return () => controller.abort();
  }, [attempt]);

  const photo = photos?.[selected];
  const canBrowse = (photos?.length ?? 0) > 1;
  const uploadedAt = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium", timeStyle: "short", timeZone: "America/Lima",
  });

  return (
    <section className="panel min-w-0 space-y-4" aria-labelledby="recent-evidence-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="recent-evidence-title" className="text-xl font-bold">{t("recentPhotos")}</h2>
          <p className="text-sm text-muted">{t("inspectionEvidence")}</p>
        </div>
        {photo && (
          <button className="button" onClick={() => dialog.current?.showModal()} type="button">
            <span className="material-icons app-icon" aria-hidden="true">open_in_full</span>
            {t("expand")}
          </button>
        )}
      </div>
      {error && (
        <div className="space-y-2">
          <p className="error-message" role="alert">{error}</p>
          <button
            className="button"
            onClick={() => {
              setError("");
              setAttempt((value) => value + 1);
            }}
            type="button"
          >
            {t("retry")}
          </button>
        </div>
      )}
      {!photos && !error && <p className="text-sm text-muted" role="status">{t("loadingPhotos")}</p>}
      {photos?.length === 0 && (
        <div className="grid min-h-52 place-content-center justify-items-center gap-2 rounded-lg border border-dashed border-control bg-canvas px-4 text-center">
          <span className="material-icons app-icon text-accent" aria-hidden="true">photo_library</span>
          <p className="text-sm font-semibold">{t("noPhotos")}</p>
          <p className="text-xs text-muted">{t("uploadFromInspections")}</p>
        </div>
      )}
      {photo && (
        <figure className="overflow-hidden rounded-lg border border-line">
          <button
            aria-label={t("expandPhoto", { area: photo.area_name })}
            className="block aspect-video w-full bg-subtle focus-visible:-outline-offset-2"
            onClick={() => dialog.current?.showModal()}
            type="button"
          >
            <img
              className="size-full object-contain"
              src={`/api/photos/${photo.id}`}
              alt=""
              width={photo.width}
              height={photo.height}
            />
          </button>
          <figcaption className="flex flex-wrap justify-between gap-1 px-3 py-2 text-xs">
            <span className="font-semibold">{photo.area_name}</span>
            <time className="text-muted" dateTime={photo.created_at}>{uploadedAt.format(new Date(photo.created_at))}</time>
          </figcaption>
        </figure>
      )}
      {canBrowse && (
        <ul className="flex gap-2 overflow-x-auto p-1" aria-label={t("availablePhotos")}>
          {photos?.map((item, index) => (
            <li className="shrink-0" key={item.id}>
              <button
                aria-label={t("photoFromArea", { number: index + 1, area: item.area_name })}
                aria-pressed={index === selected}
                className="block overflow-hidden rounded-md border-2 border-transparent aria-pressed:border-accent"
                onClick={() => setSelected(index)}
                type="button"
              >
                <img className="h-12 w-16 object-cover" src={`/api/photos/${item.id}`} alt="" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <dialog
        aria-labelledby="evidence-dialog-title"
        className="panel m-auto w-[calc(100%_-_2rem)] max-w-5xl space-y-3 text-ink backdrop:bg-black/65"
        ref={dialog}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="evidence-dialog-title" className="text-lg font-bold">{photo?.area_name ?? t("evidence")}</h2>
          <form method="dialog">
            <button className="button" type="submit">{t("close")}</button>
          </form>
        </div>
        {photo && (
          <img
            key={photo.id}
            className="mx-auto max-h-[70dvh] w-auto max-w-full rounded-md object-contain"
            src={`/api/photos/${photo.id}`}
            alt={t("evidenceFromArea", { area: photo.area_name })}
            width={photo.width}
            height={photo.height}
          />
        )}
        {photos && canBrowse && (
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button className="button" disabled={selected === 0} onClick={() => setSelected(selected - 1)} type="button">{t("previous")}</button>
            <p className="text-sm text-muted" aria-live="polite">{t("galleryPosition", { current: selected + 1, total: photos.length })}</p>
            <button className="button" disabled={selected === photos.length - 1} onClick={() => setSelected(selected + 1)} type="button">{t("next")}</button>
          </div>
        )}
      </dialog>
    </section>
  );
}
