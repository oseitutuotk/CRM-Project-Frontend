import React from 'react';
import {
  Building2,
  Users,
  Layers,
  Coins,
  Plus,
  ArrowRight,
  UserPlus
} from 'lucide-react';

export default function Dashboard({
  clients = [],
  customers = [],
  schemes = [],
  enrollments = [],
  onNavigate,
  onQuickAction,
  onNavigateToClient,
  onNavigateToCustomer
}) {
  const totalBalance = enrollments.reduce((acc, curr) => acc + (Number(curr.balance) || 0), 0);
  const tier2Count = schemes.filter((s) => s.tier === 0 || s.tier === 'Tier2').length;
  const tier3Count = schemes.filter((s) => s.tier === 1 || s.tier === 'Tier3').length;

  const stats = [
    {
      title: 'Corporate Clients',
      value: clients.length.toLocaleString(),
      meta: 'Sponsor companies',
      icon: Building2,
      actionTab: 'clients',
    },
    {
      title: 'Customers',
      value: customers.length.toLocaleString(),
      meta: 'Registered contributors',
      icon: Users,
      actionTab: 'customers',
    },
    {
      title: 'Pension Schemes',
      value: schemes.length.toLocaleString(),
      meta: `${tier2Count} Tier 2 · ${tier3Count} Tier 3`,
      icon: Layers,
      actionTab: 'schemes',
    },
    {
      title: 'Total Funds Managed',
      value: `GH₵ ${totalBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      meta: `${enrollments.length} active enrollments`,
      icon: Coins,
      actionTab: 'customers',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header + Primary Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-gray-900 tracking-tight">
            Overview
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Summary of corporate clients, contributors, schemes, and managed balances.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onQuickAction('add-client')}
            className="mp-btn-secondary inline-flex items-center gap-1.5 px-3 py-2"
          >
            <Building2 className="w-3.5 h-3.5 text-gray-500" />
            Register Client
          </button>
          <button
            onClick={() => onQuickAction('add-scheme')}
            className="mp-btn-secondary inline-flex items-center gap-1.5 px-3 py-2"
          >
            <Plus className="w-3.5 h-3.5 text-gray-500" />
            Create Scheme
          </button>
          <button
            onClick={() => onQuickAction('add-customer')}
            className="mp-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Register Customer
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat, idx) => {
          const Icon = stat.icon;
          return (
            <button
              key={idx}
              onClick={() => onNavigate(stat.actionTab)}
              className="mp-card p-4 text-left hover:border-gray-300 transition-colors group"
            >
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-medium text-gray-500">
                  {stat.title}
                </span>
                <Icon className="w-4 h-4 text-gray-400 group-hover:text-[#183766] transition-colors" />
              </div>

              <div className="text-2xl font-semibold text-gray-900 tracking-tight tabular-nums">
                {stat.value}
              </div>

              <div className="flex items-center justify-between text-[11px] text-gray-500 mt-1.5">
                <span className="truncate">{stat.meta}</span>
                <ArrowRight className="w-3.5 h-3.5 text-gray-300 group-hover:text-[#183766] transition-colors shrink-0" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Two-Column Directory Previews */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Corporate Clients Preview */}
        <div className="lg:col-span-2 mp-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-gray-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-gray-900">Corporate Clients</h2>
              <p className="text-[11px] text-gray-500">Recent sponsor employers</p>
            </div>
            <button
              onClick={() => onNavigate('clients')}
              className="text-xs font-medium text-[#183766] hover:underline inline-flex items-center gap-1"
            >
              View all ({clients.length})
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {clients.length === 0 ? (
            <div className="py-10 px-6 text-center">
              <p className="text-xs text-gray-500 mb-3">No corporate clients registered yet.</p>
              <button
                onClick={() => onQuickAction('add-client')}
                className="mp-btn-primary px-3 py-1.5"
              >
                Register First Client
              </button>
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {clients.slice(0, 5).map((client) => {
                const recordId = client.petraID || client.petraId;
                return (
                  <div
                    key={recordId}
                    onClick={() => onNavigateToClient ? onNavigateToClient(recordId) : onNavigate('clients')}
                    className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-gray-50 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-gray-900 truncate">
                          {client.name}
                        </span>
                        <span className="font-mono text-[11px] text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                          {recordId}
                        </span>
                      </div>
                      <div className="text-[11px] text-gray-500 truncate mt-0.5">
                        {client.companyContact} · {client.email}
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-gray-300 shrink-0" />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Customers Preview */}
        <div className="mp-card overflow-hidden flex flex-col justify-between">
          <div>
            <div className="px-5 py-3.5 border-b border-gray-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-gray-900">Recent Customers</h2>
                <p className="text-[11px] text-gray-500">Latest contributors</p>
              </div>
              <button
                onClick={() => onNavigate('customers')}
                className="text-xs font-medium text-[#183766] hover:underline inline-flex items-center gap-1"
              >
                All ({customers.length})
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {customers.length === 0 ? (
              <div className="py-10 px-6 text-center text-xs text-gray-500">
                No contributors registered yet.
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {customers.slice(0, 5).map((cust) => {
                  const recordId = cust.petraID || cust.petraId;
                  return (
                    <div
                      key={recordId}
                      onClick={() => onNavigateToCustomer ? onNavigateToCustomer(recordId) : onNavigate('customers')}
                      className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-gray-50 cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-gray-900 truncate">
                          {cust.name}
                        </div>
                        <div className="text-[11px] font-mono text-gray-500">
                          {recordId}
                        </div>
                      </div>
                      <span className="font-mono text-[11px] font-medium text-gray-700 bg-gray-100 border border-gray-200 px-2 py-0.5 rounded shrink-0">
                        {cust.pensionNumber}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
