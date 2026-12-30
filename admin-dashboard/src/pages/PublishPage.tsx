import { PackageCheck } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api } from '../api';

interface DatasetVersionRow {
  datasetVersion: string;
  recordCount: number;
  sourceCoverage: string;
  sha256: string;
  publishedBy: string;
  publishedAt: string;
}

export function PublishPage() {
  const [versions, setVersions] = useState<DatasetVersionRow[]>([]);
  const [versionInput, setVersionInput] = useState('2025.05.2');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const res = await api.get('/admin/datasets');
    setVersions(res.data.items || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handlePublish = async (e: FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    try {
      const res = await api.post('/admin/datasets/publish', { datasetVersion: versionInput.trim() });
      setMsg(
        `Published signed dataset v${res.data.datasetVersion} (${res.data.recordCount} approved records).`
      );
      void load();
    } catch (error: unknown) {
      setErr(
        (error as { response?: { data?: { error?: string } } })?.response?.data?.error ||
          'Failed to publish dataset'
      );
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#172B2A]">Publish Signed Dataset</h1>
        <p className="text-sm text-slate-500">
          Packages all approved, non-superseded records into a SHA-256 + Ed25519 signed bundle for
          mobile synchronization.
        </p>
      </div>

      <form
        onSubmit={handlePublish}
        className="bg-white rounded-xl border border-slate-200 p-6 flex flex-wrap gap-4 items-end max-w-2xl"
      >
        <div className="flex-1 min-w-48">
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Dataset Version (X.Y.Z)
          </label>
          <input
            value={versionInput}
            onChange={(e) => setVersionInput(e.target.value)}
            placeholder="2025.05.2"
            required
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#087F5B] hover:bg-[#065F46] text-white text-sm font-semibold cursor-pointer"
        >
          <PackageCheck className="w-4 h-4" /> Publish Signed Bundle
        </button>
      </form>

      {msg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          {msg}
        </div>
      )}
      {err && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
          {err}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-600 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Version</th>
              <th className="px-4 py-3">Records</th>
              <th className="px-4 py-3">Coverage</th>
              <th className="px-4 py-3">SHA-256</th>
              <th className="px-4 py-3">Published By</th>
              <th className="px-4 py-3">Published At</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {versions.map((v) => (
              <tr key={v.datasetVersion}>
                <td className="px-4 py-3 font-mono font-bold text-[#087F5B]">{v.datasetVersion}</td>
                <td className="px-4 py-3">{v.recordCount}</td>
                <td className="px-4 py-3 text-slate-600">{v.sourceCoverage}</td>
                <td className="px-4 py-3 font-mono text-xs text-slate-500">
                  {v.sha256.slice(0, 16)}...
                </td>
                <td className="px-4 py-3 text-slate-600">{v.publishedBy}</td>
                <td className="px-4 py-3 text-slate-500 text-xs">{v.publishedAt}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
