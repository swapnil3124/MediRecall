import {
  ClipboardCheck,
  Database,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  LogOut,
  PackageCheck,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { api } from '../api';

export function AdminLayout() {
  const navigate = useNavigate();
  const rawUser = localStorage.getItem('medirecall_admin_user');
  const user = rawUser ? (JSON.parse(rawUser) as { name: string; email: string; role: string }) : null;

  const handleLogout = async () => {
    try {
      await api.post('/admin/logout');
    } catch {
      // ignore
    }
    localStorage.removeItem('medirecall_admin_token');
    localStorage.removeItem('medirecall_admin_user');
    navigate('/login');
  };

  const navItems = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/sources', label: 'Source PDFs', icon: FileSpreadsheet },
    { to: '/import', label: 'Record Import', icon: Upload },
    { to: '/reviews', label: 'Review Workspace', icon: ClipboardCheck },
    { to: '/alerts', label: 'Alert Ledger', icon: Database },
    { to: '/publish', label: 'Publish Dataset', icon: PackageCheck },
    { to: '/audit-logs', label: 'Audit Logs', icon: History },
  ];

  return (
    <div className="min-h-screen flex bg-[#F5F8F7]">
      <aside className="w-64 bg-[#172B2A] text-white flex flex-col shrink-0">
        <div className="p-5 border-b border-white/10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#087F5B] flex items-center justify-center">
            <ShieldCheck className="w-6 h-6 text-white" />
          </div>
          <div>
            <div className="font-bold text-lg leading-tight">MediRecall</div>
            <div className="text-xs text-emerald-300">Admin Ledger Portal</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                    isActive
                      ? 'bg-[#087F5B] text-white'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          {user && (
            <div className="text-xs">
              <div className="font-semibold text-white">{user.name}</div>
              <div className="text-slate-400 truncate">{user.email}</div>
              <span className="inline-block mt-1 px-2 py-0.5 rounded bg-emerald-900/60 text-emerald-300 text-[10px] font-semibold">
                {user.role}
              </span>
            </div>
          )}
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-red-600/80 text-sm font-medium transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      <main className="flex-1 p-8 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}
