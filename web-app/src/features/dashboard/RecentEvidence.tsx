import { useEffect, useRef, useState } from "react";
import type { Photo } from "../inspections/types";
import { errorMessage, request } from "../../services/api";

interface RecentPhoto extends Photo {
  area_name: string;
}

const uploadedAt = new Intl.DateTimeFormat("es-PE", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/Lima",
});

export function RecentEvidence() {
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

  return (
    <section className="panel min-w-0 space-y-4" aria-labelledby="recent-evidence-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="recent-evidence-title" className="text-xl font-bold">Fotos recientes</h2>
          <p className="text-sm text-slate-600">Evidencias de inspección</p>
        </div>
        {photo && (
          <button className="button" onClick={() => dialog.current?.showModal()} type="button">
            <span className="material-icons app-icon" aria-hidden="true">open_in_full</span>
            Ampliar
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
            Reintentar
          </button>
        </div>
      )}
      {!photos && !error && <p className="text-sm text-slate-600" role="status">Cargando fotos…</p>}
      {photos?.length === 0 && (
        <div className="grid min-h-52 place-content-center justify-items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 text-center">
          <span className="material-icons app-icon text-accent" aria-hidden="true">photo_library</span>
          <p className="text-sm font-semibold">Aún no hay fotos</p>
          <p className="text-xs text-slate-600">Sube una foto desde Inspecciones.</p>
        </div>
      )}
      {photo && (
        <figure className="overflow-hidden rounded-lg border border-slate-200">
          <button
            aria-label={`Ampliar foto de ${photo.area_name}`}
            className="block aspect-video w-full bg-slate-100 focus-visible:-outline-offset-2"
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
            <time className="text-slate-600" dateTime={photo.created_at}>{uploadedAt.format(new Date(photo.created_at))}</time>
          </figcaption>
        </figure>
      )}
      {canBrowse && (
        <ul className="flex gap-2 overflow-x-auto p-1" aria-label="Fotos disponibles">
          {photos?.map((item, index) => (
            <li className="shrink-0" key={item.id}>
              <button
                aria-label={`Foto ${index + 1}: ${item.area_name}`}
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
        className="panel m-auto w-[calc(100%_-_2rem)] max-w-5xl space-y-3 backdrop:bg-ink/70"
        ref={dialog}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="evidence-dialog-title" className="text-lg font-bold">{photo?.area_name ?? "Evidencia"}</h2>
          <form method="dialog">
            <button className="button" type="submit">Cerrar</button>
          </form>
        </div>
        {photo && (
          <img
            key={photo.id}
            className="mx-auto max-h-[70dvh] w-auto max-w-full rounded-md object-contain"
            src={`/api/photos/${photo.id}`}
            alt={`Evidencia de ${photo.area_name}`}
            width={photo.width}
            height={photo.height}
          />
        )}
        {photos && canBrowse && (
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button className="button" disabled={selected === 0} onClick={() => setSelected(selected - 1)} type="button">Anterior</button>
            <p className="text-sm text-slate-600" aria-live="polite">{selected + 1} de {photos.length}</p>
            <button className="button" disabled={selected === photos.length - 1} onClick={() => setSelected(selected + 1)} type="button">Siguiente</button>
          </div>
        )}
      </dialog>
    </section>
  );
}
