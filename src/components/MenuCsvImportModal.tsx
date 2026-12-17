import React, { useRef, useState } from 'react';
import {
  Download,
  Upload,
  X,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { supabase } from '@/lib/supabase';

export interface MenuCsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: () => Promise<void> | void;
}

interface ParsedMenuRow {
  rowNumber: number;
  category: string;
  name: string;
  description: string;
  price: number;
  is_veg: boolean;
  is_available: boolean;
  image_url: string;
  error?: string;
}

const TEMPLATE_HEADERS = [
  'category',
  'name',
  'description',
  'price',
  'is_veg',
  'is_available',
  'image_url',
];

const SAMPLE_ROWS = [
  [
    'Starters',
    'Paneer Tikka',
    'Char-grilled cottage cheese cubes in spiced yogurt marinade',
    '240',
    'true',
    'true',
    '',
  ],
  [
    'Main Course',
    'Chicken Kolhapuri',
    'Spicy traditional Kolhapuri masala chicken curry',
    '320',
    'false',
    'true',
    '',
  ],
  [
    'Breads',
    'Butter Naan',
    'Soft tandoor-baked flatbread brushed with butter',
    '50',
    'true',
    'true',
    '',
  ],
];

// Lightweight RFC-4180 CSV line parser that supports quoted commas
function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseBooleanCell(val: string | undefined, defaultValue: boolean): boolean {
  if (!val) return defaultValue;
  const v = val.trim().toLowerCase();
  if (['true', 'yes', '1', 'veg', 'y'].includes(v)) return true;
  if (['false', 'no', '0', 'non-veg', 'nonveg', 'n'].includes(v)) return false;
  return defaultValue;
}

