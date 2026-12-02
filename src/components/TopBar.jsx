import React from 'react';
import { Menu, RefreshCw, PanelLeftClose, PanelLeftOpen } from 'lucide-react';

const TAB_TITLES = {
  dashboard: 'Overview',
  clients: 'Corporate Clients',
  'client-detail': 'Client Dossier',
  customers: 'Customers',
  'customer-detail': 'Customer Profile',
  schemes: 'Pension Schemes',
  users: 'User Accounts',
  'redemption-requests': 'Redemption Requests',
  'redemption-request-new': 'New Redemption Request',
  'redemption-request-detail': 'Redemption Request',
};

export default function TopBar({
  activeTab,
  loading,
  onRefresh,
  onOpenMobileMenu,
  sidebarCollapsed = false,
  onToggleSidebar,
  user,
  userName
}) {
  const title = TAB_TITLES[activeTab] || 'MicroPhoenix';
  const isAdmin = user && (user.role === 1 || user.role === 'Admin');
  const displayName = userName || user?.email?.split('@')[0] || '';

  return (
    <header className="h-14 bg-white border-b border-gray-200 px-4 sm:px-6 flex items-center justify-between shrink-0">
      <div className="flex items-center gap-2.5">
        <button
          onClick={onOpenMobileMenu}
          className="md:hidden p-1.5 rounded-md text-gray-600 hover:bg-gray-100 hover:text-gray-900"
          aria-label="Open navigation"
        >
          <Menu className="w-5 h-5" />
        </button>

        {onToggleSidebar && (
          <button
            onClick={onToggleSidebar}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden md:inline-flex p-1.5 rounded-md text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-colors"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}

        <h2 className="text-sm font-semibold text-gray-900 tracking-tight">
          {title}
        </h2>
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={onRefresh}
          disabled={loading}
          aria-label="Sync data"
          title="Sync data"
          className="p-1.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 hover:text-gray-900 transition-colors disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#183766]' : ''}`} />
        </button>

        {user && (
          <div className="hidden sm:flex items-center gap-2 pl-3 border-l border-gray-200 text-xs text-gray-600">
            <span className="font-medium text-gray-800">{displayName}</span>
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 border border-gray-200">
              {isAdmin ? 'Admin' : 'Member'}
            </span>
          </div>
        )}
      </div>
    </header>
  );
}
