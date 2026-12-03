import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, FileText, RefreshCw, ScanLine, Search, Upload, X } from 'lucide-react';
import { customersApi, redemptionRequestsApi, redemptionsApi } from '../api';
import { formatMoney, normalizeResult, tierLabel } from '../redemptionForm';
import {
  EMPTY_VALUES,
  FIELD_ORDER,
  SCAN_SOURCES,
  buildPayload,
  canScan,
  createState,
  formatBytes,
  formatRedemptionValue,
  isFullRedemption,
  isPercentageRedemption,
  percentageAmount,
  isMappedScanKey,
  normalizeGhanaCard,
  reducer,
  scanLink,
  scanSuggestions,
  validate,
  verifyAccountName,
} from '../redemptionRequestForm';
import { Notice, ReadingProgress, ReviewBadge, SignInAgain, secondaryButton } from './redemptionUi';

// Styled after Phoenix's form controls.
const control =
  'w-full h-[38px] px-3 bg-white border rounded-[3px] text-sm text-gray-900 placeholder:text-gray-400 outline-hidden transition-colors focus:border-[#183766] focus:ring-2 focus:ring-[#183766]/15 disabled:bg-gray-100 disabled:text-gray-400 read-only:bg-gray-50';
const navyButton =
  'inline-flex items-center justify-center gap-1.5 px-4 h-[38px] rounded-[3px] bg-[#183766] hover:bg-[#122a4e] text-white text-sm font-medium disabled:opacity-50';
const plainButton =
  'inline-flex items-center justify-center gap-1.5 px-4 h-[38px] rounded-[3px] border border-gray-300 bg-white hover:border-[#183766] hover:text-[#183766] text-sm text-gray-700 disabled:opacity-50';

const idOf = (item) => item?.petraID || item?.petraId || '';
const isAdminUser = (user) => user?.role === 1 || user?.role === 'Admin';
const userName = (user) => `${user?.otherNames || ''} ${user?.lastName || ''}`.trim() || user?.email || 'Unknown user';
const NO_LISTS = { customerId: '', status: 'idle', employments: null, enrollments: null, payoutAccounts: null, error: '' };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const formatDay = (iso) => {
  const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '') || [];
  return year ? `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}` : iso;
};

