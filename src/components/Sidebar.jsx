import React from 'react';
import {
  Building2,
  Users,
  Layers,
  LayoutDashboard,
  ShieldCheck,
  LogOut,
  X,
  ChevronsLeft,
  ChevronsRight
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'clients', label: 'Corporate Clients', icon: Building2 },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'schemes', label: 'Pension Schemes', icon: Layers },
  { id: 'users', label: 'User Accounts', icon: ShieldCheck },
];

export default function Sidebar({
  activeTab,
  setActiveTab,
  user,
  onLogout,
  collapsed = false,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile
}) {
  const isAdmin = user && (user.role === 1 || user.role === 'Admin');

  const handleSelect = (id) => {
    setActiveTab(id);
    if (onCloseMobile) onCloseMobile();
  };

  const renderSidebarContent = (isMobile = false) => {
    const isCollapsed = !isMobile && collapsed;

    return (
      <div
        className={`flex flex-col h-full bg-white border-r border-gray-200 select-none transition-all duration-150 ease-out ${
          isCollapsed ? 'w-16' : 'w-60'
        }`}
      >
        {/* Brand Header */}
        <div
          className={`h-14 flex items-center border-b border-gray-200 shrink-0 ${
            isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          {isCollapsed ? (
            <button
              onClick={onToggleCollapse}
              title="Expand sidebar"
              className="w-8 h-8 rounded-md bg-[#183766] hover:bg-[#122a4e] flex items-center justify-center text-white font-bold text-xs tracking-tight transition-colors"
            >
              MP
            </button>
          ) : (
            <span className="font-semibold text-sm text-gray-900 tracking-tight truncate">
              MicroPhoenix
            </span>
          )}

          {!isMobile && !isCollapsed && onToggleCollapse && (
            <button
              onClick={onToggleCollapse}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="p-1.5 rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
            >
              <ChevronsLeft className="w-4 h-4" />
            </button>
          )}

          {isMobile && onCloseMobile && (
            <button
              onClick={onCloseMobile}
              className="p-1 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Navigation */}
        <nav
          className={`flex-1 py-4 space-y-1 overflow-y-auto ${
            isCollapsed ? 'px-2' : 'px-3'
          }`}
          aria-label="Primary Navigation"
        >
          {!isCollapsed && (
            <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              Workspace
            </div>
          )}
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              activeTab === item.id ||
              (item.id === 'clients' && activeTab === 'client-detail') ||
              (item.id === 'customers' && activeTab === 'customer-detail');

            return (
              <button
                key={item.id}
                onClick={() => handleSelect(item.id)}
                title={isCollapsed ? item.label : undefined}
                className={`w-full flex items-center rounded-md text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#183766] ${
                  isCollapsed
                    ? 'justify-center py-2.5 px-0'
                    : 'gap-2.5 px-2.5 py-2 text-left'
                } ${
                  isActive
                    ? 'bg-[#eef2f7] text-[#183766] font-semibold'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-[#183766]' : 'text-gray-400'
                  }`}
                />
                {!isCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Bottom Expand Button (when collapsed) + User & Sign Out */}
        <div className="p-2.5 border-t border-gray-200 bg-gray-50/70 shrink-0 space-y-2">
          {!isMobile && isCollapsed && onToggleCollapse && (
            <button
              onClick={onToggleCollapse}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="w-full flex items-center justify-center py-1.5 rounded-md text-gray-500 hover:text-gray-900 hover:bg-gray-200/70 transition-colors"
            >
              <ChevronsRight className="w-4 h-4" />
            </button>
          )}

          {user && !isCollapsed && (
            <div className="flex items-center justify-between gap-2 px-1.5">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-gray-900 truncate">
                  {user.email?.split('@')[0]}
                </div>
                <div className="text-[11px] text-gray-500 truncate">
                  {user.email}
                </div>
              </div>
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded border border-gray-200 bg-white text-gray-700 shrink-0">
                {isAdmin ? 'Admin' : 'Member'}
              </span>
            </div>
          )}

          {user && (
            <button
              onClick={onLogout}
              title={isCollapsed ? 'Sign Out' : undefined}
              className={`w-full flex items-center justify-center gap-1.5 rounded-md border border-gray-300 bg-white text-xs font-medium text-gray-700 hover:bg-[#fef2f2] hover:text-[#b91c1c] hover:border-[#fecaca] transition-colors group ${
                isCollapsed ? 'py-2 px-0' : 'px-3 py-1.5'
              }`}
            >
              <LogOut className="w-3.5 h-3.5 text-gray-500 group-hover:text-[#b91c1c] transition-colors shrink-0" />
              {!isCollapsed && <span>Sign Out</span>}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden md:block shrink-0">{renderSidebarContent(false)}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-gray-900/30"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{renderSidebarContent(true)}</div>
        </div>
      )}
    </>
  );
}
