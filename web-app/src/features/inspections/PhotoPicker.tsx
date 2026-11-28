import type { ChangeEvent } from "react";
import { usePreferences } from "../../app/preferences";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function PhotoPicker({ disabled, onPick }: {
  disabled: boolean;
  onPick: (photo: File) => void;
}) {
  const { t } = usePreferences();

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file) onPick(file);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <label className="button cursor-pointer focus-within:outline-2 focus-within:outline-accent">
          <span aria-hidden="true" className="material-icons app-icon">photo_camera</span>
          {t("takePhoto")}
          <input accept="image/*" capture="environment" className="sr-only" disabled={disabled} onChange={pick} type="file" />
        </label>
        <label className="button cursor-pointer focus-within:outline-2 focus-within:outline-accent">
          <span aria-hidden="true" className="material-icons app-icon">file_upload</span>
          {t("uploadFromGallery")}
          <input
            accept="image/jpeg,image/png,image/heic,image/heif,.heic,.heif"
            className="sr-only"
            disabled={disabled}
            onChange={pick}
            type="file"
          />
        </label>
      </div>
      <p className="text-xs text-muted">{t("acceptedPhotos")}</p>
    </div>
  );
}