// The Phoenix "New Redemption Request" page. A paper form attached here can be scanned to fill the
// fields in. Submitting saves a Pending request with its attachments; no balance changes.
//   onCreated(id)           - saved; the parent shows the request
//   onCancel()              - back to the list (the parent's leave guard asks first if needed)
//   registerLeaveGuard(fn)  - fn() returns false if leaving now would lose work the admin keeps
export default function NewRedemptionRequestPage({
  customers = [],
  clients = [],
  users = [],
  currentUser,
  onCreated,
  onCancel,
  onSignInAgain,
  onSignOut,
  registerLeaveGuard,
}) {
  const [state, dispatch] = useReducer(reducer, undefined, createState);
  const { values, sources, scan, attachments, submit } = state;
  const [options, setOptions] = useState({ status: 'loading' });
  const [lists, setLists] = useState(NO_LISTS);
  const [reload, setReload] = useState(0);
  const [showErrors, setShowErrors] = useState(false);
  const [verify, setVerify] = useState(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [unclearChecked, setUnclearChecked] = useState(false);

  const fileInputRef = useRef(null);
  const formRef = useRef(null);
  const messageRef = useRef(null);
  const scanRef = useRef(null); // AbortController of the running scan
  const savingRef = useRef(false);

  const isSaving = submit.status === 'saving';
  const isReading = scan.status === 'reading';

  // ---------------- Loading ----------------

  useEffect(() => {
    let ignore = false;
    redemptionRequestsApi.getOptions().then((res) => {
      if (ignore) return;
      setOptions(res.ok && res.data ? { status: 'ready', ...res.data } : { status: 'error', error: res.error });
    });
    return () => {
      ignore = true;
    };
  }, [reload]);

  // The selected customer's companies, products and saved payout accounts.
  const { customerId } = values;
  useEffect(() => {
    if (!customerId) return undefined;
    let ignore = false;
    Promise.all([
      customersApi.getEmployments(customerId),
      customersApi.getEnrollments(customerId),
      redemptionRequestsApi.getPayoutAccounts(customerId),
    ]).then(([employmentsRes, enrollmentsRes, payoutRes]) => {
      if (ignore) return;
      const failed = [employmentsRes, enrollmentsRes, payoutRes].find((res) => !res.ok);
      if (failed) {
        setLists({ ...NO_LISTS, customerId, status: 'error', error: failed.message || "This customer's details couldn't be loaded." });
        return;
      }
      setLists({
        customerId,
        status: 'ready',
        employments: (Array.isArray(employmentsRes.data) ? employmentsRes.data : []).map((item) => ({
          ...item,
          clientPetraID: item.clientPetraID || item.clientPetraId,
          clientName: clients.find((client) => idOf(client) === (item.clientPetraID || item.clientPetraId))?.name
            || item.clientPetraID || item.clientPetraId,
        })),
        enrollments: Array.isArray(enrollmentsRes.data?.enrollments) ? enrollmentsRes.data.enrollments : [],
        payoutAccounts: Array.isArray(payoutRes.data) ? payoutRes.data : [],
        error: '',
      });
    });
    return () => {
      ignore = true;
    };
  }, [customerId, clients, reload]);

  // Lists loaded for another customer never show: until this one's arrive, they're 'loading'.
  const current = useMemo(() => {
    if (!customerId) return NO_LISTS;
    return lists.customerId === customerId ? lists : { ...NO_LISTS, customerId, status: 'loading' };
  }, [customerId, lists]);
  const reloadLists = () => {
    setLists((prev) => ({ ...prev, status: 'loading', error: '' }));
    setReload((n) => n + 1);
  };
  const optionLists = options.status === 'ready' ? options : null;

  // ---------------- What the scan suggests ----------------

  const suggestions = useMemo(
    () => scanSuggestions(state, { options: optionLists, ...current }),
    [state, optionLists, current]
  );

  useEffect(() => {
    if (Object.keys(suggestions).some((field) => !state.autoApplied[field])) {
      dispatch({ type: 'autoFill', suggestions });
    }
  }, [suggestions, state.autoApplied]);

  // ---------------- Session, leaving, unmounting ----------------

  // Keep the form if the session expires: ask for the password instead of signing out.
  useEffect(() => {
    const askToSignIn = (e) => {
      e.preventDefault();
      setSessionExpired(true);
    };
    window.addEventListener('microphoenix:unauthorized', askToSignIn);
    return () => window.removeEventListener('microphoenix:unauthorized', askToSignIn);
  }, []);

  useEffect(() => () => scanRef.current?.abort(), []);

  const dirty =
    attachments.length > 0 || Object.keys(EMPTY_VALUES).some((field) => values[field] !== EMPTY_VALUES[field]);
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    registerLeaveGuard?.(() => {
      if (savingRef.current) return false;
      return !dirtyRef.current || window.confirm('Leave this page? The redemption request you are entering will be lost.');
    });
    return () => registerLeaveGuard?.(null);
  }, [registerLeaveGuard]);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  useEffect(() => {
    if (submit.status === 'rejected' || submit.status === 'unclear') messageRef.current?.focus();
  }, [submit.status]);

  // ---------------- Derived values ----------------

  const customerOptions = useMemo(() => {
    const list = [...customers];
    const matched = scan.result?.customer;
    if (matched && !list.some((item) => idOf(item) === matched.petraID)) {
      list.push({ petraID: matched.petraID, name: matched.name, pensionNumber: matched.pensionNumber });
    }
    return list;
  }, [customers, scan.result]);
  const selectedCustomer = customerOptions.find((item) => idOf(item) === customerId) || null;
  const describeCustomer = (item) => (item ? `${item.name} (${idOf(item)})` : '');

  const companyChoices = useMemo(() => {
    const seen = new Set();
    return (current.employments || [])
      .filter((item) => item.isActive !== values.isFormerCompany)
      .filter((item) => !seen.has(item.clientPetraID) && seen.add(item.clientPetraID));
  }, [current.employments, values.isFormerCompany]);

  const enrollment = (current.enrollments || []).find((item) => String(item.id) === values.enrollmentId) || null;
  const savedAccounts = current.payoutAccounts || [];
  const accountModes = optionLists?.accountPaymentModes || [];
  const isFull = isFullRedemption({ options: optionLists }, values);
  const isPercentage = !isFull && isPercentageRedemption(values);
  const percentWorth = isPercentage && enrollment ? percentageAmount(values.redemptionValue, enrollment.balance) : null;
  const admins = users.filter(isAdminUser);

  const link = scanLink(state);
  const result = scan.status === 'done' ? scan.result : null;
  const matchApplies = Boolean(result?.customer) && result.customer.petraID === customerId;
  const needsConfirmation = Boolean(result?.hasData);

  const ctx = { options: optionLists, companyChoices, enrollment, needsConfirmation };
  const errors = validate(state, ctx);
  const visibleErrors = { ...(showErrors ? errors : {}), ...state.fieldErrors };
  // Problems the backend found with fields that aren't on screen right now.
  const hiddenServerErrors = Object.entries(state.fieldErrors).filter(
    ([field]) => !FIELD_ORDER.includes(field) || (['bankName', 'bankBranch', 'accountNumber'].includes(field) && values.payoutAccountId !== 'new')
  );

  const filledFromForm = Object.values(sources).filter((source) => source === 'form').length;

  // ---------------- Scanning ----------------

  const scanAttachment = async (attachment) => {
    if (scanRef.current || savingRef.current) return;
    const controller = new AbortController();
    scanRef.current = controller;
    dispatch({ type: 'scanStarted', attachmentId: attachment.id });
    const res = await redemptionsApi.extract(attachment.file, { signal: controller.signal });
    if (scanRef.current !== controller) return; // cancelled or replaced
    scanRef.current = null;
    if (res.ok) {
      dispatch({ type: 'scanSucceeded', result: normalizeResult(res.data), draft: res.data.redemption });
    } else {
      const retryable = [0, 401, 408, 429].includes(res.status) || res.status >= 500;
      dispatch({ type: 'scanFailed', error: res.error, retryable });
    }
  };

  const cancelScan = () => {
    scanRef.current?.abort();
    scanRef.current = null;
    dispatch({ type: 'scanCancelled' });
  };

  const addFiles = (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length > 0) dispatch({ type: 'attachmentsAdded', files });
  };

  const scannedAttachment = attachments.find((item) => item.id === scan.attachmentId) || null;

  // ---------------- Submitting ----------------

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (savingRef.current || isReading || link === 'conflict' || link === 'unconfirmed') return;
    if (submit.status === 'unclear' && !unclearChecked) return;

    setShowErrors(true);
    const first = FIELD_ORDER.find((field) => errors[field]);
    if (first) {
      const element = formRef.current.querySelector(`#rr-${first}`);
      element?.focus();
      element?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }

    savingRef.current = true;
    dispatch({ type: 'submitStarted' });
    let res;
    try {
      res = await redemptionRequestsApi.create(buildPayload(state, ctx), attachments.map((item) => item.file));
    } catch {
      res = { ok: false, status: 0 };
    }
    savingRef.current = false;

    if (res.ok && res.data?.id != null) {
      dirtyRef.current = false; // nothing left to lose
      onCreated(res.data.id);
      return;
    }
    // 408 and 499 come from proxies that stopped waiting: the backend may still have saved it.
    const definite = res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 499;
    if (definite) {
      const error = res.status === 401
        ? "Not saved: your session had expired. Once you've signed in again, check the details and submit again."
        : res.status === 403
        ? "Not saved: you don't have permission to create redemption requests."
        : res.message || `Not saved: the server rejected the request (HTTP ${res.status}).`;
      dispatch({ type: 'submitRejected', error, fieldErrors: res.fieldErrors });
    } else {
      setUnclearChecked(false);
      dispatch({ type: 'submitUnclear' });
    }
  };

  // ---------------- Field helpers ----------------

  const set = (field, value, also) => dispatch({ type: 'set', field, value, also });

  const display = (field, value) => {
    if (field === 'customerId') return describeCustomer(customerOptions.find((item) => idOf(item) === value)) || value;
    if (field === 'clientId') return (current.employments || []).find((item) => item.clientPetraID === value)?.clientName || value;
    if (field === 'enrollmentId') {
      const item = (current.enrollments || []).find((entry) => String(entry.id) === value);
      return item ? `${item.schemeName} (${item.schemeCode})` : value;
    }
    if (field === 'payoutAccountId') {
      if (value === 'new') return 'New payout account';
      const item = savedAccounts.find((entry) => String(entry.id) === value);
      return item ? `${item.provider} · ${item.accountNumber}` : value;
    }
    if (field === 'redemptionValue') return formatMoney(value);
    if (field === 'requestDate') return formatDay(value);
    return String(value);
  };

  const scanFieldsFor = (name) => (result?.fields || []).filter((field) => SCAN_SOURCES[name]?.includes(field.key));
  const scanWarningsFor = (name) =>
    (result?.warnings || []).filter(
      (item) => SCAN_SOURCES[name]?.includes(item.field) && (!item.fromMatch || matchApplies)
    );
  const needsReview = (name) =>
    scanWarningsFor(name).length > 0 || scanFieldsFor(name).some((field) => field.flagged);

  const controlClass = (name, extra = '') =>
    `${control} ${extra} ${
      visibleErrors[name] ? 'border-rose-400' : needsReview(name) ? 'border-amber-500 border-2' : 'border-gray-300'
    }`;

  const aria = (name) => ({
    id: `rr-${name}`,
    name,
    'aria-invalid': Boolean(visibleErrors[name]),
    'aria-describedby': `rr-${name}-notes`,
  });

  const field = (name, label, input, { required = false, after = null } = {}) => {
    const suggestion = suggestions[name];
    const value = values[name];
    const offerScan =
      suggestion && value !== '' && String(value) !== String(suggestion.value) && scan.status === 'done';
    return (
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 mb-1.5">
          <label htmlFor={`rr-${name}`} className="text-sm text-gray-800">
            {required && <span className="text-rose-500 mr-1" aria-hidden="true">*</span>}
            {label}
            {required && <span className="sr-only"> (required)</span>}
          </label>
          {sources[name] === 'form' && (
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">
              From form
            </span>
          )}
          {needsReview(name) && <ReviewBadge />}
        </div>
        {input}
        <div id={`rr-${name}-notes`} className="text-xs space-y-1 mt-1 break-words">
          {visibleErrors[name] && <p className="text-rose-600">{visibleErrors[name]}</p>}
          {scanWarningsFor(name).map((item) => (
            <p key={`${item.field}:${item.message}`} className="text-amber-800">{item.message}</p>
          ))}
          {scanFieldsFor(name).map((item) => (
            <p key={item.key} className="text-gray-500">
              Read from form{scanFieldsFor(name).length > 1 && ` (${item.label})`}:{' '}
              <span className="font-medium text-gray-800">{item.asWritten ?? item.value}</span>
            </p>
          ))}
          {offerScan && (
            <button
              type="button"
              onClick={() => dispatch({ type: 'useScan', field: name, value: suggestion.value, also: suggestion.also })}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#183766] underline hover:no-underline"
            >
              Use form value: {display(name, suggestion.value)}
            </button>
          )}
        </div>
        {after}
      </div>
    );
  };

  const select = (name, placeholder, choices, props = {}) => (
    <div className="relative">
      <select
        {...aria(name)}
        value={values[name]}
        onChange={(e) => (props.onChange ? props.onChange(e.target.value) : set(name, e.target.value))}
        disabled={props.disabled}
        className={controlClass(name, `appearance-none pr-9 ${values[name] === '' ? 'text-gray-400' : ''}`)}
      >
        <option value="" disabled={props.required !== false}>{placeholder}</option>
        {choices.map((choice) => (
          <option key={choice.value} value={choice.value} className="text-gray-900">{choice.label}</option>
        ))}
      </select>
      <ChevronDown className="w-4 h-4 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
    </div>
  );
  const plain = (list = []) => list.map((item) => ({ value: item, label: item }));

  const input = (name, placeholder, props = {}) => (
    <input
      {...aria(name)}
      type="text"
      autoComplete="off"
      placeholder={placeholder}
      value={values[name]}
      onChange={(e) => set(name, e.target.value)}
      {...props}
      className={controlClass(name, props.className)}
    />
  );

  const checkbox = (name, label, props = {}) => (
    <div>
      <label htmlFor={`rr-${name}`} className="text-sm text-gray-800 block mb-2 max-w-24 leading-snug">{label}</label>
      <input
        {...aria(name)}
        type="checkbox"
        checked={values[name]}
        onChange={(e) => (props.onChange ? props.onChange(e.target.checked) : set(name, e.target.checked))}
        disabled={props.disabled}
        className="w-4 h-4 rounded-[2px] border-gray-300 accent-[#183766]"
      />
      <div id={`rr-${name}-notes`} className="text-xs mt-1">
        {visibleErrors[name] && <p className="text-rose-600">{visibleErrors[name]}</p>}
        {props.note && <p className="text-gray-500">{props.note}</p>}
      </div>
    </div>
  );

  // ---------------- Page ----------------

  const blocked =
    isSaving ? 'Submitting the request...'
    : isReading ? 'Wait for the form to be read, or cancel reading.'
    : link === 'conflict' ? 'Choose what to do about the customer mismatch first.'
    : link === 'unconfirmed' ? 'Confirm that the form belongs to this customer, or clear the scan.'
    : submit.status === 'unclear' && !unclearChecked ? "Check the customer's requests before submitting again."
    : null;

  return (
    <div className="space-y-4 text-gray-900">
      <nav aria-label="Breadcrumb" className="text-sm text-gray-500">
        <button type="button" onClick={onCancel} className="hover:text-[#183766]">Redemption-Requests</button>
        <span className="mx-2" aria-hidden="true">/</span>
        <span className="text-gray-900" aria-current="page">New</span>
      </nav>
      <h1 className="text-2xl font-semibold">New Redemption Request</h1>

      {sessionExpired && (
        <div className="max-w-lg bg-white rounded border border-gray-200 shadow-sm">
          <SignInAgain
            email={currentUser?.email}
            isSaving={isSaving}
            onSignIn={async (password) => {
              const res = await onSignInAgain(password);
              if (res.ok) {
                setSessionExpired(false);
                setReload((n) => n + 1); // anything that failed while signed out
              }
              return res;
            }}
            onSignOut={onSignOut}
          />
        </div>
      )}

      {/* Hidden rather than removed while signed out, so nothing entered is lost. */}
      <section
        aria-labelledby="rr-card-title"
        className={`${sessionExpired ? 'hidden' : ''} bg-white rounded-[3px] border border-gray-200 border-t-[3px] border-t-[#183766] shadow-xs`}
      >
        <h2 id="rr-card-title" className="px-7 py-4 border-b border-gray-200 font-semibold text-[15px]">
          New Redemption Request
        </h2>

        {options.status === 'error' && (
          <div className="px-7 pt-5">
            <Notice tone="error" role="alert" title="The form's choices couldn't be loaded">
              <p>{options.error}</p>
              <button type="button" onClick={() => setReload((n) => n + 1)} className={`${secondaryButton} mt-2`}>
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Try again
              </button>
            </Notice>
          </div>
        )}

        <form
          ref={formRef}
          onSubmit={handleSubmit}
          noValidate
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => e.preventDefault()}
          className="p-7 grid grid-cols-1 lg:grid-cols-[minmax(0,470px)_minmax(0,1fr)] gap-x-14 gap-y-8"
        >
          <fieldset disabled={isSaving} className="space-y-6 min-w-0 order-2 lg:order-1">
            <legend className="sr-only">Request details</legend>

            {field('requestorType', 'Requestor Type', select('requestorType', '', plain(optionLists?.requestorTypes)), { required: true })}

            {field(
              'customerId',
              'Customer',
              <CustomerPicker
                {...aria('customerId')}
                customers={customerOptions}
                value={customerId}
                onChange={(id) => {
                  set('customerId', id);
                  setVerify(null);
                }}
                className={controlClass('customerId', 'pl-9 pr-9')}
              />,
              {
                required: true,
                after: current.status === 'error' && (
                  <div className="mt-2">
                    <Notice tone="error" role="alert">
                      <p>{current.error}</p>
                      <button type="button" onClick={reloadLists} className={`${secondaryButton} mt-2`}>
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Reload
                      </button>
                    </Notice>
                  </div>
                ),
              }
            )}

            {checkbox('isFormerCompany', 'Is Former Company ?', { disabled: !customerId })}

            {field(
              'clientId',
              'Company',
              select(
                'clientId',
                !customerId
                  ? 'Select customer associated company'
                  : current.status === 'loading'
                  ? 'Loading companies...'
                  : companyChoices.length === 0
                  ? values.isFormerCompany ? 'No former companies on record' : 'No current company on record'
                  : 'Select customer associated company',
                companyChoices.map((item) => ({ value: item.clientPetraID, label: `${item.clientName} (${item.clientPetraID})` })),
                { disabled: !customerId || companyChoices.length === 0 }
              ),
              { required: companyChoices.length > 0 || !customerId }
            )}

            {field('requestType', 'Request Type', select('requestType', 'Request Type', plain(optionLists?.requestTypes)), { required: true })}

            {field(
              'assignedToUserId',
              'Assigned To',
              select('assignedToUserId', 'Assigned To', admins.map((user) => ({
                value: user.id,
                label: `${userName(user)}${user.id === currentUser?.userId ? ' (you)' : ''}`,
              }))),
              { required: true }
            )}

            {field('redemptionType', 'Redemption Type', select('redemptionType', 'Redemption Type', plain(optionLists?.redemptionTypes)), { required: true })}

            {field(
              'redemptionValue',
              'Redemption Value',
              isFull ? (
                <input
                  {...aria('redemptionValue')}
                  readOnly
                  value={enrollment ? formatMoney(enrollment.balance) : ''}
                  placeholder="The product's full balance"
                  className={controlClass('redemptionValue')}
                />
              ) : (
                // Not type="number": that hides invalid text and changes when you scroll over it.
                <div className="relative">
                  {input('redemptionValue', isPercentage ? 'Percentage of the balance, e.g. 25' : 'Amount in GHS', {
                    inputMode: 'decimal',
                    className: isPercentage ? 'pr-8' : '',
                  })}
                  {isPercentage && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-500 pointer-events-none" aria-hidden="true">%</span>
                  )}
                </div>
              ),
              {
                required: true,
                after: percentWorth !== null && (
                  <p className="text-xs text-gray-500 mt-1">
                    {formatRedemptionValue('Percentage', parseFloat(values.redemptionValue))} of {formatMoney(enrollment.balance)} is {formatMoney(percentWorth)}.
                  </p>
                ),
              }
            )}

            {field(
              'totalAmountType',
              'Select Redemption Total Amount Type',
              select('totalAmountType', 'Select Redemption Total Amount Type', plain(optionLists?.totalAmountTypes)),
              { required: true }
            )}

            {field(
              'enrollmentId',
              'Product',
              select(
                'enrollmentId',
                current.status === 'loading' ? 'Loading products...' : customerId && current.enrollments?.length === 0 ? 'This customer has no products' : 'Select Product',
                (current.enrollments || []).map((item) => ({
                  value: String(item.id),
                  label: `${item.schemeName} (${item.schemeCode}) — ${tierLabel(item.tier)} · Balance ${formatMoney(item.balance)}`,
                })),
                { disabled: !customerId || !current.enrollments?.length }
              ),
              {
                required: true,
                after: enrollment && <p className="text-xs text-gray-500 mt-1">Available balance: {formatMoney(enrollment.balance)}</p>,
              }
            )}

            {field(
              'paymentMode',
              'Payment Mode',
              select('paymentMode', 'Payment Mode', plain(optionLists?.paymentModes), {
                required: false,
                onChange: (mode) => {
                  const saved = savedAccounts.find((item) => String(item.id) === values.payoutAccountId);
                  const keepAccount = accountModes.includes(mode) && (values.payoutAccountId === 'new' || saved?.paymentMode === mode);
                  set('paymentMode', mode, keepAccount ? {} : { payoutAccountId: '', savePayoutAccount: false });
                },
              })
            )}

            {field(
              'payoutAccountId',
              'Payout Account',
              select(
                'payoutAccountId',
                'Select Payout Account',
                [
                  ...savedAccounts
                    .filter((item) => !values.paymentMode || item.paymentMode === values.paymentMode)
                    .map((item) => ({ value: String(item.id), label: `${item.provider} · ${item.accountNumber} · ${item.accountName}` })),
                  { value: 'new', label: '+ New payout account' },
                ],
                {
                  required: false,
                  disabled: !customerId || (values.paymentMode !== '' && !accountModes.includes(values.paymentMode)),
                  onChange: (id) => {
                    const saved = savedAccounts.find((item) => String(item.id) === id);
                    setVerify(null);
                    set('payoutAccountId', id, saved
                      ? { paymentMode: saved.paymentMode, accountName: saved.accountName, isThirdParty: saved.isThirdParty, savePayoutAccount: false }
                      : {});
                  },
                }
              ),
              {
                after: values.paymentMode === 'Cheque' && (
                  <p className="text-xs text-gray-500 mt-1">Cheques are made out to the account name below.</p>
                ),
              }
            )}

            {values.payoutAccountId === 'new' && (
              <div className="space-y-5 pl-4 border-l-2 border-gray-200">
                {field('bankName', values.paymentMode === 'Mobile Money' ? 'Network' : 'Bank Name',
                  input('bankName', values.paymentMode === 'Mobile Money' ? 'e.g. MTN' : 'e.g. Ecobank'),
                  { required: accountModes.includes(values.paymentMode) })}
                {values.paymentMode !== 'Mobile Money' && field('bankBranch', 'Bank Branch', input('bankBranch', 'Bank Branch'))}
                {field('accountNumber', values.paymentMode === 'Mobile Money' ? 'Mobile Money Number' : 'Account Number',
                  input('accountNumber', values.paymentMode === 'Mobile Money' ? 'Mobile Money Number' : 'Account Number', { inputMode: 'numeric' }),
                  { required: accountModes.includes(values.paymentMode) })}
              </div>
            )}

            {checkbox('isThirdParty', 'Third Party?', { onChange: (checked) => { set('isThirdParty', checked); setVerify(null); } })}

            {field(
              'accountName',
              'Account Name',
              <input
                {...aria('accountName')}
                type="text"
                autoComplete="off"
                placeholder="Account Name"
                value={values.accountName}
                onChange={(e) => {
                  set('accountName', e.target.value);
                  setVerify(null);
                }}
                className={controlClass('accountName')}
              />,
              {
                required: true,
                after: (
                  <div className="mt-3 space-y-2">
                    <button
                      type="button"
                      onClick={() => setVerify(verifyAccountName({
                        accountName: values.accountName,
                        isThirdParty: values.isThirdParty,
                        customerName: selectedCustomer?.name,
                      }))}
                      className={navyButton}
                    >
                      Verify
                    </button>
                    {verify && (
                      <div role="status">
                        <Notice tone={verify.tone === 'success' ? 'info' : verify.tone}>
                          {verify.tone === 'success' && <CheckCircle2 className="w-3.5 h-3.5 inline mr-1 text-emerald-600" aria-hidden="true" />}
                          {verify.message}
                          <span className="block text-[11px] opacity-75 mt-0.5">Checked against the CRM only: this test system has no bank name enquiry.</span>
                        </Notice>
                      </div>
                    )}
                  </div>
                ),
              }
            )}

            {field(
              'redemptionPurpose',
              'Redemption Purpose',
              <textarea
                {...aria('redemptionPurpose')}
                rows={3}
                placeholder="Redemption Purpose"
                value={values.redemptionPurpose}
                onChange={(e) => set('redemptionPurpose', e.target.value)}
                className={`${controlClass('redemptionPurpose')} h-auto py-2 resize-y`}
              />,
              { required: true }
            )}

            {checkbox('savePayoutAccount', 'Save Payout Account?', {
              disabled: values.payoutAccountId !== 'new',
              note: values.payoutAccountId === 'new' ? null : values.payoutAccountId ? 'This account is already saved.' : null,
            })}

            {field('contactType', 'Contact Type', select('contactType', 'Contact Type', plain(optionLists?.contactTypes), { required: false }))}

            {field(
              'notificationEmail',
              'Client redemption notification sent to (Email)',
              input('notificationEmail', 'Enter email address...', { type: 'email', inputMode: 'email' }),
              {
                required: /email/i.test(values.contactType),
                after: selectedCustomer?.email && values.notificationEmail.trim().toLowerCase() !== selectedCustomer.email.toLowerCase() && (
                  <button
                    type="button"
                    onClick={() => set('notificationEmail', selectedCustomer.email)}
                    className="text-xs font-medium text-[#183766] underline hover:no-underline mt-1"
                  >
                    Use the email on record: {selectedCustomer.email}
                  </button>
                ),
              }
            )}

            {field(
              'idType',
              'ID Type',
              select('idType', 'ID Type', plain(optionLists?.idTypes || ['Ghana Card']), {
                disabled: (optionLists?.idTypes || ['Ghana Card']).length <= 1,
              }),
              { required: true }
            )}

            {field(
              'idNumber',
              'Ghana Card Number',
              input('idNumber', 'Ghana Card Number', {
                onBlur: () => values.idNumber && set('idNumber', normalizeGhanaCard(values.idNumber)),
                spellCheck: false,
              }),
              { required: true, after: <p className="text-xs text-gray-400 mt-1">Format: GHA-123456789-0</p> }
            )}

            {field('waiveTax', 'Should Tax Be Waived Off?', select('waiveTax', 'Should Tax Be Waived Off?', plain(['No', 'Yes'])), { required: true })}

            {field('requestDate', 'Request Date', input('requestDate', 'Select date', { type: 'date' }), { required: true })}

            {needsConfirmation && (
              <div>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    id="rr-confirmed"
                    type="checkbox"
                    checked={state.confirmed}
                    onChange={(e) => dispatch({ type: 'confirmedChanged', confirmed: e.target.checked })}
                    aria-invalid={Boolean(visibleErrors.confirmed)}
                    aria-describedby="rr-confirmed-notes"
                    className="w-4 h-4 mt-0.5 rounded-[2px] accent-[#183766] shrink-0"
                  />
                  <span className="text-sm text-gray-800">I've checked these details against the attached form</span>
                </label>
                <p id="rr-confirmed-notes" className="text-xs text-rose-600 mt-1">{visibleErrors.confirmed}</p>
              </div>
            )}

            {hiddenServerErrors.length > 0 && (
              <Notice tone="error">
                <ul className="list-disc pl-4">
                  {hiddenServerErrors.map(([key, message]) => <li key={key}>{message}</li>)}
                </ul>
              </Notice>
            )}

            {submit.status === 'rejected' && (
              <div ref={messageRef} tabIndex={-1} className="focus:outline-hidden">
                <Notice tone="error" role="alert">{submit.error}</Notice>
              </div>
            )}

            {submit.status === 'unclear' && (
              <div ref={messageRef} tabIndex={-1} className="focus:outline-hidden space-y-3">
                <Notice tone="error" role="alert" title="This request may already have been saved">
                  The server didn't give a clear answer. Check this customer's requests below before submitting again.
                </Notice>
                <RecentRequests customerId={customerId} />
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={unclearChecked}
                    onChange={(e) => setUnclearChecked(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-[#183766] shrink-0"
                  />
                  <span className="text-sm text-gray-800">I've checked, and this request isn't there</span>
                </label>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button type="submit" disabled={Boolean(blocked)} aria-describedby="rr-blocked" className={navyButton}>
                {isSaving ? 'Submitting...' : 'Submit'}
              </button>
              <button type="button" onClick={onCancel} disabled={isSaving} className={plainButton}>Cancel</button>
              <p id="rr-blocked" className="text-xs text-gray-500">{blocked}</p>
            </div>
          </fieldset>

          {/* Attachments and the form reader. On wide screens this column stays in view while scrolling. */}
          <aside className="order-1 lg:order-2 lg:sticky lg:top-4 self-start space-y-4 min-w-0">
            <div onDrop={(e) => { e.preventDefault(); if (!isSaving) addFiles(e.dataTransfer.files); }}>
              <p className="text-sm text-gray-800 mb-1.5">
                <span className="text-rose-500 mr-1" aria-hidden="true">*</span>Attachments
                <span className="sr-only"> (required)</span>
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,image/*"
                className="hidden"
                tabIndex={-1}
                aria-label="Attachments"
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <button
                id="rr-attachments"
                type="button"
                disabled={isSaving}
                onClick={() => fileInputRef.current.click()}
                aria-describedby="rr-attachments-notes"
                className={`${plainButton} ${visibleErrors.attachments ? 'border-rose-400' : ''}`}
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                Click to Upload (<span className="font-semibold text-orange-500">Maximum size: 10MB</span>)
              </button>
              <div id="rr-attachments-notes" className="text-xs mt-1 space-y-1">
                {(state.attachmentError || visibleErrors.attachments) && (
                  <p className="text-rose-600" role="alert">{state.attachmentError || visibleErrors.attachments}</p>
                )}
                <p className="text-gray-400">PDFs or images, up to 5 files. Drop files here too. Scan the paper form to fill in the fields.</p>
              </div>

              {attachments.length > 0 && (
                <ul className="mt-3 divide-y divide-gray-100 border border-gray-200 rounded-[3px]">
                  {attachments.map((item) => (
                    <li key={item.id} className="px-3 py-2 flex flex-wrap items-center gap-2 text-sm">
                      <FileText className="w-4 h-4 text-[#183766] shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1 break-all">
                        {item.file.name} <span className="text-xs text-gray-400">({formatBytes(item.file.size)})</span>
                      </span>
                      {scan.attachmentId === item.id && scan.status === 'done' && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">Scanned</span>
                      )}
                      {canScan(item.file) && (
                        <button
                          type="button"
                          onClick={() => scanAttachment(item)}
                          disabled={isReading || isSaving}
                          className={secondaryButton}
                        >
                          <ScanLine className="w-3.5 h-3.5" aria-hidden="true" />
                          {scan.attachmentId === item.id && scan.status === 'done' ? 'Scan again' : 'Scan form'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => dispatch({ type: 'attachmentRemoved', id: item.id })}
                        disabled={isSaving || (isReading && scan.attachmentId === item.id)}
                        aria-label={`Remove ${item.file.name}`}
                        className="p-1 rounded text-gray-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <ScanPanel
              scan={scan}
              link={link}
              result={result}
              matchApplies={matchApplies}
              fileName={scannedAttachment?.file.name}
              selectedCustomer={describeCustomer(selectedCustomer)}
              filledFromForm={filledFromForm}
              onCancel={cancelScan}
              onRetry={() => scannedAttachment && scanAttachment(scannedAttachment)}
              onClear={() => dispatch({ type: 'scanCleared' })}
              onSwitch={() => set('customerId', result.customer.petraID)}
              onAccept={() => dispatch({ type: 'acceptUnmatched' })}
            />

            <button type="button" onClick={onCancel} disabled={isSaving} className={`${navyButton} hidden lg:inline-flex`}>
              Cancel
            </button>
          </aside>
        </form>
      </section>
    </div>
  );
}

// The form reader's progress and what it found.
function ScanPanel({ scan, link, result, matchApplies, fileName, selectedCustomer, filledFromForm, onCancel, onRetry, onClear, onSwitch, onAccept }) {
  if (scan.status === 'idle') return null;
  const box = 'p-4 rounded-[3px] border border-gray-200 bg-gray-50 space-y-3 text-sm';

  if (scan.status === 'reading') {
    return (
      <div className={box} role="status">
        <p className="text-xs text-gray-500 break-all">Reading {fileName}</p>
        <ReadingProgress onCancel={onCancel} />
      </div>
    );
  }

  if (scan.status === 'error' || scan.status === 'cancelled') {
    return (
      <div className={box}>
        {scan.status === 'error'
          ? <Notice tone="error" role="alert">{scan.error}</Notice>
          : <Notice>Reading cancelled. The server may still be finishing it, so reading again straight away may say it's busy.</Notice>}
        {(scan.status === 'cancelled' || scan.retryable) && fileName && (
          <button type="button" onClick={onRetry} className={secondaryButton}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Try reading again
          </button>
        )}
      </div>
    );
  }

  const customerName = result.customer ? `${result.customer.name} (${result.customer.petraID})` : '';
  const otherDetails = result.fields.filter((item) => !isMappedScanKey(item.key));
  const generalWarnings = result.warnings.filter((item) => !isMappedScanKey(item.field) && (!item.fromMatch || matchApplies));

  return (
    <section aria-labelledby="rr-scan-title" className={box}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="rr-scan-title" className="font-semibold text-gray-800">Read from {fileName || 'the form'}</h3>
        <button type="button" onClick={onClear} className={secondaryButton}>Clear scanned values</button>
      </div>

      {link === 'conflict' && (
        <Notice tone="error" role="alert" title="This form matches a different customer">
          <p>The form matches <strong>{customerName}</strong>, but <strong>{selectedCustomer}</strong> is selected. Nothing from the form has been filled in.</p>
          <button type="button" onClick={onSwitch} className={`${secondaryButton} mt-2`}>Switch to {result.customer.name}</button>
        </Notice>
      )}
      {link === 'unconfirmed' && (
        <Notice tone="warning" role="alert" title="No customer matched this form">
          <p>Check that it belongs to <strong>{selectedCustomer}</strong> before its details are filled in.</p>
          <button type="button" onClick={onAccept} className={`${secondaryButton} mt-2`}>Yes, it's this customer's form</button>
        </Notice>
      )}
      {link === 'nomatch' && (
        <Notice tone="warning">No customer in the CRM matched the form. Choose the customer yourself.</Notice>
      )}
      {(link === 'matched' || link === 'accepted') && (
        <p className="text-gray-700">
          {result.customer ? <>Matched to <strong>{customerName}</strong>. </> : null}
          {filledFromForm > 0
            ? `${filledFromForm} field${filledFromForm === 1 ? '' : 's'} filled in from the form, marked "From form".`
            : 'No empty fields were filled in.'}
        </p>
      )}

      {result.incomplete && (
        <Notice tone="warning" title="The form couldn't be read fully">Fill in anything missing yourself.</Notice>
      )}

      {generalWarnings.length > 0 && (
        <Notice tone="warning" title="Check these on the form">
          <ul className="list-disc pl-4 space-y-0.5">
            {generalWarnings.map((item) => <li key={`${item.field}:${item.message}`}>{item.message}</li>)}
          </ul>
        </Notice>
      )}

      {otherDetails.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold text-gray-500 mb-1.5">Also on the form (not a field on this page)</h4>
          <dl className="grid grid-cols-2 gap-2 text-xs">
            {otherDetails.map((item) => (
              <div key={item.key} className="min-w-0">
                <dt className="text-gray-500 flex flex-wrap items-center gap-1">{item.label}{item.flagged && <ReviewBadge />}</dt>
                <dd className="font-medium text-gray-800 break-words">
                  {item.value}
                  {item.asWritten && <span className="block font-normal text-gray-500">As written: {item.asWritten}</span>}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  );
}

// Phoenix's "Search by name or petraId" box: type to filter, arrow keys and Enter to choose.
function CustomerPicker({ customers, value, onChange, className, id, name, ...ariaProps }) {
  const selected = customers.find((item) => idOf(item) === value) || null;
  const label = (item) => `${item.name} (${idOf(item)})`;
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = `${id}-list`;

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers
      .filter((item) => !q || [item.name, idOf(item), item.pensionNumber].some((part) => part?.toLowerCase().includes(q)))
      .slice(0, 50);
  }, [customers, query]);

  const choose = (item) => {
    onChange(idOf(item));
    setQuery('');
    setOpen(false);
  };

  return (
    <div className="relative">
      <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
      <input
        id={id}
        name={name}
        {...ariaProps}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && matches[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder={selected ? label(selected) : 'Seach by name or petraId'}
        value={open ? query : selected ? label(selected) : ''}
        onFocus={() => { setOpen(true); setActive(0); }}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((n) => Math.min(n + 1, matches.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((n) => Math.max(n - 1, 0)); }
          else if (e.key === 'Enter' && open) { e.preventDefault(); if (matches[active]) choose(matches[active]); }
          else if (e.key === 'Escape') { setOpen(false); setQuery(''); }
        }}
        className={className}
      />
      {selected && !open && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear customer"
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-700"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
      {open && (
        <ul id={listId} role="listbox" className="absolute z-20 mt-1 w-full max-h-64 overflow-y-auto bg-white border border-gray-200 rounded-[3px] shadow-lg text-sm">
          {matches.length === 0 && <li className="px-3 py-2 text-gray-400">No customers found</li>}
          {matches.map((item, index) => (
            <li
              key={idOf(item)}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={idOf(item) === value}
              onMouseDown={(e) => { e.preventDefault(); choose(item); }}
              onMouseEnter={() => setActive(index)}
              className={`px-3 py-2 cursor-pointer ${index === active ? 'bg-[#eef2f7]' : ''} ${idOf(item) === value ? 'font-semibold' : ''}`}
            >
              {item.name} <span className="text-gray-400">· {idOf(item)}{item.pensionNumber ? ` · ${item.pensionNumber}` : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// The customer's latest requests, for checking whether an unclear submit was saved.
function RecentRequests({ customerId }) {
  const [list, setList] = useState({ status: 'loading', items: [] });
  const [request, setRequest] = useState(0);

  useEffect(() => {
    let ignore = false;
    redemptionRequestsApi.getAll({ customerPetraId: customerId }).then((res) => {
      if (!ignore) setList(res.ok && Array.isArray(res.data) ? { status: 'ready', items: res.data.slice(0, 5) } : { status: 'error', items: [] });
    });
    return () => {
      ignore = true;
    };
  }, [customerId, request]);

  return (
    <div className="p-3 rounded-[3px] border border-gray-200 text-xs space-y-2" aria-live="polite">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-gray-700">Latest requests for {customerId}</span>
        <button type="button" onClick={() => { setList({ status: 'loading', items: [] }); setRequest((n) => n + 1); }} className={secondaryButton}>
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Refresh
        </button>
      </div>
      {list.status === 'loading' && <p className="text-gray-500">Loading...</p>}
      {list.status === 'error' && <p className="text-rose-600">The list couldn't be loaded. Refresh to try again.</p>}
      {list.status === 'ready' && list.items.length === 0 && <p className="text-gray-500">No requests yet.</p>}
      <ul className="divide-y divide-gray-100">
        {list.items.map((item) => (
          <li key={item.id} className="py-1.5 flex flex-wrap justify-between gap-2">
            <span>#{item.id} · {new Date(item.createdAt).toLocaleString()} · {item.schemeName}</span>
            <span className="font-mono font-semibold">{formatRedemptionValue(item.redemptionType, item.redemptionValue)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