export const MenuCsvImportModal: React.FC<MenuCsvImportModalProps> = ({
  isOpen,
  onClose,
  onImported,
}) => {
  const { activeOrg, activeOutlet } = useTenant();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [parsedRows, setParsedRows] = useState<ParsedMenuRow[]>([]);
  const [fileName, setFileName] = useState<string>('');
  const [importing, setImporting] = useState<boolean>(false);
  const [resultMessage, setResultMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  if (!isOpen) return null;

  const handleDownloadTemplate = () => {
    const lines = [
      TEMPLATE_HEADERS.join(','),
      ...SAMPLE_ROWS.map((row) =>
        row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',')
      ),
    ];
    // Prepend UTF-8 BOM (\uFEFF) so Excel preserves Devanagari/Marathi characters
    const csvContent = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'MenuOrbit_Menu_Import_Template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setResultMessage(null);

    const reader = new FileReader();
    reader.onload = (ev) => {
      const rawText = String(ev.target?.result ?? '').replace(/^\uFEFF/, '');
      const lines = rawText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);

      if (lines.length < 2) {
        setResultMessage({
          type: 'error',
          text: 'CSV file is empty or missing data rows.',
        });
        setParsedRows([]);
        return;
      }

      const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
      const colIdx = (name: string) => headers.indexOf(name);

      const idxCategory = colIdx('category');
      const idxName = colIdx('name');
      const idxDesc = colIdx('description');
      const idxPrice = colIdx('price');
      const idxVeg = colIdx('is_veg');
      const idxAvail = colIdx('is_available');
      const idxImg = colIdx('image_url');

      if (idxName === -1 || idxPrice === -1 || idxCategory === -1) {
        setResultMessage({
          type: 'error',
          text: 'Required columns missing. Please use the template with: category, name, price.',
        });
        setParsedRows([]);
        return;
      }

      const rows: ParsedMenuRow[] = lines.slice(1).map((line, i) => {
        const cols = parseCsvLine(line);
        const category = cols[idxCategory] || 'General';
        const name = cols[idxName] || '';
        const price = Number(cols[idxPrice]);

        let error: string | undefined;
        if (!name) error = 'Missing item name';
        else if (Number.isNaN(price) || price < 0) error = 'Invalid price';

        return {
          rowNumber: i + 2,
          category,
          name,
          description: idxDesc !== -1 ? cols[idxDesc] || '' : '',
          price: Number.isNaN(price) ? 0 : price,
          is_veg: parseBooleanCell(idxVeg !== -1 ? cols[idxVeg] : undefined, true),
          is_available: parseBooleanCell(
            idxAvail !== -1 ? cols[idxAvail] : undefined,
            true
          ),
          image_url: idxImg !== -1 ? cols[idxImg] || '' : '',
          error,
        };
      });

      setParsedRows(rows);
    };
    reader.readAsText(file, 'UTF-8');
  };

  const validRows = parsedRows.filter((r) => !r.error);
  const errorCount = parsedRows.length - validRows.length;

  const handleImportToDatabase = async () => {
    if (!activeOrg?.id || !activeOutlet?.id || validRows.length === 0) return;
    setImporting(true);
    setResultMessage(null);

    try {
      // 1. Fetch existing categories for this outlet
      const { data: existingCats } = await supabase
        .from('menu_categories')
        .select('id, name')
        .eq('outlet_id', activeOutlet.id);

      const categoryMap = new Map<string, string>();
      (existingCats ?? []).forEach((c: { id: string; name: string }) => {
        categoryMap.set(c.name.trim().toLowerCase(), c.id);
      });

      // 2. Create any new categories from the CSV
      const uniqueCategoryNames = Array.from(
        new Set(validRows.map((r) => r.category.trim()))
      );

      for (let i = 0; i < uniqueCategoryNames.length; i++) {
        const catName = uniqueCategoryNames[i];
        const key = catName.toLowerCase();
        if (!categoryMap.has(key)) {
          const { data: insertedCat, error: catErr } = await supabase
            .from('menu_categories')
            .insert({
              organization_id: activeOrg.id,
              outlet_id: activeOutlet.id,
              name: catName,
              sort_order: categoryMap.size + i,
              is_active: true,
            })
            .select('id')
            .single();

          if (catErr || !insertedCat) {
            throw new Error(
              `Could not create category "${catName}": ${catErr?.message ?? 'Unknown error'}`
            );
          }
          categoryMap.set(key, insertedCat.id);
        }
      }

      // 3. Bulk insert menu items
      const payload = validRows.map((row) => ({
        organization_id: activeOrg.id,
        outlet_id: activeOutlet.id,
        category_id: categoryMap.get(row.category.trim().toLowerCase()) ?? null,
        name: row.name,
        description: row.description || null,
        base_price: row.price,
        price: row.price,
        is_veg: row.is_veg,
        is_available: row.is_available,
        image_url: row.image_url || null,
      }));

      
      const { error: itemErr } = await supabase.from('menu_items').insert(payload);
      if (itemErr) {
        throw new Error(itemErr.message);
      }

      setResultMessage({
        type: 'success',
        text: `Imported ${validRows.length} menu item(s) successfully!`,
      });
      setParsedRows([]);
      setFileName('');
      await onImported();
    } catch (err) {
      setResultMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to import menu CSV.',
      });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Bulk Import Menu via CSV
              </h2>
              <p className="text-xs text-slate-500">
                Download the template, fill your dishes in Excel/Sheets, and upload.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Step 1: Download Template */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div>
              <div className="text-xs font-extrabold text-slate-900">
                Step 1: Download CSV Template
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Columns: <code className="font-mono">category, name, description, price, is_veg, is_available, image_url</code>
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-extrabold text-slate-800 hover:bg-slate-100"
            >
              <Download className="h-3.5 w-3.5 text-emerald-600" />
              Download Template
            </button>
          </div>

          {/* Step 2: Upload File */}
          <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-6 text-center">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <Upload className="mx-auto h-8 w-8 text-orange-500" />
            <div className="mt-2 text-xs font-extrabold text-slate-900">
              {fileName || 'Step 2: Choose your filled .CSV file'}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              UTF-8 supported (English &amp; Marathi / Devanagari names preserved)
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-3 rounded-xl bg-slate-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-slate-800"
            >
              Select CSV File
            </button>
          </div>

          {resultMessage && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
                resultMessage.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {resultMessage.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{resultMessage.text}</span>
            </div>
          )}

          {/* Preview Table */}
          {parsedRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-slate-700">
                  Preview: {validRows.length} valid row(s)
                  {errorCount > 0 ? `, ${errorCount} invalid` : ''}
                </span>
              </div>

              <div className="max-h-56 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">Category</th>
                      <th className="px-3 py-2">Dish Name</th>
                      <th className="px-3 py-2 text-right">Price</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedRows.map((row) => (
                      <tr
                        key={row.rowNumber}
                        className={row.error ? 'bg-red-50/70' : ''}
                      >
                        <td className="px-3 py-2 text-slate-400">{row.rowNumber}</td>
                        <td className="px-3 py-2 font-semibold text-slate-700">
                          {row.category}
                        </td>
                        <td className="px-3 py-2 font-bold text-slate-900">
                          {row.name || '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold">
                          ₹{row.price}
                        </td>
                        <td className="px-3 py-2">
                          {row.is_veg ? 'Veg' : 'Non-Veg'}
                        </td>
                        <td className="px-3 py-2">
                          {row.error ? (
                            <span className="font-bold text-red-600">{row.error}</span>
                          ) : (
                            <span className="font-bold text-emerald-600">Ready</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            Close
          </button>
          <button
            type="button"
            disabled={importing || validRows.length === 0}
            onClick={handleImportToDatabase}
            className="rounded-xl bg-orange-600 px-5 py-2 text-xs font-extrabold text-white hover:bg-orange-700 disabled:opacity-50"
          >
            {importing
              ? 'Importing...'
              : `Import ${validRows.length} Item(s)`}
          </button>
        </div>
      </div>
    </div>
  );
};