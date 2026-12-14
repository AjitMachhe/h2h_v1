import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  QrCode,
  Download,
  Printer,
  Save,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { supabase } from '@/lib/supabase';

interface QrPosterItem {
  key: string;
  title: string;
  subtitle: string;
  url: string;
  dataUrl: string;
}

export const QrGeneratorPage: React.FC = () => {
  const { activeOrg, activeOutlet, activeOutletSettings, refreshTenantData } = useTenant();

  const [tableCount, setTableCount] = useState<number>(10);
  const [savingTables, setSavingTables] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [posters, setPosters] = useState<QrPosterItem[]>([]);
  const [generating, setGenerating] = useState(true);

  useEffect(() => {
    if (activeOutletSettings?.table_count !== undefined) {
      setTableCount(Number(activeOutletSettings.table_count) || 10);
    }
  }, [activeOutletSettings?.table_count]);

  const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://h2h.app';
  const outletSlug = activeOutlet?.slug ?? 'store';

  useEffect(() => {
    let active = true;

    const buildQrCodes = async () => {
      if (!activeOutlet) return;
      setGenerating(true);

      const targets: { key: string; title: string; subtitle: string; url: string }[] = [
        {
          key: 'storefront',
          title: 'Direct Delivery & Takeaway',
          subtitle: 'Scan to browse menu & order online',
          url: `${originUrl}/r/${outletSlug}`,
        },
      ];

      const safeCount = Math.max(0, Math.min(100, Number(tableCount) || 0));
      for (let t = 1; t <= safeCount; t += 1) {
        targets.push({
          key: `table-${t}`,
          title: `Table #${t}`,
          subtitle: 'Scan to order directly from your table',
          url: `${originUrl}/r/${outletSlug}?table=${t}`,
        });
      }

      const generated: QrPosterItem[] = await Promise.all(
        targets.map(async (item) => {
          const dataUrl = await QRCode.toDataURL(item.url, {
            width: 512,
            margin: 2,
            color: {
              dark: '#0f172a',
              light: '#ffffff',
            },
          });
          return { ...item, dataUrl };
        })
      );

      if (active) {
        setPosters(generated);
        setGenerating(false);
      }
    };

    buildQrCodes();
    return () => {
      active = false;
    };
  }, [activeOutlet, outletSlug, originUrl, tableCount]);

  const handleSaveTableCount = async () => {
    if (!activeOutlet) return;
    setSavingTables(true);
    setSavedNotice(false);

    const safeCount = Math.max(0, Math.min(100, Number(tableCount) || 0));
    await supabase
      .from('outlet_settings')
      .update({ table_count: safeCount })
      .eq('outlet_id', activeOutlet.id);

    await refreshTenantData();
    setSavingTables(false);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  const handleDownloadPosterPng = (poster: QrPosterItem) => {
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 920;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Orange Header Banner
    ctx.fillStyle = '#ea580c';
    ctx.fillRect(0, 0, canvas.width, 160);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(activeOrg?.brand_name || 'H2H Restaurant', 360, 72);

    ctx.font = '600 22px system-ui, sans-serif';
    ctx.fillText(activeOutlet?.name || '', 360, 118);

    // Title
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 42px system-ui, sans-serif';
    ctx.fillText(poster.title, 360, 235);

    ctx.fillStyle = '#475569';
    ctx.font = '24px system-ui, sans-serif';
    ctx.fillText(poster.subtitle, 360, 280);

    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 140, 320, 440, 440);

      ctx.fillStyle = '#64748b';
      ctx.font = '18px monospace';
      ctx.fillText(poster.url, 360, 815);

      ctx.fillStyle = '#ea580c';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText('Powered by H2H — Hotel to Home', 360, 868);

      const link = document.createElement('a');
      link.download = `${outletSlug}-${poster.key}-qr.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    };
    img.src = poster.dataUrl;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            QR Code &amp; Table Standee Generator
          </h1>
          <p className="text-sm text-slate-500">
            Print high-resolution QR codes for storefront takeaway/delivery and individual dine-in tables.
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
        >
          <Printer className="h-4 w-4" />
          Print All QR Posters
        </button>
      </div>

      {/* Table Count Configuration Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs print:hidden">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
            <QrCode className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">Dine-In Tables Count</div>
            <div className="text-xs text-slate-500">
              Generates QR standees from <code className="font-mono">?table=1</code> up to{' '}
              <code className="font-mono">?table={tableCount}</code>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <input
            type="number"
            min={0}
            max={100}
            value={tableCount}
            onChange={(e) => setTableCount(Number(e.target.value))}
            className="w-24 rounded-xl border border-slate-300 px-3 py-2 text-center text-sm font-bold focus:border-orange-500 focus:outline-none"
          />
          <button
            type="button"
            disabled={savingTables}
            onClick={handleSaveTableCount}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            {savingTables ? 'Saving...' : 'Save Table Count'}
          </button>
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Saved
            </span>
          )}
        </div>
      </div>

      {/* QR Posters Grid */}
      {generating ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Generating high-resolution QR posters...
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {posters.map((poster) => (
            <div
              key={poster.key}
              className="flex flex-col items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-2xs break-inside-avoid"
            >
              <div className="w-full rounded-xl bg-orange-600 px-3 py-2 text-white">
                <div className="text-sm font-extrabold">{activeOrg?.brand_name}</div>
                <div className="text-[11px] opacity-90">{activeOutlet?.name}</div>
              </div>

              <div className="mt-4">
                <h3 className="text-lg font-extrabold text-slate-900">{poster.title}</h3>
                <p className="text-xs text-slate-500">{poster.subtitle}</p>
              </div>

              <img
                src={poster.dataUrl}
                alt={poster.title}
                className="my-4 h-48 w-48 rounded-xl border border-slate-100 p-2"
              />

              <div className="w-full truncate rounded-lg bg-slate-50 px-2.5 py-1 font-mono text-[10px] text-slate-500">
                {poster.url}
              </div>

              <div className="mt-4 flex w-full gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => handleDownloadPosterPng(poster)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download PNG
                </button>
                <a
                  href={poster.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  title="Test QR URL"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};