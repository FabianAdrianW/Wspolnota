import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_KEY);

export type Role = "admin" | "zarzad" | "mieszkaniec" | "oczekujacy";
export type Profile = { id: string; full_name: string; unit: string | null; phone: string | null; email: string | null; role: Role };

export const UNITS = ["3A", "3B", "3C", "3D", "3E", "3F"];

export const fmtDate = (d: string | null | undefined) =>
  d ? new Date(d.length === 10 ? d + "T12:00:00" : d).toLocaleDateString("pl-PL", { day: "numeric", month: "short", year: "numeric" }) : "";
export const fmtDateTime = (d: string) =>
  new Date(d).toLocaleString("pl-PL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const fmtMoney = (n: number | null | undefined) =>
  n == null ? "" : Number(n).toLocaleString("pl-PL", { style: "currency", currency: "PLN", maximumFractionDigits: 2 });
export const todayISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export async function signedUrl(path: string) {
  const { data } = await supabase.storage.from("files").createSignedUrl(path, 3600);
  return data?.signedUrl;
}

export async function uploadFile(file: File, folder: string) {
  const ext = file.name.split(".").pop() ?? "bin";
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("files").upload(path, file);
  if (error) throw error;
  return path;
}

export async function callFn(name: string, body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let msg = error.message;
    try { msg = (await (error as any).context.json()).error ?? msg; } catch { /* */ }
    throw new Error(msg);
  }
  return data;
}
