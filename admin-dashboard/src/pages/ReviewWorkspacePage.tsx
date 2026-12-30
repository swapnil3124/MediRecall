import { Check, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';

interface ReviewItem {
  recordId: string;
  medicineName: string | null;
  batchNumber: string | null;
  manufacturerName: string | null;
  expiryDate: string | null;
  failureReason: string | null;
  alertCategory: string;
  sourceDocumentTitle: string;
  sourcePageNumber: number;
  sourcePdfUrl: string;
  reviewStatus: string;
  originalRawRecord?: Record<string, unknown>;
}

export function ReviewWorkspacePage() {
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [selected, setSelected] = useState<ReviewItem | null>(null);
  const [editForm, setEditForm] = useState({
    medicineName: '',
    batchNumber: '',
    manufacturerName: '',
    expiryDate: '',
    failureReason: '',
  });
  const [msg, setMsg] = useState('');

  const loadQueue = useCallback(async () => {
    const res = await api.get('/admin/reviews?status=PENDING_REVIEW&limit=50');
    const list = res.data.items || [];
    setItems(list);
    if (list.length > 0 && !selected) {
      selectItem(list[0]);
    }
  }, [selected]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const selectItem = (item: ReviewItem) => {
    setSelected(item);
    setEditForm({
      medicineName: item.medicineName || '',
      batchNumber: item.batchNumber || '',
      manufacturerName: item.manufacturerName || '',
      expiryDate: item.expiryDate || '',
      failureReason: item.failureReason || '',
    });
  };

  const handleSaveAndApprove = async () => {
    if (!selected) return;
    setMsg('');
    await api.patch(`/admin/alerts/${selected.recordId}`, editForm);
    await api.post(`/admin/alerts/${selected.recordId}/approve`, {
      notes: 'Verified in Admin Review Workspace',
    });
    setMsg(`Approved ${selected.recordId}`);
    setSelected(null);
    void loadQueue();
  };

  const handleReject = async () => {
    if (!selected) return;
    setMsg('');
    await api.patch(`/admin/alerts/${selected.recordId}`, {
      reviewStatus: 'REJECTED',
      reviewerNotes: 'Rejected in Admin Review Workspace',
    });
    setMsg(`Rejected ${selected.recordId}`);
    setSelected(null);
    void loadQueue();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#172B2A]">Review Workspace</h1>
        <p className="text-sm text-slate-500">
          Compare extracted fields against source PDF raw rows and approve or reject records.
        </p>
      </div>

      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2 max-h-[640px] overflow-y-auto">
          <div className="text-xs font-bold text-slate-500 uppercase mb-2">
            Pending Queue ({items.length})
          </div>
          {items.map((item) => (
            <button
              key={item.recordId}
              onClick={() => selectItem(item)}
              className={`w-full text-left p-3 rounded-lg border transition cursor-pointer ${
                selected?.recordId === item.recordId
                  ? 'border-[#087F5B] bg-emerald-50/60'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div className="text-xs font-bold text-[#087F5B]">{item.alertCategory}</div>
              <div className="font-semibold text-sm text-[#172B2A] truncate">
                {item.medicineName || 'Missing Medicine Name'}
              </div>
              <div className="text-xs text-slate-500">
                Batch: {item.batchNumber || 'MISSING'} • Page {item.sourcePageNumber}
              </div>
            </button>
          ))}
          {items.length === 0 && (
            <div className="text-sm text-slate-500 py-8 text-center">No records pending review.</div>
          )}
        </div>

        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-6">
          {selected ? (
            <div className="space-y-4">
              <div className="flex justify-between items-start border-b border-slate-100 pb-3">
                <div>
                  <div className="text-xs font-semibold text-slate-500">
                    {selected.sourceDocumentTitle} (Page {selected.sourcePageNumber})
                  </div>
                  <div className="font-mono text-xs text-slate-400">{selected.recordId}</div>
                </div>
                <a
                  href={selected.sourcePdfUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-semibold text-[#087F5B] hover:underline"
                >
                  View Source PDF
                </a>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Medicine Name
                  </label>
                  <input
                    value={editForm.medicineName}
                    onChange={(e) => setEditForm({ ...editForm, medicineName: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Batch Number
                  </label>
                  <input
                    value={editForm.batchNumber}
                    onChange={(e) => setEditForm({ ...editForm, batchNumber: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Manufacturer
                  </label>
                  <input
                    value={editForm.manufacturerName}
                    onChange={(e) => setEditForm({ ...editForm, manufacturerName: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Expiry Date
                  </label>
                  <input
                    value={editForm.expiryDate}
                    onChange={(e) => setEditForm({ ...editForm, expiryDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Failure Reason
                </label>
                <textarea
                  rows={2}
                  value={editForm.failureReason}
                  onChange={(e) => setEditForm({ ...editForm, failureReason: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
                <div className="text-xs font-bold text-slate-500 mb-1">Original Extracted Row</div>
                <pre className="text-xs text-slate-700 whitespace-pre-wrap overflow-x-auto">
                  {JSON.stringify(selected.originalRawRecord || {}, null, 2)}
                </pre>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => void handleSaveAndApprove()}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#087F5B] hover:bg-[#065F46] text-white text-sm font-semibold cursor-pointer"
                >
                  <Check className="w-4 h-4" /> Save & Approve
                </button>
                <button
                  onClick={() => void handleReject()}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer"
                >
                  <X className="w-4 h-4" /> Reject
                </button>
              </div>
            </div>
          ) : (
            <div className="text-slate-500 text-sm py-12 text-center">
              Select a pending alert record from the queue to review.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
