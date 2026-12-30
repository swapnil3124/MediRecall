import { useEffect, useState } from 'react';
import { api } from '../api';

interface AuditRow {
  _id: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  createdAt: string;
}

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditRow[]>([]);

  useEffect(() => {
    api.get('/admin/audit-logs?limit=100').then((res) => setLogs(res.data.items || []));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#172B2A]">Administrator Audit Logs</h1>
        <p className="text-sm text-slate-500">
          Immutable log of imports, edits, approvals, rejections, and signed publications.
        </p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-600 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Administrator</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Target</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.map((l) => (
              <tr key={l._id}>
                <td className="px-4 py-3 text-xs text-slate-500">{l.createdAt}</td>
                <td className="px-4 py-3 font-medium">{l.actorEmail}</td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-xs font-mono font-semibold">
                    {l.action}
                  </span>
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  {l.targetType}: {l.targetId}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
