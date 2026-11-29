"use client";

import { Loader2, Trash2, Upload } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import { useLocale } from "@/components/LocaleProvider";
import type { EmployeeProfile } from "@/lib/domain/entities/EmployeeProfile";
import { errorMessageFor, type ServerErrorBody } from "@/lib/i18n/serverMessages";

/**
 * 1024 px on the long edge is plenty for a face that is rendered in a 200 px box and compared by eye, and it
 * keeps a phone's 12 MP photo well under the bucket's 5 MB limit — no image library, no dependency, one canvas.
 */
const MAX_EDGE = 1024;
const JPEG_QUALITY = 0.85;

/**
 * Normalises whatever the browser produced into a JPEG of at most `MAX_EDGE` px.
 *
 * Every upload becomes `image/jpeg`, which is also what the object path's extension says: a HEIC or a huge PNG
 * is converted here instead of being refused, and a transparent PNG loses its alpha over a white background
 * rather than turning black in the preview. When the browser cannot decode the file (`createImageBitmap` is
 * missing or throws), the original is sent and the route's own type/size check decides.
 */
async function shrinkToJpeg(file: File): Promise<Blob> {
  if (typeof createImageBitmap !== "function") {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(
      1,
      MAX_EDGE / Math.max(bitmap.width, bitmap.height),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));

    const context = canvas.getContext("2d");

    if (!context) {
      bitmap.close();
      return file;
    }

    // A face photo may be a transparent PNG; white is the surface a record card is drawn on.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
    );

    return blob ?? file;
  } catch {
    return file;
  }
}

/**
 * The one face photo of an employee (SCRUM-105): preview, replace, remove.
 *
 * It is a component of its own because two places render it — the "Hồ sơ" dialog on `/staff`, and later the
 * employee's own profile — and because the upload is a three-step flow (normalise, `multipart/form-data`, then
 * re-sign) a page should not repeat. The photo is **not** part of the record form: it is the one column the
 * employee may write on their own record, so it has its own endpoint, its own permission and its own button.
 *
 * `enabled` is false until the record exists: the upload endpoint points an existing row at the object, so an
 * unsaved form would upload a file nobody references. The dialog saves first, and the hint says so.
 */
export default function FacePhotoCapture({
  userId,
  path,
  enabled,
  disabledHint,
  onChanged,
}: {
  userId: string;
  /** `employee_profiles.face_photo_path` — a bucket path, signed on demand below. */
  path: string | null;
  enabled: boolean;
  disabledHint: string;
  onChanged: (profile: EmployeeProfile) => void;
}) {
  const { t } = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  /**
   * A signed URL lasts 60 seconds, so it is fetched when the dialog opens and again after every change — never
   * cached in the profile. The body only starts a promise (`react-hooks/set-state-in-effect`): nothing is set
   * synchronously, and a removed photo simply renders "chưa có ảnh" because `preview` follows `path`.
   */
  useEffect(() => {
    if (!path) {
      return;
    }

    let cancelled = false;

    fetch(`/api/employee-profiles/${userId}/face-photo`, { cache: "no-store" })
      .then(async (response) => {
        if (cancelled) {
          return;
        }

        if (!response.ok) {
          setError(t("staff.record.photoFailed"));
          return;
        }

        const data = (await response.json().catch(() => null)) as {
          url?: string;
        } | null;

        if (!cancelled) {
          setUrl(typeof data?.url === "string" ? data.url : null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(t("staff.record.photoFailed"));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [path, userId, t]);

  const preview = path ? url : null;

  async function upload(file: File) {
    setBusy(true);
    setError("");

    try {
      const body = new FormData();
      body.append("file", await shrinkToJpeg(file), "face.jpg");

      const response = await fetch(
        `/api/employee-profiles/${userId}/face-photo`,
        { method: "POST", body },
      );

      if (!response.ok) {
        const failure = (await response.json().catch(() => null)) as
          | ServerErrorBody
          | null;

        setError(errorMessageFor(response.status, failure, t));
        return;
      }

      const data = (await response.json()) as {
        profile: EmployeeProfile;
        url: string | null;
      };

      setUrl(data.url);
      onChanged(data.profile);
    } catch {
      setError(t("staff.record.photoFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError("");

    try {
      const response = await fetch(
        `/api/employee-profiles/${userId}/face-photo`,
        { method: "DELETE" },
      );

      if (!response.ok) {
        const failure = (await response.json().catch(() => null)) as
          | ServerErrorBody
          | null;

        setError(errorMessageFor(response.status, failure, t));
        return;
      }

      const profile = (await response.json()) as EmployeeProfile;

      setUrl(null);
      onChanged(profile);
    } catch {
      setError(t("staff.record.photoFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-2 rounded-xl border border-slate-200/80 bg-app p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        {t("staff.record.photoTitle")}
      </p>

      <div className="flex items-start gap-3">
        <div className="flex h-28 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-surface-muted">
          {preview ? (
            <Image
              src={preview}
              alt={t("staff.record.photoTitle")}
              width={192}
              height={224}
              unoptimized
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="px-2 text-center text-[10px] text-slate-400">
              {t("staff.record.noPhoto")}
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-[11px] leading-relaxed text-slate-500">
            {t("staff.record.photoHint")}
          </p>

          {error && (
            <p role="alert" className="text-[11px] font-medium text-rose-600">
              {error}
            </p>
          )}

          {!enabled ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800">
              {disabledHint}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <input
                ref={inputRef}
                type="file"
                // `capture="user"` asks a phone for the front camera; a desktop ignores it and shows a picker.
                accept="image/jpeg,image/png,image/webp"
                capture="user"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];

                  // Clearing the value is what lets the same file be chosen twice (a failed upload, a retry).
                  event.target.value = "";

                  if (file) {
                    void upload(file);
                  }
                }}
              />
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={busy}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200/80 bg-surface px-3 text-xs font-semibold text-slate-700 hover:bg-surface-muted disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {busy
                  ? t("staff.record.photoUploading")
                  : path
                    ? t("staff.record.photoReplace")
                    : t("staff.record.photoChoose")}
              </button>
              {path && (
                <button
                  type="button"
                  onClick={() => void remove()}
                  disabled={busy}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-rose-200 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t("staff.record.photoRemove")}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

