"use client";

import { useState } from "react";
import { Check, Copy, Download, QrCode, Smartphone } from "lucide-react";
import { API_BASE } from "@/lib/api";
import { useClientOutput } from "./portal-kit";

type ExternalConfigFile = {
  index: number;
  kind: "wireguard" | "openvpn";
  group: string;
  name: string;
  filename: string;
  configText?: string | null;
  /** openvpn://import-profile/... — opens OpenVPN Connect and imports the profile. */
  importUrl?: string | null;
};

type ExternalCredential = {
  kind: "l2tp" | "cisco" | "openvpn";
  servers: string[];
  username?: string | null;
  password?: string | null;
  psk?: string | null;
};

type ExternalConfigs = {
  files?: ExternalConfigFile[];
  credentials?: ExternalCredential[];
};

const KIND_LABEL: Record<string, string> = {
  wireguard: "WireGuard",
  openvpn: "OpenVPN",
  l2tp: "L2TP",
  cisco: "Cisco",
};

/**
 * WireGuard / OpenVPN files and L2TP / Cisco logins reported by an external panel
 * (Eylan). Renders nothing for 3x-ui subscriptions. Share links (sing-box) already
 * arrive as normal nodes, so they are not repeated here.
 */
export function ExternalConfigsPanel({
  id,
  isFa,
  onQr,
  className = "",
  itemClassName = "",
  buttonClassName = "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-black/5 px-3 text-xs font-semibold hover:bg-black/10 dark:bg-white/10",
}: {
  id: string;
  isFa: boolean;
  onQr: (text: string) => void;
  className?: string;
  itemClassName?: string;
  buttonClassName?: string;
}) {
  const { data: output } = useClientOutput(id);
  const [copied, setCopied] = useState<string | null>(null);
  const configs = (output?.payload as { configs?: ExternalConfigs } | undefined)?.configs;
  const files = configs?.files || [];
  const credentials = configs?.credentials || [];
  if (!files.length && !credentials.length) return null;

  const tf = (fa: string, en: string) => (isFa ? fa : en);
  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      /* ignore */
    }
  };

  // Keep panel order, grouped by protocol + group (e.g. "WireGuard · Turkey").
  const groups: Array<{ key: string; title: string; items: ExternalConfigFile[] }> = [];
  for (const file of files) {
    const title = `${KIND_LABEL[file.kind] || file.kind} · ${file.group}`;
    const key = `${file.kind}|${file.group}`;
    let g = groups.find((x) => x.key === key);
    if (!g) {
      g = { key, title, items: [] };
      groups.push(g);
    }
    g.items.push(file);
  }

  return (
    <section className={className} dir={isFa ? "rtl" : "ltr"}>
      <div className="mb-3 flex items-end justify-between gap-3">
        <h3 className="text-sm font-semibold tracking-wide">
          {tf("فایل‌های اتصال", "Connection files")}
        </h3>
        {files.length ? (
          <span className="text-xs opacity-60">
            {files.length} {tf("فایل", "files")}
          </span>
        ) : null}
      </div>

      <div className="space-y-4">
        {groups.map((g) => (
          <div key={g.key}>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider opacity-60">
              {g.title}
            </div>
            <ul className="space-y-2">
              {g.items.map((file) => (
                <li
                  key={file.index}
                  className={`flex items-center gap-3 rounded-2xl px-3.5 py-3 ${itemClassName}`}
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-[9px] font-extrabold uppercase tracking-wide text-white">
                    {file.kind === "wireguard" ? "WG" : "OVPN"}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{file.name}</div>
                    <div className="truncate text-xs opacity-50" dir="ltr">
                      {file.filename}
                    </div>
                  </div>
                  <a
                    href={`${API_BASE}/subscriptions/${encodeURIComponent(id)}/files/${file.index}`}
                    download={file.filename}
                    className={buttonClassName}
                  >
                    <Download size={14} />
                    <span className="hidden sm:inline">{tf("دانلود", "Download")}</span>
                  </a>
                  {file.importUrl ? (
                    <a
                      href={file.importUrl}
                      className={buttonClassName}
                      title={tf("افزودن مستقیم به OpenVPN", "Import into OpenVPN")}
                    >
                      <Smartphone size={14} />
                      <span className="hidden sm:inline">{tf("افزودن به برنامه", "Import")}</span>
                    </a>
                  ) : null}
                  {file.configText ? (
                    <button
                      type="button"
                      onClick={() => onQr(String(file.configText))}
                      className={buttonClassName}
                      aria-label="QR"
                    >
                      <QrCode size={14} />
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ))}

        {credentials.map((c, ci) => {
          const rows: Array<[string, string]> = [];
          if (c.servers.length) rows.push([tf("سرور", "Server"), c.servers.join(", ")]);
          if (c.username) rows.push([tf("نام کاربری", "Username"), c.username]);
          if (c.password) rows.push([tf("رمز عبور", "Password"), c.password]);
          if (c.psk) rows.push(["PSK", c.psk]);
          return (
            <div key={`cred-${ci}`}>
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider opacity-60">
                {KIND_LABEL[c.kind] || c.kind}
              </div>
              <ul className={`divide-y divide-black/5 rounded-2xl dark:divide-white/5 ${itemClassName}`}>
                {rows.map(([label, value]) => {
                  const key = `cred-${ci}-${label}`;
                  return (
                    <li key={key} className="flex items-center gap-3 px-3.5 py-2.5">
                      <span className="w-24 shrink-0 text-xs opacity-60">{label}</span>
                      <span className="min-w-0 flex-1 truncate font-mono text-sm" dir="ltr">
                        {value}
                      </span>
                      <button
                        type="button"
                        onClick={() => copy(value, key)}
                        className={buttonClassName}
                        aria-label={tf("کپی", "Copy")}
                      >
                        {copied === key ? <Check size={14} /> : <Copy size={14} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
