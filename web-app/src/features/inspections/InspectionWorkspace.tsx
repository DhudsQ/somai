import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { errorMessage, request } from "../../services/api";
import { InspectionEvidence } from "./InspectionEvidence";
import type { Catalog, Inspection } from "./types";

export function InspectionWorkspace() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [inspections, setInspections] = useState<Inspection[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [loadVersion, setLoadVersion] = useState(0);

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

  async function saveInspection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setSaving(true);
    setSaveError("");
    try {
      const inspection = await request<Inspection>("/inspections", {
        method: "POST",
        body: JSON.stringify({
          area_id: values.get("area"),
          description: values.get("description") || null,
        }),
      });
      setInspections((items) => [inspection, ...items]);
      setActiveId(inspection.id);
      form.reset();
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
          Volver a cargar
        </button>
      </div>
    );
  }
  if (!catalog) return <p role="status">Cargando inspecciones...</p>;

  return (
    <>
      <div>
        <p className="mb-1 text-xs font-bold uppercase tracking-wide text-accent">Entorno de demostración</p>
        <h1 className="text-3xl font-bold">Inspecciones</h1>
        <p className="mt-1 text-sm text-slate-600">{catalog.company} / {catalog.site} / {catalog.region}</p>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="grid gap-4">
          <section className="panel space-y-4">
            <h2 className="text-xl font-bold">Nueva inspección</h2>
            <form className="grid gap-4" onSubmit={saveInspection}>
              <label className="field">
                Área de trabajo
                <select name="area" required defaultValue="">
                  <option value="" disabled>Selecciona un área</option>
                  {catalog.areas.map((area) => (
                    <option key={area.id} value={area.id}>{area.name}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                Descripción (opcional)
                <textarea name="description" rows={3} maxLength={1000} />
              </label>
              {saveError && <p className="error-message" role="alert">{saveError}</p>}
              <button className="button button-primary" disabled={saving} type="submit">
                {saving ? "Guardando..." : "Guardar borrador"}
              </button>
            </form>
          </section>
          <section className="panel space-y-3">
            <h2 className="text-xl font-bold">Inspecciones recientes</h2>
            {inspections.length === 0 && <p className="text-sm text-slate-600">Aún no hay inspecciones.</p>}
            <ul className="grid gap-2">
              {inspections.map((item) => (
                <li key={item.id}>
                  <button
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-left hover:bg-slate-50 aria-pressed:border-accent aria-pressed:bg-sky-50"
                    aria-pressed={item.id === activeId}
                    onClick={() => setActiveId(item.id)}
                    type="button"
                  >
                    <span className="block text-sm font-semibold">
                      {catalog.areas.find((area) => area.id === item.area_id)?.name ?? item.area_id}
                    </span>
                    <time className="text-xs text-slate-600" dateTime={item.inspected_on}>{item.inspected_on}</time>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
        {activeId ? (
          <InspectionEvidence inspectionId={activeId} key={activeId} />
        ) : (
          <section className="panel space-y-2">
            <h2 className="text-xl font-bold">Evidencia fotográfica</h2>
            <p className="text-sm text-slate-600">Crea o selecciona una inspección para agregar evidencia.</p>
          </section>
        )}
      </div>
    </>
  );
}
