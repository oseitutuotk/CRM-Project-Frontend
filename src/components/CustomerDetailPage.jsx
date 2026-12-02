import React, { useState, useEffect } from 'react';
import { 
  Users, 
  ArrowLeft, 
  Mail, 
  Phone, 
  MapPin, 
  CreditCard, 
  Building2, 
  Plus, 
  Edit3, 
  Trash2, 
  Layers, 
  AlertTriangle, 
  Coins, 
  ArrowUpRight, 
  ArrowDownLeft, 
  CheckCircle2, 
  Calendar,
  ShieldCheck,
  Briefcase,
  ArrowRightLeft,
  Receipt,
  ChevronDown
} from 'lucide-react';
import { customersApi, schemesApi } from '../api';
import RedemptionModal from './RedemptionModal';

export default function CustomerDetailPage({ 
  customerId, 
  customers = [], 
  clients = [], 
  schemes = [], 
  onBack, 
  onNavigateToClient, 
  onNavigateToCustomer, 
  onSignInAgain, 
  onSignOut, 
  onRefresh, 
  onUpdateCustomer, 
  onDeleteCustomer, 
  currentUser,
  showToast 
}) {
  const [customer, setCustomer] = useState(null);
  const [employments, setEmployments] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [contributions, setContributions] = useState([]);
  const [redemptions, setRedemptions] = useState([]);
  const [logOpen, setLogOpen] = useState(true);
  const [totalContributed, setTotalContributed] = useState(0);
  const [totalRedeemed, setTotalRedeemed] = useState(0);
  const [txFilter, setTxFilter] = useState('ALL'); // 'ALL' | 'CONTRIBUTION' | 'REDEMPTION'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Edit Customer Modal State
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState({ name: '', phone: '', email: '', address: '' });
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState('');

  // Add Employment Modal State
  const [showAddEmpModal, setShowAddEmpModal] = useState(false);
  const [newEmpClientId, setNewEmpClientId] = useState('');
  const [newEmpStartDate, setNewEmpStartDate] = useState('');
  const [empSubmitting, setEmpSubmitting] = useState(false);
  const [empError, setEmpError] = useState('');

  // End Employment Modal State
  const [endingEmp, setEndingEmp] = useState(null);
  const [endDateInput, setEndDateInput] = useState('');
  const [endEmpSubmitting, setEndEmpSubmitting] = useState(false);

  // Enroll in Scheme Modal State
  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [selectedSchemeId, setSelectedSchemeId] = useState('');
  const [enrollSubmitting, setEnrollSubmitting] = useState(false);
  const [enrollError, setEnrollError] = useState('');

  // Contribution Modal State
  const [txModal, setTxModal] = useState({ open: false, enrollment: null });
  const [txAmount, setTxAmount] = useState('');
  const [txClientPetraId, setTxClientPetraId] = useState('');
  const [txSubmitting, setTxSubmitting] = useState(false);
  const [txError, setTxError] = useState('');

  // Enrollment being redeemed (opens the redemption form)
  const [redeemingEnrollment, setRedeemingEnrollment] = useState(null);

  // Migrate Scheme Modal State
  const [migrateModal, setMigrateModal] = useState({ open: false, enrollment: null });
  const [migrateTargetId, setMigrateTargetId] = useState('');
  const [migrateSubmitting, setMigrateSubmitting] = useState(false);
  const [migrateError, setMigrateError] = useState('');

  const isAdmin = currentUser && (currentUser.role === 1 || currentUser.role === 'Admin');

  // Client lookup map
  const clientMap = new Map();
  clients.forEach((c) => {
    const id = c.petraID || c.petraId;
    if (id) clientMap.set(id, c.name);
  });

  const loadCustomerData = async () => {
    setLoading(true);
    setError('');
    try {
      const [custRes, empRes, enrRes, contribRes, redempRes] = await Promise.all([
        customersApi.getById(customerId),
        customersApi.getEmployments(customerId),
        customersApi.getEnrollments(customerId),
        customersApi.getContributions(customerId, { pageSize: 100 }),
        customersApi.getRedemptions(customerId)
      ]);

      if (custRes.ok && custRes.data) {
        setCustomer(custRes.data);
        setEditForm({
          name: custRes.data.name || '',
          phone: custRes.data.phone || '',
          email: custRes.data.email || '',
          address: custRes.data.address || '',
        });
      } else {
        setError(custRes.error || 'Failed to load contributor record.');
      }

      if (empRes.ok && Array.isArray(empRes.data)) {
        setEmployments(empRes.data);
      } else {
        setEmployments([]);
      }

      if (enrRes.ok && enrRes.data) {
        setEnrollments(enrRes.data.enrollments || []);
        setWarnings(enrRes.data.warnings || []);
      } else {
        setEnrollments([]);
        setWarnings([]);
      }

      if (contribRes.ok && contribRes.data) {
        setContributions(contribRes.data.items || []);
        setTotalContributed(contribRes.data.totalAmount || 0);
      } else {
        setContributions([]);
        setTotalContributed(0);
      }

      if (redempRes.ok && redempRes.data) {
        setRedemptions(redempRes.data.items || []);
        setTotalRedeemed(redempRes.data.totalAmount || 0);
      } else {
        setRedemptions([]);
        setTotalRedeemed(0);
      }
    } catch (err) {
      setError('An unexpected error occurred while loading contributor data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (customerId) {
      loadCustomerData();
    }
  }, [customerId]);

  // Active client IDs for this customer
  const activeClientIds = employments.filter((e) => e.isActive).map((e) => e.clientPetraID);

  // Filter schemes available for enrollment:
  // Must not already be enrolled in it, AND
  // (scheme is open OR scheme belongs to one of customer's active employers)
  const enrolledSchemeIds = new Set(enrollments.map((enr) => enr.schemeId));
  const availableSchemes = schemes.filter((s) => {
    if (enrolledSchemeIds.has(s.id)) return false;
    if (!s.clientPetraID) return true; // Open to all
    return activeClientIds.includes(s.clientPetraID); // Standalone for active employer
  });

  // Check if selected scheme causes a Tier 2 duplicate warning
  const selectedSchemeObj = schemes.find((s) => s.id === Number(selectedSchemeId));
  const currentTier2Enrollments = enrollments.filter((enr) => enr.tier === 0 || enr.tier === 'Tier2');
  const willTriggerTier2Warning = selectedSchemeObj && (selectedSchemeObj.tier === 0 || selectedSchemeObj.tier === 'Tier2') && currentTier2Enrollments.length > 0;

  // Handle Edit Submit
  const handleEditSubmit = async (e) => {
    e.preventDefault();
    setEditError('');
    setEditSubmitting(true);
    try {
      const res = await onUpdateCustomer(customerId, editForm);
      if (res.ok) {
        setShowEditModal(false);
        setCustomer((prev) => ({ ...prev, ...editForm }));
      } else {
        setEditError(res.error || 'Failed to update customer profile.');
      }
    } finally {
      setEditSubmitting(false);
    }
  };

  // Handle Add Employment
  const handleAddEmployment = async (e) => {
    e.preventDefault();
    if (!newEmpClientId) return;
    setEmpError('');
    setEmpSubmitting(true);
    try {
      const res = await customersApi.addEmployment(customerId, {
        clientPetraID: newEmpClientId,
        startDate: newEmpStartDate || new Date().toISOString(),
      });
      if (res.ok) {
        const empName = clientMap.get(newEmpClientId) || newEmpClientId;
        showToast(`Added employer ${empName} to ${customer.name}.`, 'success');
        setShowAddEmpModal(false);
        setNewEmpClientId('');
        setNewEmpStartDate('');
        await loadCustomerData();
        if (onRefresh) await onRefresh();
      } else {
        setEmpError(res.error || 'Failed to add employer.');
      }
    } finally {
      setEmpSubmitting(false);
    }
  };

  // Handle End Employment
  const handleEndEmployment = async (e) => {
    e.preventDefault();
    if (!endingEmp) return;
    setEndEmpSubmitting(true);
    try {
      const res = await customersApi.endEmployment(customerId, endingEmp.id, {
        endDate: endDateInput || new Date().toISOString(),
      });
      if (res.ok) {
        const empName = clientMap.get(endingEmp.clientPetraID) || endingEmp.clientPetraID;
        showToast(`Ended employment with ${empName}.`, 'info');
        setEndingEmp(null);
        setEndDateInput('');
        await loadCustomerData();
        if (onRefresh) await onRefresh();
      } else {
        showToast(res.error || 'Failed to end employment.', 'error');
      }
    } finally {
      setEndEmpSubmitting(false);
    }
  };

  // Handle Enroll in Scheme
  const handleEnrollInScheme = async (e) => {
    e.preventDefault();
    if (!selectedSchemeId) return;
    setEnrollError('');
    setEnrollSubmitting(true);
    try {
      const res = await customersApi.enroll(customerId, { schemeId: Number(selectedSchemeId) });
      if (res.ok) {
        const sName = selectedSchemeObj?.name || `Scheme #${selectedSchemeId}`;
        showToast(`Customer enrolled in ${sName}.`, 'success');
        if (res.data?.warnings && res.data.warnings.length > 0) {
          showToast(`Warning: ${res.data.warnings.join(' ')}`, 'error');
        }
        setShowEnrollModal(false);
        setSelectedSchemeId('');
        await loadCustomerData();
        if (onRefresh) await onRefresh();
      } else {
        setEnrollError(res.error || 'Failed to enroll customer in scheme.');
      }
    } finally {
      setEnrollSubmitting(false);
    }
  };

  // Handle Contribution Submit
  const handleTxSubmit = async (e) => {
    e.preventDefault();
    if (!txModal.enrollment || !txAmount) return;
    setTxError('');
    setTxSubmitting(true);
    try {
      const amt = parseFloat(txAmount);
      if (isNaN(amt) || amt <= 0) {
        setTxError('Please enter a valid amount greater than zero.');
        return;
      }

      const res = await customersApi.addContribution(customerId, {
        schemeId: txModal.enrollment.schemeId,
        amount: amt,
        clientPetraID: txClientPetraId || null,
      });

      if (res.ok) {
        showToast(
          `Contribution of GH₵ ${amt.toFixed(2)} recorded for ${customer.name}.`,
          'success'
        );
        setTxModal({ open: false, enrollment: null });
        setTxAmount('');
        setTxClientPetraId('');
        await loadCustomerData();
        if (onRefresh) await onRefresh();
      } else {
        setTxError(res.error || 'Transaction failed.');
      }
    } finally {
      setTxSubmitting(false);
    }
  };

  const handleRedemptionSaved = (savedCustomerId) => {
    setRedeemingEnrollment(null);
    showToast('Redemption recorded.', 'success');
    onRefresh();
    if (savedCustomerId === customerId) {
      loadCustomerData();
    } else {
      // The admin switched customers in the form, so show the one that was saved.
      onNavigateToCustomer(savedCustomerId);
    }
  };

  // Handle Migrate Scheme
  const handleMigrateSubmit = async (e) => {
    e.preventDefault();
    if (!migrateModal.enrollment || !migrateTargetId) return;
    setMigrateError('');
    setMigrateSubmitting(true);
    try {
      const res = await customersApi.migrateScheme(customerId, {
        sourceSchemeId: migrateModal.enrollment.schemeId,
        targetSchemeId: Number(migrateTargetId),
      });

      if (res.ok && res.data) {
        const transferred = Number(res.data.transferredBalance || 0).toFixed(2);
        showToast(
          `Migrated from ${migrateModal.enrollment.schemeName} to ${res.data.schemeName} (GH₵ ${transferred} transferred).`,
          'success'
        );
        if (res.data.warnings && res.data.warnings.length > 0) {
          showToast(`Warning: ${res.data.warnings.join(' ')}`, 'error');
        }
        setMigrateModal({ open: false, enrollment: null });
        setMigrateTargetId('');
        await loadCustomerData();
        if (onRefresh) await onRefresh();
      } else {
        setMigrateError(res.error || 'Failed to migrate scheme.');
      }
    } finally {
      setMigrateSubmitting(false);
    }
  };

  // Handle Delete Customer
  const handleDeleteCustomer = async () => {
    if (!customer) return;
    if (enrollments.length > 0) {
      alert('This customer is actively enrolled in one or more pension schemes and cannot be deleted.');
      return;
    }
    if (window.confirm(`Are you sure you want to delete customer "${customer.name}" (${customerId})?`)) {
      const res = await onDeleteCustomer(customerId, customer.name);
      if (res.ok) {
        onBack();
      }
    }
  };

  if (loading && !customer) {
    return (
      <div className="py-20 text-center animate-fadeIn">
        <div className="inline-block w-8 h-8 border-4 border-slate-200 border-t-[#183766] rounded-full animate-spin mb-3"></div>
        <p className="text-xs text-slate-500 font-medium">Loading contributor dossier...</p>
      </div>
    );
  }

  if (error && !customer) {
    return (
      <div className="bg-white p-8 rounded-xl border border-slate-200 text-center max-w-lg mx-auto space-y-4">
        <AlertTriangle className="w-10 h-10 text-rose-600 mx-auto" />
        <h3 className="text-base font-bold text-slate-900">Contributor Record Not Found</h3>
        <p className="text-xs text-slate-500">{error}</p>
        <button
          onClick={onBack}
          className="px-4 py-2 rounded-lg bg-[#183766] text-white text-xs font-bold hover:bg-[#122a4e] transition-all"
        >
          Return to Customer Directory
        </button>
      </div>
    );
  }

  const totalFundBalance = enrollments.reduce((acc, curr) => acc + (Number(curr.balance) || 0), 0);

  // Combined chronological Transaction Log (Contributions + Redemptions)
  const combinedTransactions = [
    ...contributions.map((c) => ({
      key: `c-${c.id}`,
      type: 'CONTRIBUTION',
      amount: Number(c.amount) || 0,
      date: c.contributedAt,
      schemeName: c.schemeName,
      schemeCode: c.schemeCode,
      source: c.source, // 'Employer' | 'Voluntary'
      clientName: c.clientName,
      clientPetraID: c.clientPetraID,
    })),
    ...redemptions.map((r) => ({
      key: `r-${r.id}`,
      type: 'REDEMPTION',
      amount: Number(r.amount) || 0,
      date: r.redeemedAt,
      schemeName: r.schemeName,
      schemeCode: r.schemeCode,
      source: 'Redemption',
      clientName: null,
      clientPetraID: null,
    })),
  ].sort((a, b) => new Date(b.date) - new Date(a.date));

  const filteredTransactions = combinedTransactions.filter((t) => {
    if (txFilter === 'CONTRIBUTION') return t.type === 'CONTRIBUTION';
    if (txFilter === 'REDEMPTION') return t.type === 'REDEMPTION';
    return true;
  });

  // Eligible target schemes for migration (excluding current source scheme)
  const migrateEligibleSchemes = migrateModal.enrollment
    ? schemes.filter((s) => {
        if (s.id === migrateModal.enrollment.schemeId) return false;
        if (!s.clientPetraID) return true;
        return activeClientIds.includes(s.clientPetraID);
      })
    : [];

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      {/* Top Navigation & Breadcrumb */}
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 hover:text-[#183766] transition-colors py-1.5 px-3 rounded-lg hover:bg-slate-100"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Customer Directory
        </button>

        <div className="flex items-center gap-2">
          {isAdmin && (
            <>
              <button
                onClick={() => setShowEditModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:text-slate-900 transition-all shadow-2xs"
              >
                <Edit3 className="w-3.5 h-3.5 text-slate-500" />
                Edit Profile
              </button>
              <button
                onClick={handleDeleteCustomer}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-xs font-semibold text-rose-600 transition-all shadow-2xs"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </>
          )}
        </div>
      </div>

      {/* Contributor Header Card */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-xl bg-[#183766] flex items-center justify-center text-white shadow-sm shrink-0">
              <Users className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-extrabold text-[#183766] tracking-tight">
                  {customer?.name}
                </h1>
                <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                  {customer?.petraID || customerId}
                </span>
                <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1">
                  <CreditCard className="w-3.5 h-3.5 text-[#183766]" />
                  Pension #{customer?.pensionNumber || 'Pending'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Individual Contributor Member · Registered {customer?.createdAt ? new Date(customer.createdAt).toLocaleDateString() : 'N/A'}
              </p>

              {/* Meta Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 pt-4 border-t border-slate-100 text-xs">
                <div className="flex items-center gap-2 text-slate-600">
                  <Mail className="w-4 h-4 text-[#183766] shrink-0" />
                  <div>
                    <span className="text-[10px] text-slate-400 block uppercase font-bold">Email</span>
                    <a href={`mailto:${customer?.email}`} className="font-semibold text-slate-800 hover:text-[#183766] underline">
                      {customer?.email || '—'}
                    </a>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-slate-600">
                  <Phone className="w-4 h-4 text-[#183766] shrink-0" />
                  <div>
                    <span className="text-[10px] text-slate-400 block uppercase font-bold">Phone</span>
                    <span className="font-semibold text-slate-800">{customer?.phone || '—'}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-slate-600">
                  <MapPin className="w-4 h-4 text-[#183766] shrink-0" />
                  <div>
                    <span className="text-[10px] text-slate-400 block uppercase font-bold">Address</span>
                    <span className="font-semibold text-slate-800">{customer?.address || '—'}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Balance Widget */}
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 min-w-48 text-right shrink-0">
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block mb-0.5">
              Total Enrolled Balance
            </span>
            <div className="text-xl font-extrabold text-[#183766] font-mono">
              GH₵ {totalFundBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <span className="text-[11px] text-slate-500 mt-1 block">
              Across {enrollments.length} pension {enrollments.length === 1 ? 'scheme' : 'schemes'}
            </span>
          </div>
        </div>
      </div>

      {/* Regulatory Warnings Alert (if multiple Tier 2 schemes) */}
      {warnings.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 flex items-start gap-3 shadow-xs">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs">
            <strong className="font-bold block text-sm">Regulatory Notice (NPRA Compliance)</strong>
            <p className="mt-0.5 leading-relaxed">
              {warnings.join(' ')}
            </p>
            <p className="text-[11px] text-amber-700 mt-1">
              Note: Under National Pensions Regulatory Authority guidelines, contributors are expected to maintain one primary Tier 2 mandatory scheme. Multiple active Tier 2 schemes should only occur under verified multiple concurrent employments.
            </p>
          </div>
        </div>
      )}

      {/* Employers & Employments (Multiple Employers Support) */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-[#183766] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#183766]" />
              Employers & Sponsoring Clients ({employments.length})
            </h3>
            <p className="text-xs text-slate-500">
              Corporate organizations sponsoring or employing this contributor (supports multiple concurrent and past employers)
            </p>
          </div>

          {isAdmin && (
            <button
              onClick={() => {
                setNewEmpClientId(clients[0]?.petraID || clients[0]?.petraId || '');
                setShowAddEmpModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#183766] text-white text-xs font-bold hover:bg-[#122a4e] transition-all shadow-2xs self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5 text-white" />
              Add Employer
            </button>
          )}
        </div>

        {employments.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            No employment records found for this contributor.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-3 px-6">Client ID</th>
                  <th className="py-3 px-6">Company / Employer Name</th>
                  <th className="py-3 px-6">Status</th>
                  <th className="py-3 px-6">Start Date</th>
                  <th className="py-3 px-6">End Date</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employments.map((emp) => {
                  const companyName = clientMap.get(emp.clientPetraID) || 'Corporate Client';
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-6 font-mono font-bold text-slate-800">
                        {emp.clientPetraID}
                      </td>
                      <td className="py-3 px-6 font-bold text-[#183766]">
                        <button
                          onClick={() => onNavigateToClient(emp.clientPetraID)}
                          className="hover:text-[#183766] hover:underline inline-flex items-center gap-1.5"
                        >
                          {companyName}
                        </button>
                      </td>
                      <td className="py-3 px-6">
                        <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                          emp.isActive 
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}>
                          {emp.isActive ? 'Active Employment' : 'Ended (History)'}
                        </span>
                      </td>
                      <td className="py-3 px-6 text-slate-600">
                        {emp.startDate ? new Date(emp.startDate).toLocaleDateString() : '—'}
                      </td>
                      <td className="py-3 px-6 text-slate-500">
                        {emp.endDate ? new Date(emp.endDate).toLocaleDateString() : '—'}
                      </td>
                      <td className="py-3 px-6 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => onNavigateToClient(emp.clientPetraID)}
                            className="text-xs font-bold text-slate-600 hover:text-[#183766]"
                          >
                            View Client
                          </button>
                          {isAdmin && emp.isActive && (
                            <button
                              onClick={() => {
                                setEndingEmp(emp);
                                setEndDateInput(new Date().toISOString().split('T')[0]);
                              }}
                              className="text-xs font-bold text-rose-600 hover:text-rose-800 hover:underline"
                            >
                              End Employment
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Enrolled Pension Schemes & Balances */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-[#183766] flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#183766]" />
              Enrolled Pension Schemes ({enrollments.length})
            </h3>
            <p className="text-xs text-slate-500">
              Schemes this contributor is currently enrolled in, their ledger balance, and contribution actions
            </p>
          </div>

          {isAdmin && (
            <button
              onClick={() => {
                if (availableSchemes.length > 0) {
                  setSelectedSchemeId(availableSchemes[0].id.toString());
                }
                setShowEnrollModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#183766] text-white text-xs font-bold hover:bg-[#122a4e] transition-all shadow-2xs self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5 text-white" />
              Enroll in Scheme
            </button>
          )}
        </div>

        {enrollments.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            This customer is not yet enrolled in any pension schemes.
            {isAdmin && (
              <div className="mt-3">
                <button
                  onClick={() => {
                    if (availableSchemes.length > 0) {
                      setSelectedSchemeId(availableSchemes[0].id.toString());
                    }
                    setShowEnrollModal(true);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-[#183766] text-white text-xs font-bold hover:bg-[#122a4e] transition-all"
                >
                  Enroll in First Scheme
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-3 px-6">Scheme</th>
                  <th className="py-3 px-6">Tier</th>
                  <th className="py-3 px-6">Classification</th>
                  <th className="py-3 px-6">Balance</th>
                  <th className="py-3 px-6">Enrolled Date</th>
                  <th className="py-3 px-6 text-right">Fund Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {enrollments.map((enr) => {
                  const isTier2 = enr.tier === 0 || enr.tier === 'Tier2';
                  const isStandalone = !!enr.schemeClientPetraID;
                  const sponsorClientName = isStandalone ? clientMap.get(enr.schemeClientPetraID) : null;

                  return (
                    <tr key={enr.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-6">
                        <div className="font-bold text-[#183766]">{enr.schemeName}</div>
                        <div className="text-[11px] font-mono text-slate-400">{enr.schemeCode}</div>
                      </td>
                      <td className="py-3.5 px-6">
                        <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                          isTier2 
                            ? 'bg-[#eef2f7] text-[#183766] border-slate-200' 
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}>
                          {isTier2 ? 'Tier 2 (Occupational)' : 'Tier 3 (Voluntary)'}
                        </span>
                      </td>
                      <td className="py-3.5 px-6">
                        {isStandalone ? (
                          <div>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200">
                              Standalone
                            </span>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {sponsorClientName || enr.schemeClientPetraID}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                            Master Trust (Open)
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-6 font-mono font-bold text-slate-900 text-sm">
                        GH₵ {(Number(enr.balance) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3.5 px-6 text-slate-500">
                        {enr.enrolledAt ? new Date(enr.enrolledAt).toLocaleDateString() : '—'}
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        {isAdmin && (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => {
                                setTxModal({ open: true, enrollment: enr });
                                setTxAmount('100.00');
                                setTxClientPetraId('');
                                setTxError('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#183766] hover:bg-[#122a4e] text-white font-bold text-[11px] shadow-2xs"
                              title="Deposit Contribution"
                            >
                              <ArrowDownLeft className="w-3 h-3 text-white" />
                              Contribute
                            </button>
                            <button
                              onClick={() => setRedeemingEnrollment(enr)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-[11px]"
                              title="Record Redemption"
                            >
                              <ArrowUpRight className="w-3 h-3 text-slate-500" />
                              Redeem
                            </button>
                            <button
                              onClick={() => {
                                const eligible = schemes.filter((s) => {
                                  if (s.id === enr.schemeId) return false;
                                  if (!s.clientPetraID) return true;
                                  return activeClientIds.includes(s.clientPetraID);
                                });
                                setMigrateTargetId(eligible.length > 0 ? eligible[0].id.toString() : '');
                                setMigrateError('');
                                setMigrateModal({ open: true, enrollment: enr });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-200 bg-amber-50/70 hover:bg-amber-100 text-amber-900 font-bold text-[11px]"
                              title="Migrate to Another Scheme"
                            >
                              <ArrowRightLeft className="w-3 h-3 text-[#183766]" />
                              Migrate
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Combined Chronological Transaction History Log */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className={`p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${logOpen ? 'border-b border-slate-200' : ''}`}>
          <div>
            <h3 className="text-sm font-bold text-[#183766]">
              <button
                type="button"
                onClick={() => setLogOpen((open) => !open)}
                aria-expanded={logOpen}
                aria-controls="customer-transaction-log"
                className="flex items-center gap-2 rounded hover:text-[#122a4e] focus-visible:outline-2 focus-visible:outline-[#183766]"
              >
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${logOpen ? '' : '-rotate-90'}`}
                  aria-hidden="true"
                />
                <Receipt className="w-4 h-4 text-[#183766]" aria-hidden="true" />
                Contribution & Redemption Log ({combinedTransactions.length})
              </button>
            </h3>
            <p className="text-xs text-slate-500">
              Complete chronological ledger of all contributions and redemptions across this contributor's schemes
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-3 text-[11px] bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
              <span className="text-slate-500">
                Total Contributed:{' '}
                <strong className="font-mono text-emerald-700">
                  GH₵ {Number(totalContributed).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </strong>
              </span>
              <span className="text-slate-300">|</span>
              <span className="text-slate-500">
                Total Redeemed:{' '}
                <strong className="font-mono text-rose-700">
                  GH₵ {Number(totalRedeemed).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </strong>
              </span>
            </div>

            {logOpen && (
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200 text-[11px] font-bold">
              <button
                onClick={() => setTxFilter('ALL')}
                className={`px-2.5 py-1 rounded-md transition-all ${
                  txFilter === 'ALL' ? 'bg-[#183766] text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All ({combinedTransactions.length})
              </button>
              <button
                onClick={() => setTxFilter('CONTRIBUTION')}
                className={`px-2.5 py-1 rounded-md transition-all ${
                  txFilter === 'CONTRIBUTION' ? 'bg-[#183766] text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Contributions ({contributions.length})
              </button>
              <button
                onClick={() => setTxFilter('REDEMPTION')}
                className={`px-2.5 py-1 rounded-md transition-all ${
                  txFilter === 'REDEMPTION' ? 'bg-[#183766] text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Redemptions ({redemptions.length})
              </button>
            </div>
            )}
          </div>
        </div>

        <div id="customer-transaction-log" hidden={!logOpen}>
        {filteredTransactions.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            No transactions recorded yet for this contributor.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-3 px-6">Type</th>
                  <th className="py-3 px-6">Scheme</th>
                  <th className="py-3 px-6">Source / Payer</th>
                  <th className="py-3 px-6">Amount</th>
                  <th className="py-3 px-6 text-right">Date & Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTransactions.map((tx) => {
                  const isContribution = tx.type === 'CONTRIBUTION';
                  return (
                    <tr key={tx.key} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-6">
                        <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                          isContribution
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}>
                          {isContribution ? (
                            <ArrowDownLeft className="w-3 h-3" />
                          ) : (
                            <ArrowUpRight className="w-3 h-3" />
                          )}
                          {isContribution ? 'Contribution' : 'Redemption'}
                        </span>
                      </td>
                      <td className="py-3 px-6">
                        <div className="font-bold text-[#183766]">{tx.schemeName}</div>
                        <div className="text-[11px] font-mono text-slate-400">{tx.schemeCode}</div>
                      </td>
                      <td className="py-3 px-6">
                        {isContribution ? (
                          tx.source === 'Employer' ? (
                            <div>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                                Employer
                              </span>
                              <span className="ml-1.5 text-xs font-semibold text-slate-700">
                                {tx.clientName || tx.clientPetraID}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                              Voluntary (Self)
                            </span>
                          )
                        ) : (
                          <span className="text-slate-400 text-[11px]">Benefit / Withdrawal</span>
                        )}
                      </td>
                      <td className={`py-3 px-6 font-mono font-bold text-sm ${
                        isContribution ? 'text-emerald-700' : 'text-rose-700'
                      }`}>
                        {isContribution ? '+' : '-'} GH₵ {tx.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-6 text-right text-slate-500">
                        {tx.date ? new Date(tx.date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        </div>
      </div>

      {/* Enroll in Scheme Modal */}
      {showEnrollModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden animate-slideUp">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#183766] flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#183766]" />
                Enroll Contributor in Pension Scheme
              </h3>
              <button 
                onClick={() => setShowEnrollModal(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleEnrollInScheme} className="p-6 space-y-4">
              {enrollError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {enrollError}
                </div>
              )}

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
                Enrolling <strong className="text-slate-900">{customer?.name}</strong> (Pension #{customer?.pensionNumber}).
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Select Scheme *</label>
                {availableSchemes.length === 0 ? (
                  <p className="text-xs text-amber-600 bg-amber-50 p-3 rounded-lg border border-amber-200">
                    No eligible schemes available. The contributor is already enrolled in all available open schemes, or belongs to no employers sponsoring standalone schemes.
                  </p>
                ) : (
                  <select
                    value={selectedSchemeId}
                    onChange={(e) => setSelectedSchemeId(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#183766]/20 focus:border-[#183766]"
                  >
                    {availableSchemes.map((s) => {
                      const tierLabel = s.tier === 0 ? 'Tier 2 (Occupational)' : 'Tier 3 (Voluntary)';
                      const typeLabel = s.clientPetraID 
                        ? `Standalone (${clientMap.get(s.clientPetraID) || s.clientPetraID})` 
                        : 'Open Master Trust';
                      return (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.code}) — {tierLabel} · {typeLabel}
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>

              {/* Duplicate Tier 2 Warning Banner */}
              {willTriggerTier2Warning && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="font-bold block">Regulatory Warning: Multiple Tier 2 Schemes</strong>
                    <p className="mt-0.5 leading-relaxed text-[11px]">
                      This contributor is already enrolled in a Tier 2 scheme (<strong>{currentTier2Enrollments[0]?.schemeName}</strong>).
                      Under NPRA guidelines, a contributor usually maintains only one Tier 2 scheme across their primary employment.
                      Are you sure you want to add a second Tier 2 scheme?
                    </p>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowEnrollModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={enrollSubmitting || availableSchemes.length === 0}
                  className="px-4 py-2 rounded-lg bg-[#183766] hover:bg-[#122a4e] text-white text-xs font-bold disabled:opacity-50"
                >
                  {enrollSubmitting ? 'Enrolling...' : 'Confirm Enrollment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Employer Modal */}
      {showAddEmpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden animate-slideUp">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#183766] flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-[#183766]" />
                Add Concurrent Employer
              </h3>
              <button 
                onClick={() => setShowAddEmpModal(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddEmployment} className="p-6 space-y-4">
              {empError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {empError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Corporate Sponsor / Employer *</label>
                <select
                  value={newEmpClientId}
                  onChange={(e) => setNewEmpClientId(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#183766]/20 focus:border-[#183766]"
                >
                  {clients.map((c) => {
                    const id = c.petraID || c.petraId;
                    return (
                      <option key={id} value={id}>
                        {c.name} ({id})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Employment Start Date</label>
                <input
                  type="date"
                  value={newEmpStartDate}
                  onChange={(e) => setNewEmpStartDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#183766]/20 focus:border-[#183766]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddEmpModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={empSubmitting}
                  className="px-4 py-2 rounded-lg bg-[#183766] hover:bg-[#122a4e] text-white text-xs font-bold disabled:opacity-50"
                >
                  {empSubmitting ? 'Adding...' : 'Attach Employer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* End Employment Confirmation Modal */}
      {endingEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden animate-slideUp">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                End Employment Record
              </h3>
              <button 
                onClick={() => setEndingEmp(null)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleEndEmployment} className="p-6 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Ending employment with <strong>{clientMap.get(endingEmp.clientPetraID) || endingEmp.clientPetraID}</strong>. The record will be archived into employment history and the contributor will no longer be eligible for this company's standalone schemes.
              </p>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Effective End Date</label>
                <input
                  type="date"
                  value={endDateInput}
                  onChange={(e) => setEndDateInput(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#183766]/20 focus:border-[#183766]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEndingEmp(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={endEmpSubmitting}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {endEmpSubmitting ? 'Ending...' : 'End Employment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isAdmin && redeemingEnrollment && (
        <RedemptionModal
          customers={customers}
          initialCustomer={customer}
          initialEnrollmentId={redeemingEnrollment.id}
          userEmail={currentUser.email}
          onSignInAgain={onSignInAgain}
          onSignOut={onSignOut}
          onSaved={handleRedemptionSaved}
          onClose={(mayHaveSaved) => {
            setRedeemingEnrollment(null);
            if (mayHaveSaved) {
              onRefresh();
              loadCustomerData();
            }
          }}
        />
      )}

      {/* Contribution Modal */}
      {txModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden animate-slideUp">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#183766] flex items-center gap-2">
                <Coins className="w-4 h-4 text-[#183766]" />
                Record Scheme Contribution
              </h3>
              <button 
                onClick={() => setTxModal({ open: false, enrollment: null })}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleTxSubmit} className="p-6 space-y-4">
              {txError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {txError}
                </div>
              )}

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Scheme:</span>
                  <span className="font-bold text-slate-900">{txModal.enrollment?.schemeName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Current Balance:</span>
                  <span className="font-mono font-bold text-slate-900">
                    GH₵ {(Number(txModal.enrollment?.balance) || 0).toFixed(2)}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Contribution Source / Payer
                </label>
                <select
                  value={txClientPetraId}
                  onChange={(e) => setTxClientPetraId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#183766]/20 focus:border-[#183766]"
                >
                  <option value="">Voluntary Contribution (Paid by Contributor)</option>
                  {activeClientIds.map((cid) => (
                    <option key={cid} value={cid}>
                      Employer Contribution — {clientMap.get(cid) || cid} ({cid})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Amount in Ghana Cedis (GH₵) *
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">GH₵</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    className="w-full pl-12 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono font-bold focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#183766]/20 focus:border-[#183766]"
                    placeholder="0.00"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setTxModal({ open: false, enrollment: null })}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={txSubmitting}
                  className="px-4 py-2 rounded-lg bg-[#183766] hover:bg-[#122a4e] text-white text-xs font-bold disabled:opacity-50"
                >
                  {txSubmitting ? 'Posting...' : 'Post Contribution'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Migrate Scheme Modal */}
      {migrateModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden animate-slideUp">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#183766] flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-[#183766]" />
                Migrate Contributor to Another Scheme
              </h3>
              <button 
                onClick={() => setMigrateModal({ open: false, enrollment: null })}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleMigrateSubmit} className="p-6 space-y-4">
              {migrateError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {migrateError}
                </div>
              )}

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">Current (Source) Scheme:</span>
                  <span className="font-bold text-slate-900">
                    {migrateModal.enrollment?.schemeName} ({migrateModal.enrollment?.schemeCode})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Balance to Transfer:</span>
                  <span className="font-mono font-bold text-[#183766]">
                    GH₵ {(Number(migrateModal.enrollment?.balance) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Target Destination Scheme *</label>
                {migrateEligibleSchemes.length === 0 ? (
                  <p className="text-xs text-amber-700 bg-amber-50 p-3 rounded-lg border border-amber-200">
                    No eligible target schemes available. Ensure the destination scheme is either an Open Master Trust or a Standalone scheme for an active employer of this contributor.
                  </p>
                ) : (
                  <select
                    value={migrateTargetId}
                    onChange={(e) => setMigrateTargetId(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#183766]/20 focus:border-[#183766]"
                  >
                    {migrateEligibleSchemes.map((s) => {
                      const tierLabel = s.tier === 0 ? 'Tier 2 (Occupational)' : 'Tier 3 (Voluntary)';
                      const typeLabel = s.clientPetraID
                        ? `Standalone (${clientMap.get(s.clientPetraID) || s.clientPetraID})`
                        : 'Open Master Trust';
                      return (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.code}) — {tierLabel} · {typeLabel}
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>

              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] leading-relaxed">
                <strong>Full Transfer &amp; History Preservation:</strong> All funds (GH₵ {(Number(migrateModal.enrollment?.balance) || 0).toFixed(2)}) and past contribution/redemption records will be moved to the destination scheme, and the old scheme enrollment will be closed.
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setMigrateModal({ open: false, enrollment: null })}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={migrateSubmitting || migrateEligibleSchemes.length === 0}
                  className="px-4 py-2 rounded-lg bg-[#183766] hover:bg-[#122a4e] text-white text-xs font-bold disabled:opacity-50"
                >
                  {migrateSubmitting ? 'Migrating...' : 'Confirm Migration'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Customer Profile Modal */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden animate-slideUp">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#183766] flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-[#183766]" />
                Edit Contributor Profile
              </h3>
              <button 
                onClick={() => setShowEditModal(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="p-6 space-y-4">
              {editError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {editError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#183766]/20 focus:border-[#183766]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Phone Number *</label>
                  <input
                    type="tel"
                    required
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#183766]/20 focus:border-[#183766]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    value={editForm.email}
                    onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#183766]/20 focus:border-[#183766]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Residential Address / City</label>
                <input
                  type="text"
                  value={editForm.address}
                  onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#183766]/20 focus:border-[#183766]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSubmitting}
                  className="px-4 py-2 rounded-lg bg-[#183766] hover:bg-[#122a4e] text-white text-xs font-bold disabled:opacity-50"
                >
                  {editSubmitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
