import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';

interface AlertRow {
  recordId: string;
  medicineName: string | null;
  batchNumber: string | null;
  manufacturerName: string | null;
  alertCategory: string;
  reviewStatus: string;
  isPublished: boolean;
  alertPublicationDate: string | null;
}

export function AlertsPage() {
  const [items, setItems] = useState<AlertRow[]>([]);
  const [status, setStatus] = useState('ALL');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    const res = await api.get(`/admin/reviews?status=${status}&search=${encodeURIComponent(search)}&limit=50`);
    setItems(res.data.items || []);
  }, [search, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSupersede = async (recordId: string) => {
    await api.patch(`/admin/alerts/${recordId}`, {
      reviewStatus: 'SUPERSEDED',
      supersededBy: 'CORRIGENDUM',
      reviewerNotes: 'Marked superseded in Alert Ledger',
    });
    void load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#172B2A]">Medicine Alert Management</h1>
        <p className="text-sm text-slate-500">
          Search, inspect, and manage approved, pending, rejected, or superseded records.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search medicine, batch, manufacturer..."
          className="flex-1 min-w-60 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
        >
          <option value="ALL">All Statuses</option>
          <option value="APPROVED">Approved</option>
          <option value="PENDING_REVIEW">Pending Review</option>
          <option value="REJECTED">Rejected</option>
          <option value="SUPERSEDED">Superseded</option>
        </select>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-600 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Medicine</th>
              <th className="px-4 py-3">Batch</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Published</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((r) => (
              <tr key={r.recordId} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium text-[#172B2A]">{r.medicineName || '—'}</td>
                <td className="px-4 py-3 font-mono text-xs font-semibold">{r.batchNumber || '—'}</td>
                <td className="px-4 py-3 text-xs">{r.alertCategory}</td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 text-slate-700">
                    {r.reviewStatus}
                  </span>
                </td>
                <td className="px-4 py-3 text-xs">{r.isPublished ? 'Yes' : 'No'}</td>
                <td className="px-4 py-3">
                  {r.reviewStatus === 'APPROVED' && (
                    <button
                      onClick={() => void handleSupersede(r.recordId)}
                      className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
                    >
                      Mark Superseded
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
