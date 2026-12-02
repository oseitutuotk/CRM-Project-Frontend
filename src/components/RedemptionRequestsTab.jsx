import React, { useEffect, useState } from 'react';
import { ArrowLeft, Download, FileText, Plus, RefreshCw } from 'lucide-react';
import { redemptionRequestsApi } from '../api';
import { tierLabel } from '../redemptionForm';
import { formatBytes, formatRedemptionValue } from '../redemptionRequestForm';
import { Notice, secondaryButton } from './redemptionUi';

const STATUSES = ['Pending', 'Approved', 'Rejected'];
const statusStyle = {
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  Approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Rejected: 'bg-rose-50 text-rose-800 border-rose-200',
};
const formatDate = (iso) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

function StatusBadge({ status }) {
  return (
    <span className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded border ${statusStyle[status] || 'bg-gray-50 text-gray-700 border-gray-200'}`}>
      {status}
    </span>
  );
}

// "Redemption-Requests": every request, newest first.
export default function RedemptionRequestsTab({ onNew, onOpen }) {
  const [status, setStatus] = useState('');
  const [list, setList] = useState({ status: 'loading', items: [] });
  const [request, setRequest] = useState(0);

  useEffect(() => {
    let ignore = false;
    redemptionRequestsApi.getAll({ status }).then((res) => {
      if (ignore) return;
      setList(res.ok && Array.isArray(res.data)
        ? { status: 'ready', items: res.data }
        : { status: 'error', items: [], error: res.message || res.error });
    });
    return () => {
      ignore = true;
    };
  }, [status, request]);

  const refresh = () => {
    setList((prev) => ({ ...prev, status: 'loading' }));
    setRequest((n) => n + 1);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-gray-500">Redemption-Requests</p>
          <h1 className="text-2xl font-semibold text-gray-900">Redemption Requests</h1>
        </div>
        <button
          type="button"
          onClick={onNew}
          className="inline-flex items-center gap-1.5 px-4 h-[38px] rounded-[3px] bg-[#183766] hover:bg-[#122a4e] text-white text-sm font-medium"
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> New Redemption Request
        </button>
      </div>

      <section className="bg-white rounded-[3px] border border-gray-200 border-t-[3px] border-t-[#183766] shadow-xs">
        <div className="px-5 py-3 border-b border-gray-200 flex flex-wrap items-center gap-3">
          <label htmlFor="rr-status-filter" className="text-sm text-gray-600">Status</label>
          <select
            id="rr-status-filter"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setList((prev) => ({ ...prev, status: 'loading' }));
            }}
            className="h-8 px-2 border border-gray-300 rounded-[3px] text-sm bg-white"
          >
            <option value="">All</option>
            {STATUSES.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          <button type="button" onClick={refresh} disabled={list.status === 'loading'} className={`${secondaryButton} ml-auto`}>
            <RefreshCw className={`w-3.5 h-3.5 ${list.status === 'loading' ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
          </button>
        </div>

        {list.status === 'error' && (
          <div className="p-5"><Notice tone="error" role="alert">{list.error || "The requests couldn't be loaded."}</Notice></div>
        )}

        <div className="overflow-x-auto" aria-busy={list.status === 'loading'}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-500 border-b border-gray-200 bg-gray-50">
                <th scope="col" className="px-5 py-2.5 font-medium">#</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Request date</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Customer</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Product</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Type</th>
                <th scope="col" className="px-3 py-2.5 font-medium text-right">Value</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Assigned to</th>
                <th scope="col" className="px-5 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {list.status === 'ready' && list.items.length === 0 && (
                <tr><td colSpan={8} className="px-5 py-10 text-center text-gray-400">No redemption requests{status ? ` with status ${status}` : ''} yet.</td></tr>
              )}
              {list.items.map((item) => (
                <tr key={item.id} className="hover:bg-[#f7f9fc]">
                  <td className="px-5 py-2.5">
                    <button type="button" onClick={() => onOpen(item.id)} className="font-semibold text-[#183766] hover:underline">
                      #{item.id}
                    </button>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{formatDate(item.requestDate)}</td>
                  <td className="px-3 py-2.5">
                    <span className="block">{item.customerName}</span>
                    <span className="text-xs text-gray-400">{item.customerPetraID}{item.clientName ? ` · ${item.clientName}` : ''}</span>
                  </td>
                  <td className="px-3 py-2.5">{item.schemeName} <span className="text-xs text-gray-400">({item.schemeCode})</span></td>
                  <td className="px-3 py-2.5">
                    <span className="block">{item.redemptionType}</span>
                    <span className="text-xs text-gray-400">{item.requestType}</span>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap">{formatRedemptionValue(item.redemptionType, item.redemptionValue)}</td>
                  <td className="px-3 py-2.5">{item.assignedToName || '—'}</td>
                  <td className="px-5 py-2.5"><StatusBadge status={item.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

// One request, read-only, with its attachments.
export function RedemptionRequestDetail({ requestId, onBack }) {
  const [state, setState] = useState({ status: 'loading' });
  const [downloadError, setDownloadError] = useState('');

  useEffect(() => {
    let ignore = false;
    redemptionRequestsApi.getById(requestId).then((res) => {
      if (ignore) return;
      setState(res.ok && res.data?.request
        ? { status: 'ready', item: res.data.request, createdByName: res.data.createdByName }
        : { status: 'error', error: res.message || res.error });
    });
    return () => {
      ignore = true;
    };
  }, [requestId]);

  const download = async (attachment) => {
    setDownloadError('');
    const res = await redemptionRequestsApi.downloadAttachment(requestId, attachment);
    if (!res.ok) setDownloadError(`${attachment.fileName} couldn't be downloaded. Try again.`);
  };

  const item = state.item;
  const yesNo = (value) => (value ? 'Yes' : 'No');
  const sections = item && [
    ['Request', [
      ['Requestor Type', item.requestorType],
      ['Request Type', item.requestType],
      ['Assigned To', item.assignedToName || item.assignedToEmail],
      ['Request Date', formatDate(item.requestDate)],
    ]],
    ['Customer', [
      ['Customer', `${item.customerName} (${item.customerPetraID})`],
      ['Pension number', item.customerPensionNumber],
      ['Company', item.clientName ? `${item.clientName} (${item.clientPetraID})` : '—'],
      ['Is Former Company', yesNo(item.isFormerCompany)],
      ['ID Type', item.idType],
      ['Ghana Card Number', item.idNumber],
    ]],
    ['Redemption', [
      ['Product', `${item.schemeName} (${item.schemeCode}) — ${tierLabel(item.tier)}`],
      ['Redemption Type', item.redemptionType],
      ['Redemption Value', formatRedemptionValue(item.redemptionType, item.redemptionValue)],
      ['Total Amount Type', item.totalAmountType],
      ['Tax Waived', yesNo(item.waiveTax)],
      ['Redemption Purpose', item.redemptionPurpose],
    ]],
    ['Payout', [
      ['Payment Mode', item.paymentMode || '—'],
      [item.paymentMode === 'Mobile Money' ? 'Network' : 'Bank', item.bankName || '—'],
      ['Branch', item.bankBranch || '—'],
      ['Account Number', item.accountNumber || '—'],
      ['Account Name', item.accountName],
      ['Third Party', yesNo(item.isThirdParty)],
      ['Saved payout account', item.payoutAccountId ? `Yes (#${item.payoutAccountId})` : 'No'],
    ]],
    ['Notification', [
      ['Contact Type', item.contactType || '—'],
      ['Notification email', item.notificationEmail || '—'],
    ]],
  ];

  return (
    <div className="space-y-4">
      <nav aria-label="Breadcrumb" className="text-sm text-gray-500">
        <button type="button" onClick={onBack} className="hover:text-[#183766] inline-flex items-center gap-1">
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /> Redemption-Requests
        </button>
        <span className="mx-2" aria-hidden="true">/</span>
        <span className="text-gray-900" aria-current="page">#{requestId}</span>
      </nav>

      {state.status === 'loading' && <p className="text-sm text-gray-500">Loading the request...</p>}
      {state.status === 'error' && <Notice tone="error" role="alert">{state.error || "The request couldn't be loaded."}</Notice>}

      {item && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold text-gray-900">Redemption Request #{item.id}</h1>
            <StatusBadge status={item.status} />
          </div>
          <p className="text-xs text-gray-500">
            Created {new Date(item.createdAt).toLocaleString()}{state.createdByName ? ` by ${state.createdByName}` : ''}.
            {item.status === 'Pending' && ' No balance has been deducted yet.'}
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-4 items-start">
            <section className="bg-white rounded-[3px] border border-gray-200 border-t-[3px] border-t-[#183766] shadow-xs divide-y divide-gray-100">
              {sections.map(([title, rows]) => (
                <div key={title} className="px-6 py-4">
                  <h2 className="text-sm font-semibold text-gray-800 mb-3">{title}</h2>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
                    {rows.map(([label, value]) => (
                      <div key={label} className={`min-w-0 ${label === 'Redemption Purpose' ? 'sm:col-span-2' : ''}`}>
                        <dt className="text-xs text-gray-500">{label}</dt>
                        <dd className="text-gray-900 break-words whitespace-pre-line">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </section>

            <section className="bg-white rounded-[3px] border border-gray-200 shadow-xs p-4 space-y-3">
              <h2 className="text-sm font-semibold text-gray-800">Attachments</h2>
              {downloadError && <Notice tone="error" role="alert">{downloadError}</Notice>}
              <ul className="divide-y divide-gray-100">
                {item.attachments.map((attachment) => (
                  <li key={attachment.id} className="py-2 flex items-center gap-2 text-sm">
                    <FileText className="w-4 h-4 text-[#183766] shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1 break-all">
                      {attachment.fileName} <span className="text-xs text-gray-400">({formatBytes(attachment.sizeBytes)})</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => download(attachment)}
                      aria-label={`Download ${attachment.fileName}`}
                      className="p-1.5 rounded text-gray-500 hover:text-[#183766] hover:bg-gray-100"
                    >
                      <Download className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
