import { Upload } from 'lucide-react';
import { ChangeEvent, useState } from 'react';
import { api } from '../api';

export function ImportPage() {
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setStatusMsg('');
    setLoading(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const rawRecords = Array.isArray(parsed) ? parsed : parsed.records || [];
      // Map snake_case Python pipeline fields to camelCase backend API schema
      const mapped = rawRecords.map((r: Record<string, unknown>) => ({
        recordId: r.recordId || r.record_id,
        sourceId: r.sourceId || r.source_id,
        medicineName: r.medicineName ?? r.medicine_name ?? null,
        normalizedMedicineName: r.normalizedMedicineName ?? r.normalized_medicine_name ?? null,
        strength: r.strength ?? null,
        dosageForm: r.dosageForm ?? r.dosage_form ?? null,
        manufacturerName: r.manufacturerName ?? r.manufacturer_name ?? null,
        normalizedManufacturerName:
          r.normalizedManufacturerName ?? r.normalized_manufacturer_name ?? null,
        manufacturerAddress: r.manufacturerAddress ?? r.manufacturer_address ?? null,
        batchNumber: r.batchNumber ?? r.batch_number ?? null,
        normalizedBatchNumber: r.normalizedBatchNumber ?? r.normalized_batch_number ?? null,
        manufacturingDate: r.manufacturingDate ?? r.manufacturing_date ?? null,
        normalizedMfgDate: r.normalizedMfgDate ?? r.normalized_mfg_date ?? null,
        expiryDate: r.expiryDate ?? r.expiry_date ?? null,
        normalizedExpDate: r.normalizedExpDate ?? r.normalized_exp_date ?? null,
        alertCategory: r.alertCategory || r.alert_category || 'OTHER',
        failureReason: r.failureReason ?? r.failure_reason ?? null,
        testingLab: r.testingLab ?? r.testing_lab ?? null,
        alertPublicationDate: r.alertPublicationDate ?? r.alert_publication_date ?? null,
        sourceDocumentTitle: r.sourceDocumentTitle || r.source_document_title,
        sourcePdfUrl: r.sourcePdfUrl || r.source_pdf_url,
        sourcePageNumber: Number(r.sourcePageNumber || r.source_page_number || 1),
        originalRawRecord: r.originalRawRecord || r.original_raw_record || {},
      }));

      const res = await api.post('/admin/import', { records: mapped });
      setStatusMsg(
        `Imported ${res.data.inserted} new records into PENDING_REVIEW (${res.data.skippedExisting} already existed).`
      );
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        (err instanceof Error ? err.message : 'Failed to parse or import JSON file.');
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-[#172B2A]">Import Pipeline Records</h1>
        <p className="text-sm text-slate-500">
          Upload validated JSON output from <code>data-pipeline/validate_records.py</code>. All
          imported records enter <strong>PENDING_REVIEW</strong> before publication.
        </p>
      </div>

      <label className="block border-2 border-dashed border-[#087F5B]/40 rounded-2xl bg-white p-10 text-center cursor-pointer hover:border-[#087F5B] transition">
        <Upload className="w-10 h-10 text-[#087F5B] mx-auto mb-3" />
        <div className="font-semibold text-[#172B2A]">
          {loading ? 'Importing records...' : 'Select extracted_records.json or pending_review.json'}
        </div>
        <div className="text-xs text-slate-500 mt-1">JSON format up to 2,000 records per batch</div>
        <input type="file" accept=".json" onChange={handleFile} className="hidden" />
      </label>

      {statusMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
          {errorMsg}
        </div>
      )}
    </div>
  );
}
