import { ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';

interface SourceDoc {
  sourceId: string;
  title: string;
  url: string;
  publicationDate: string | null;
  alertCategory: string;
  sha256: string;
  pageCount: number | null;
  extractionStatus: string;
}

export function SourcesPage() {
  const [sources, setSources] = useState<SourceDoc[]>([]);

  useEffect(() => {
    api.get('/admin/sources').then((res) => setSources(res.data.items || []));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#172B2A]">Official CDSCO Source Documents</h1>
        <p className="text-sm text-slate-500">
          Imported official alert PDFs with SHA-256 provenance and extraction status.
        </p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Published</th>
              <th className="px-4 py-3">Pages</th>
              <th className="px-4 py-3">SHA-256</th>
              <th className="px-4 py-3">PDF</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sources.map((s) => (
              <tr key={s.sourceId} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium text-[#172B2A]">{s.title}</td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#087F5B] text-xs font-semibold">
                    {s.alertCategory}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-600">{s.publicationDate || 'N/A'}</td>
                <td className="px-4 py-3 text-slate-600">{s.pageCount ?? '—'}</td>
                <td className="px-4 py-3 font-mono text-xs text-slate-500">
                  {s.sha256.slice(0, 14)}...
                </td>
                <td className="px-4 py-3">
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#087F5B] font-semibold hover:underline"
                  >
                    Open <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </td>
              </tr>
            ))}
            {sources.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  No source documents imported yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
