import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api';

interface DashboardStats {
  totalRecords: number;
  approvedRecords: number;
  publishedRecords: number;
  pendingReviews: number;
  rejectedRecords: number;
  nsqCount: number;
  spuriousCount: number;
  sourceCount: number;
  latestDatasetVersion: string | null;
  monthlyTrends: Array<{ month: string; count: number }>;
}

export function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/admin/stats')
      .then((res) => setStats(res.data))
      .catch(() => setError('Could not load dashboard statistics. Ensure backend is running.'));
  }, []);

  if (error) {
    return <div className="p-4 rounded-xl bg-red-50 text-red-700 border border-red-200">{error}</div>;
  }
  if (!stats) {
    return <div className="text-slate-500">Loading dashboard metrics...</div>;
  }

  const cards = [
    { label: 'Reviewed & Approved', value: stats.approvedRecords, tone: 'text-[#087F5B]' },
    { label: 'Published to Mobile', value: stats.publishedRecords, tone: 'text-emerald-700' },
    { label: 'Pending Review', value: stats.pendingReviews, tone: 'text-amber-600' },
    { label: 'NSQ Records (Approved)', value: stats.nsqCount, tone: 'text-slate-800' },
    { label: 'Spurious Records (Approved)', value: stats.spuriousCount, tone: 'text-red-600' },
    { label: 'Source Documents', value: stats.sourceCount, tone: 'text-slate-800' },
    { label: 'Latest Dataset Version', value: stats.latestDatasetVersion || 'None', tone: 'text-[#087F5B]' },
    { label: 'Total Ledger Rows', value: stats.totalRecords, tone: 'text-slate-700' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#172B2A]">Ledger Overview</h1>
        <p className="text-sm text-slate-500">
          Real-time statistics from MongoDB approved and pending CDSCO alert records.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => (
          <div key={c.label} className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="text-xs font-semibold text-slate-500">{c.label}</div>
            <div className={`text-2xl font-extrabold mt-2 ${c.tone}`}>{c.value}</div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-6">
        <h2 className="text-base font-bold text-[#172B2A] mb-4">Monthly Alert Record Volume</h2>
        {stats.monthlyTrends.length === 0 ? (
          <p className="text-sm text-slate-500">No dated alert records imported yet.</p>
        ) : (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.monthlyTrends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#087F5B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
