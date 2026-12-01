import React, { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  FileText,
  History,
  Info,
  Lock,
  RefreshCw,
  Upload
} from 'lucide-react';
import { customersApi, enrollmentsApi, redemptionsApi } from '../api';
import {
  blockedReason,
  checkFile,
  classifySave,
  createFormState,
  describeRejectedSave,
  formatMoney,
  formReducer,
  inputForField,
  matchWarningsApply,
  needsConfirmation,
  normalizeResult,
  parseAmount,
  selectedEnrollment,
  tierLabel,
  validateForm
} from '../redemptionForm';

const inputClass = 'w-full px-3 py-2 bg-slate-50 border rounded-lg text-xs font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#183766]/20 focus:border-[#183766] disabled:opacity-60';
const secondaryButton = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const primaryButton = 'px-4 py-2 rounded-lg bg-[#183766] hover:bg-[#122a4e] text-white text-xs font-bold disabled:opacity-50';

const customerIdOf = (customer) => customer?.petraID || customer?.petraId || '';

// Records a redemption, optionally pre-filled from an attached form. Render it only while it's
// open: unmounting aborts any read and discards the file and everything read from it.
//   onSaved(customerId)      - saved; the parent closes the form and refreshes its data
//   onClose(mayHaveSaved)    - closed; mayHaveSaved is true if an earlier save had an unclear result
//   onSignInAgain(password)  - renews an expired session for userEmail; resolves to { ok, error }
//   onSignOut()              - signs out, which also closes the form
export default function RedemptionModal({
  customers = [],
  initialCustomer = null,
  initialEnrollmentId = '',
  userEmail,
  onSignInAgain,
  onSignOut,
  onSaved,
  onClose
}) {
  const [state, dispatch] = useReducer(
    formReducer,
    { customerId: customerIdOf(initialCustomer), enrollmentId: initialEnrollmentId },
    createFormState
  );
  const [showErrors, setShowErrors] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);

  const dialogRef = useRef(null);
  const titleRef = useRef(null);
  const formRef = useRef(null);
  const fileInputRef = useRef(null);
  const saveMessageRef = useRef(null);
  const readRef = useRef(null); // AbortController of the current read, or null
  const savingRef = useRef(false); // blocks a second submit before React re-renders
  const sessionExpiredRef = useRef(false); // up-to-date value for a save that's still running

  const { customerId, enrollmentsRequest, enrollments, read, result, link, save } = state;
  const isReading = read.status === 'reading';
  const isSaving = save.status === 'saving';

  // showModal() keeps keyboard focus inside the form and makes the page behind it inert.
  // This is a layout effect so the cleanup can return focus before the dialog is removed.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    titleRef.current.focus();
    return () => dialog.close();
  }, []);

  useEffect(() => () => {
    readRef.current?.abort();
    readRef.current = null;
  }, []);

  useEffect(() => {
    if (!customerId) return undefined;
    let ignore = false;
    customersApi.getEnrollments(customerId).then((res) => {
      if (ignore) return;
      if (res.ok && Array.isArray(res.data?.enrollments)) {
        dispatch({
          type: 'enrollmentsLoaded',
          customerId,
          items: res.data.enrollments,
          warnings: Array.isArray(res.data.warnings) ? res.data.warnings : [],
        });
      } else {
        dispatch({
          type: 'enrollmentsFailed',
          customerId,
          error: res.message || "This customer's enrollments couldn't be loaded.",
        });
      }
    });
    return () => {
      ignore = true;
    };
  }, [customerId, enrollmentsRequest]);

  // If the session expires, keep the admin's entries and ask for their password. Cancelling the
  // event stops App from signing out, which would close the form.
  useEffect(() => {
    const askToSignIn = (e) => {
      e.preventDefault();
      sessionExpiredRef.current = true;
      setSessionExpired(true);
    };
    window.addEventListener('microphoenix:unauthorized', askToSignIn);
    return () => window.removeEventListener('microphoenix:unauthorized', askToSignIn);
  }, []);

  // Warn before a reload or tab close while saving: the result would be lost.
  useEffect(() => {
    if (!isSaving) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isSaving]);

  // If the focused button has just disappeared (Cancel, Switch, Dismiss...), keep focus in the form.
  useEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body || active === dialogRef.current) {
      titleRef.current?.focus({ preventScroll: true });
    }
  }, [read.status, link, sessionExpired]);

  useEffect(() => {
    if (save.status === 'rejected' || save.status === 'unclear') saveMessageRef.current?.focus();
  }, [save.status]);

  // While the session is expired, the only ways out are signing in or signing out.
  const requestClose = () => {
    if (!savingRef.current && !sessionExpiredRef.current) onClose(state.mayHaveSaved);
  };

  const signInAgain = async (password) => {
    const res = await onSignInAgain(password);
    if (res.ok) {
      sessionExpiredRef.current = false;
      setSessionExpired(false);
      dispatch({ type: 'reloadEnrollments' }); // they may have failed to load while signed out
    }
    return res;
  };

  // ---------------- Reading a form ----------------

  const readFile = async (file) => {
    if (!file || readRef.current || savingRef.current) return;
    const problem = checkFile(file);
    if (problem) {
      dispatch({ type: 'fileRejected', error: problem });
      return;
    }

    const controller = new AbortController();
    readRef.current = controller;
    dispatch({ type: 'readStarted', file });
    const res = await redemptionsApi.extract(file, { signal: controller.signal });

    // Cancelled, closed or replaced while waiting: ignore this result.
    if (readRef.current !== controller) return;
    readRef.current = null;

    if (res.ok) {
      dispatch({ type: 'readSucceeded', result: normalizeResult(res.data) });
    } else {
      const retryable = [0, 401, 408, 429].includes(res.status) || res.status >= 500;
      dispatch({ type: 'readFailed', error: res.error, retryable });
    }
  };

  const cancelRead = () => {
    readRef.current?.abort();
    readRef.current = null;
    dispatch({ type: 'readCancelled' });
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // so choosing the same file again still triggers a change
    readFile(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    if (isReading || isSaving) return;
    const { files } = e.dataTransfer;
    if (files.length > 1) {
      dispatch({ type: 'fileRejected', error: 'Attach one file at a time.' });
    } else {
      readFile(files[0]);
    }
  };

  // ---------------- Saving ----------------

  const enrollment = selectedEnrollment(state);
  const errors = validateForm(state);
  const blocked = blockedReason(state);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (savingRef.current || blocked) return;

    setShowErrors(true);
    const firstError = ['customer', 'enrollment', 'amount', 'confirmed'].find((name) => errors[name]);
    if (firstError) {
      formRef.current.elements[firstError]?.focus();
      return;
    }

    savingRef.current = true;
    dispatch({ type: 'saveStarted' });
    const { value } = parseAmount(state.amount);
    const attempt = {
      customerId,
      customerName: selectedCustomer?.name || customerId,
      schemeName: enrollment.schemeName,
      amount: value,
    };

    let res;
    try {
      res = await enrollmentsApi.addRedemption(enrollment.id, value);
    } catch {
      res = { ok: false, status: 0 };
    }
    savingRef.current = false;

    const outcome = classifySave(res);
    if (outcome === 'saved') {
      onSaved(customerId);
      // Another request found that the session had expired, and the form can't ask any more.
      if (sessionExpiredRef.current) onSignOut();
      return;
    }
    if (outcome === 'rejected') {
      dispatch({ type: 'saveRejected', error: describeRejectedSave(res) });
    } else {
      dispatch({ type: 'saveUnclear', attempt });
    }
    setShowErrors(false);
    dispatch({ type: 'reloadEnrollments' }); // the balance may have changed
  };

  // ---------------- What to show ----------------

  // The lists can be out of date, so make sure the initial and matched customers are included.
  const customerOptions = [...customers];
  [initialCustomer, result?.customer].forEach((extra) => {
    const id = customerIdOf(extra);
    if (id && !customerOptions.some((item) => customerIdOf(item) === id)) customerOptions.push(extra);
  });
  const selectedCustomer = customerOptions.find((item) => customerIdOf(item) === customerId);
  const describeCustomer = (item) => `${item?.name || 'Unknown customer'} (${customerIdOf(item)})`;

  const matchApplies = matchWarningsApply(state);
  const matchedElsewhere = Boolean(result?.customer) && result.customer.petraID !== customerId;

  const warningsFor = (input) =>
    (result?.warnings || []).filter(
      (item) => inputForField(item.field) === input && (!item.fromMatch || matchApplies)
    );
  const needsReview = (input) =>
    warningsFor(input).length > 0 || (result?.needsReview || []).some((key) => inputForField(key) === input);

  const summaryWarnings = (result?.warnings || []).filter(
    (item) => !inputForField(item.field) && (!item.fromMatch || matchApplies)
  );
  const originalMatchWarnings = matchApplies ? [] : (result?.warnings || []).filter((item) => item.fromMatch);
  const labelFor = (key) => result?.fields.find((field) => field.key === key)?.label;

  const suggestion =
    result && !matchedElsewhere && result.suggestedId && result.suggestedId !== state.enrollmentId
      ? enrollments.items.find((item) => String(item.id) === result.suggestedId)
      : null;

  const typedAmount = parseAmount(state.amount).value;
  const canUseFormAmount =
    link === 'applied' &&
    !matchedElsewhere &&
    Boolean(result.amountText) &&
    state.amount !== result.amountText &&
    typedAmount !== Number(result.amountText);

  const visibleErrors = showErrors ? errors : {};
  if (state.amountSource === 'form' && errors.amount) visibleErrors.amount = errors.amount;

  const inputProps = (name) => ({
    id: `redemption-${name}`,
    name,
    'aria-required': true,
    'aria-invalid': Boolean(visibleErrors[name]),
    'aria-describedby': `redemption-${name}-notes`,
    className: `${inputClass} ${
      visibleErrors[name] ? 'border-rose-400' : needsReview(name) ? 'border-amber-500 border-2' : 'border-slate-200'
    }`,
  });
  const notesFor = (name) => (
    <InputNotes
      id={`redemption-${name}-notes`}
      error={visibleErrors[name]}
      warnings={warningsFor(name)}
      fields={(result?.fields || []).filter((field) => field.input === name)}
    />
  );

  let announcement = '';
  if (isSaving) announcement = 'Saving the redemption.';
  else if (isReading) announcement = 'Reading the form. This usually takes 10 to 60 seconds.';
  else if (read.status === 'cancelled') announcement = 'Reading cancelled.';
  else if (read.status === 'done' && link === 'applied') {
    announcement = result.incomplete
      ? "The form couldn't be read fully. Check the details and fill in anything missing."
      : 'The form has been read. Check the details before saving.';
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="redemption-title"
      onCancel={(e) => {
        // Closing the file picker also sends a "cancel" event that bubbles up to here.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        requestClose();
      }}
      onClose={(e) => {
        // Browsers can force a dialog closed on a second Escape. Reopen it: only React closes the form.
        if (e.target === e.currentTarget && !e.currentTarget.open) e.currentTarget.showModal();
      }}
      // Stops the browser opening a file that's dropped outside the attachment box.
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => e.preventDefault()}
      className="fixed inset-0 z-50 w-full h-full max-w-none max-h-none flex items-center justify-center p-4 bg-slate-900/40 backdrop:bg-transparent backdrop-blur-xs text-slate-800 animate-fadeIn"
    >
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-full flex flex-col overflow-hidden animate-slideUp">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
          <h3
            id="redemption-title"
            ref={titleRef}
            tabIndex={-1}
            className="text-sm font-bold text-[#183766] flex items-center gap-2 focus:outline-hidden"
          >
            <ArrowUpRight className="w-4 h-4 text-[#183766]" aria-hidden="true" />
            Record Scheme Redemption
          </h3>
          {!sessionExpired && (
            <button
              type="button"
              onClick={requestClose}
              disabled={isSaving}
              aria-label="Close"
              className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors disabled:opacity-50"
            >
              ✕
            </button>
          )}
        </div>

        {sessionExpired && (
          <SignInAgain email={userEmail} isSaving={isSaving} onSignIn={signInAgain} onSignOut={onSignOut} />
        )}

        <p role="status" className="sr-only">{announcement}</p>

        {/* Hidden rather than removed while signed out, so nothing the admin entered is lost. */}
        <form
          ref={formRef}
          onSubmit={handleSubmit}
          noValidate
          className={sessionExpired ? 'hidden' : 'flex flex-col min-h-0'}
        >
          <div className="p-4 sm:p-6 overflow-y-auto min-h-0">
            <fieldset disabled={isSaving} className="space-y-5 min-w-0">
              {/* Attachment */}
              <section
                aria-labelledby="redemption-file-heading"
                onDrop={handleDrop}
                className="p-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 space-y-3"
              >
                <div>
                  <h4 id="redemption-file-heading" className="text-xs font-bold text-slate-700">
                    Redemption form (optional)
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Attach or drop a PDF, scan or photo (up to 10 MB) to pre-fill the details. Reading it doesn't save anything.
                  </p>
                </div>

                {state.file && (
                  <p className="text-xs font-semibold text-slate-800 flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-[#183766] shrink-0" aria-hidden="true" />
                    <span className="break-all">{state.file.name}</span>
                  </p>
                )}

                {state.fileError && (
                  <Notice tone="error" role="alert">
                    {state.fileError} {state.file && 'The file listed above is still attached.'}
                  </Notice>
                )}

                {isReading ? (
                  <ReadingProgress onCancel={cancelRead} />
                ) : (
                  <>
                    {read.status === 'error' && <Notice tone="error" role="alert">{read.error}</Notice>}
                    {read.status === 'cancelled' && (
                      <Notice>
                        Reading cancelled. The server may still be finishing it, so reading again straight away may say it's busy.
                      </Notice>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".pdf,image/*"
                        onChange={handleFileChange}
                        aria-label="Redemption form file"
                        tabIndex={-1}
                        className="hidden"
                      />
                      <button type="button" onClick={() => fileInputRef.current.click()} className={secondaryButton}>
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        {state.file ? 'Choose another file' : 'Attach form'}
                      </button>
                      {state.file && (read.status === 'cancelled' || (read.status === 'error' && read.retryable)) && (
                        <button type="button" onClick={() => readFile(state.file)} className={secondaryButton}>
                          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                          Try reading again
                        </button>
                      )}
                      {state.file && link !== 'conflict' && link !== 'unlinked' && (
                        <button type="button" onClick={() => dispatch({ type: 'resultDismissed' })} className={secondaryButton}>
                          Remove form
                        </button>
                      )}
                    </div>
                  </>
                )}
              </section>

              {/* How the form relates to the selected customer */}
              {link === 'conflict' && (
                <Notice tone="error" role="alert" title="This form matches a different customer">
                  <p>
                    The form matches <strong>{describeCustomer(result.customer)}</strong>, but you selected{' '}
                    <strong>{describeCustomer(selectedCustomer)}</strong>. Nothing from the form has been applied.
                  </p>
                  <div className="flex flex-wrap gap-2 mt-2">
                    <button type="button" onClick={() => dispatch({ type: 'switchedToMatch' })} className={secondaryButton}>
                      Switch to {result.customer.name}
                    </button>
                    <button type="button" onClick={() => dispatch({ type: 'resultDismissed' })} className={secondaryButton}>
                      Dismiss the form and continue manually
                    </button>
                  </div>
                </Notice>
              )}

              {link === 'unlinked' && (
                <Notice tone="warning" role="alert" title="This form couldn't be linked to this customer">
                  <p>
                    No customer matched the form. Check that it belongs to{' '}
                    <strong>{describeCustomer(selectedCustomer)}</strong>. The amount won't be filled in until you confirm.
                  </p>
                  <div className="flex flex-wrap gap-2 mt-2">
                    <button type="button" onClick={() => dispatch({ type: 'formOwnerConfirmed' })} className={secondaryButton}>
                      Yes, it belongs to this customer
                    </button>
                    <button type="button" onClick={() => dispatch({ type: 'resultDismissed' })} className={secondaryButton}>
                      Dismiss the form and continue manually
                    </button>
                  </div>
                </Notice>
              )}

              {link === 'applied' && !result.customer && (
                <Notice tone="warning">
                  {customerId
                    ? "The form wasn't matched to any customer in the CRM. Make sure it belongs to the customer selected below."
                    : 'No customer matched the form. Choose the customer yourself.'}
                </Notice>
              )}

              {link === 'applied' && matchedElsewhere && (
                <Notice tone="warning" title="The customer has changed since the form was read">
                  The form details and checks are for <strong>{describeCustomer(result.customer)}</strong>, not the
                  customer selected now.
                </Notice>
              )}

              {result?.incomplete && (
                <Notice tone="warning" title="The form couldn't be read fully">
                  Anything that was found is shown below. Fill in the rest yourself.
                </Notice>
              )}

              {summaryWarnings.length > 0 && (
                <Notice tone="warning" title="Check these on the form">
                  <WarningList warnings={summaryWarnings} labelFor={labelFor} />
                </Notice>
              )}

              {originalMatchWarnings.length > 0 && (
                <Notice
                  tone="warning"
                  title={
                    result.customer
                      ? `Checks against ${describeCustomer(result.customer)}`
                      : 'From the original customer search (no match)'
                  }
                >
                  <p className="mb-1">These don't apply to the customer selected below.</p>
                  <WarningList warnings={originalMatchWarnings} labelFor={labelFor} />
                </Notice>
              )}

              {/* Editable inputs: only the enrollment and amount are saved */}
              <div>
                <InputLabel name="customer" review={needsReview('customer')}>Customer</InputLabel>
                <select
                  {...inputProps('customer')}
                  value={customerId}
                  onChange={(e) => {
                    dispatch({ type: 'customerChanged', customerId: e.target.value });
                    setShowHistory(false);
                  }}
                >
                  <option value="" disabled>Choose a customer</option>
                  {customerOptions.map((item) => (
                    <option key={customerIdOf(item)} value={customerIdOf(item)}>
                      {describeCustomer(item)}{item.pensionNumber ? ` · ${item.pensionNumber}` : ''}
                    </option>
                  ))}
                </select>
                {notesFor('customer')}
              </div>

              <div>
                <InputLabel name="enrollment" review={needsReview('enrollment')}>Enrollment</InputLabel>
                <select
                  {...inputProps('enrollment')}
                  value={enrollment ? state.enrollmentId : ''}
                  disabled={enrollments.status !== 'ready' || enrollments.items.length === 0}
                  onChange={(e) => dispatch({ type: 'enrollmentChanged', enrollmentId: e.target.value })}
                >
                  <option value="" disabled>
                    {enrollments.status === 'idle' && 'Choose a customer first'}
                    {enrollments.status === 'loading' && 'Loading enrollments...'}
                    {enrollments.status === 'error' && 'Enrollments not loaded'}
                    {enrollments.status === 'ready' &&
                      (enrollments.items.length > 0 ? 'Choose an enrollment' : 'This customer has no enrollments')}
                  </option>
                  {enrollments.items.map((item) => (
                    <option key={item.id} value={String(item.id)}>
                      {item.schemeName} ({item.schemeCode}) — {tierLabel(item.tier)} · Balance {formatMoney(item.balance)}
                    </option>
                  ))}
                </select>
                {notesFor('enrollment')}

                {enrollments.status === 'error' && (
                  <div className="mt-2">
                    <Notice tone="error" role="alert">
                      <p>{enrollments.error}</p>
                      <button
                        type="button"
                        onClick={() => dispatch({ type: 'reloadEnrollments' })}
                        className={`${secondaryButton} mt-2`}
                      >
                        Reload enrollments
                      </button>
                    </Notice>
                  </div>
                )}
                {enrollments.warnings.length > 0 && (
                  <div className="mt-2">
                    <Notice title="About this customer's enrollments">{enrollments.warnings.join(' ')}</Notice>
                  </div>
                )}
                {suggestion && (
                  <div className="mt-2">
                    <Notice title="The form suggests a different enrollment">
                      <p>
                        {suggestion.schemeName} ({tierLabel(suggestion.tier)}, balance {formatMoney(suggestion.balance)}).
                        Your selection hasn't been changed.
                      </p>
                      <button
                        type="button"
                        onClick={() => dispatch({ type: 'enrollmentChanged', enrollmentId: result.suggestedId })}
                        className={`${secondaryButton} mt-2`}
                      >
                        Use the suggested enrollment
                      </button>
                    </Notice>
                  </div>
                )}
              </div>

              <div>
                <InputLabel name="amount" review={needsReview('amount')}>Amount in Ghana Cedis (GH₵)</InputLabel>
                {/* Not type="number": that hides invalid text and changes when you scroll over it. */}
                <input
                  {...inputProps('amount')}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  value={state.amount}
                  onChange={(e) => dispatch({ type: 'amountChanged', amount: e.target.value })}
                />
                {notesFor('amount')}
                {canUseFormAmount && (
                  <button
                    type="button"
                    onClick={() => dispatch({ type: 'useFormAmount' })}
                    className={`${secondaryButton} mt-2`}
                  >
                    Replace with the form's amount ({result.amountText})
                  </button>
                )}
              </div>

              {result && (
                <FormDetails
                  fields={result.fields.filter((field) => !field.input)}
                  matchedCustomer={matchedElsewhere ? describeCustomer(result.customer) : null}
                />
              )}

              {needsConfirmation(state) && (
                <div>
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      name="confirmed"
                      checked={state.confirmed}
                      onChange={(e) => dispatch({ type: 'confirmedChanged', confirmed: e.target.checked })}
                      aria-required="true"
                      aria-invalid={Boolean(visibleErrors.confirmed)}
                      aria-describedby="redemption-confirmed-notes"
                      className="rounded border-slate-300 w-4 h-4 shrink-0"
                    />
                    <span className="text-xs font-bold text-slate-800">I've checked these details against the form</span>
                  </label>
                  <InputNotes id="redemption-confirmed-notes" error={visibleErrors.confirmed} />
                </div>
              )}

              {customerId && save.status !== 'unclear' && (
                <div>
                  <button
                    type="button"
                    aria-expanded={showHistory}
                    onClick={() => setShowHistory(!showHistory)}
                    className={secondaryButton}
                  >
                    <History className="w-3.5 h-3.5" aria-hidden="true" />
                    {showHistory ? 'Hide redemption history' : 'View redemption history'}
                  </button>
                  {showHistory && <RedemptionHistory key={customerId} customerId={customerId} />}
                </div>
              )}

              {save.status === 'rejected' && (
                <div ref={saveMessageRef} tabIndex={-1} className="focus:outline-hidden">
                  <Notice tone="error" role="alert">{save.error}</Notice>
                </div>
              )}

              {save.status === 'unclear' && (
                <div ref={saveMessageRef} tabIndex={-1} className="focus:outline-hidden">
                  <Notice tone="error" role="alert" title="This redemption may already have been saved">
                    <p>
                      The server didn't give a clear answer for {formatMoney(save.attempt.amount)} from{' '}
                      {save.attempt.schemeName} for {save.attempt.customerName} ({save.attempt.customerId}). Look for it
                      in the history below before trying again. It may take a moment to appear, so refresh the history
                      if needed. If it's there, close this form.
                    </p>
                  </Notice>
                  <RedemptionHistory
                    key={save.attempt.customerId}
                    customerId={save.attempt.customerId}
                    onStatus={(loaded) => dispatch({ type: 'historyStatus', loaded })}
                  />
                  <label className="flex items-start gap-2 cursor-pointer mt-3">
                    <input
                      type="checkbox"
                      checked={save.historyChecked}
                      disabled={!save.historyLoaded}
                      onChange={(e) => dispatch({ type: 'historyChecked', checked: e.target.checked })}
                      className="rounded border-slate-300 w-4 h-4 shrink-0"
                    />
                    <span className="text-xs font-bold text-slate-800">
                      I've checked the history and this redemption isn't there
                    </span>
                  </label>
                </div>
              )}
            </fieldset>
          </div>

          <div className="px-4 sm:px-6 py-4 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2 shrink-0">
            <p id="redemption-blocked" className="text-[11px] font-semibold text-slate-600 sm:mr-auto">{blocked}</p>
            <button
              type="button"
              onClick={requestClose}
              disabled={isSaving}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              {state.mayHaveSaved ? 'Close' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={Boolean(blocked)}
              aria-describedby="redemption-blocked"
              className={primaryButton}
            >
              {isSaving ? 'Saving...' : 'Post Redemption'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

function SignInAgain({ email, isSaving, onSignIn, onSignOut }) {
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    const res = await onSignIn(password);
    if (!res.ok) {
      // On success, this is removed along with the password.
      setError(res.error);
      setPassword('');
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto">
      <Notice tone="warning" role="alert" title="Your session has expired">
        Enter your password to continue. Your redemption details are still here, and nothing will be posted
        automatically when you sign in.
      </Notice>
      {error && <Notice tone="error" role="alert">{error}</Notice>}

      <div>
        <label htmlFor="redemption-sign-in-email" className="block text-xs font-bold text-slate-700 mb-1">
          Email address
        </label>
        <input
          id="redemption-sign-in-email"
          type="email"
          value={email}
          readOnly
          autoComplete="username"
          className={`${inputClass} border-slate-200`}
        />
      </div>
      <div>
        <label htmlFor="redemption-sign-in-password" className="block text-xs font-bold text-slate-700 mb-1">
          Password *
        </label>
        <input
          id="redemption-sign-in-password"
          type="password"
          required
          autoFocus
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={`${inputClass} border-slate-200`}
        />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 pt-4 border-t border-slate-100">
        <button type="button" onClick={onSignOut} disabled={submitting || isSaving} className={secondaryButton}>
          Sign out and discard this redemption
        </button>
        <button type="submit" disabled={submitting} className={primaryButton}>
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            {submitting ? 'Signing in...' : 'Sign in and continue'}
          </span>
        </button>
      </div>
    </form>
  );
}

function Notice({ tone = 'info', title, role, children }) {
  const colors = {
    info: 'bg-slate-50 border-slate-300 text-slate-700',
    warning: 'bg-amber-50 border-amber-300 text-amber-900',
    error: 'bg-rose-50 border-rose-300 text-rose-800',
  };
  const Icon = tone === 'info' ? Info : AlertTriangle;
  return (
    <div role={role} className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${colors[tone]}`}>
      <Icon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="min-w-0 break-words leading-relaxed">
        {title && <strong className="font-bold block">{title}</strong>}
        {children}
      </div>
    </div>
  );
}

function ReviewBadge() {
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300">
      <AlertTriangle className="w-3 h-3" aria-hidden="true" />
      Needs review
    </span>
  );
}

function InputLabel({ name, review, children }) {
  return (
    <div className="flex flex-wrap items-center gap-2 mb-1">
      <label htmlFor={`redemption-${name}`} className="text-xs font-bold text-slate-700">{children} *</label>
      {review && <ReviewBadge />}
    </div>
  );
}

function WarningList({ warnings, labelFor }) {
  return (
    <ul className="list-disc pl-4 space-y-0.5">
      {warnings.map((item) => {
        const label = labelFor(item.field);
        return (
          <li key={`${item.field}:${item.message}`}>
            {label && <strong>{label}: </strong>}
            {item.message}
          </li>
        );
      })}
    </ul>
  );
}

// The error, form-reading warnings and "Read from form" values shown under an input.
function InputNotes({ id, error, warnings = [], fields = [] }) {
  return (
    <div id={id} className="text-[11px] space-y-1 mt-1 break-words">
      {error && <p className="font-semibold text-rose-700">{error}</p>}
      {warnings.map((item) => (
        <p key={`${item.field}:${item.message}`} className="font-semibold text-amber-800 flex items-start gap-1">
          <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="min-w-0">{item.message}</span>
        </p>
      ))}
      {fields.map((field) => (
        <p key={field.key} className="text-slate-600 flex flex-wrap items-center gap-x-1.5">
          <span>
            Read from form: {fields.length > 1 && `${field.label}: `}
            <strong className="text-slate-800">{field.asWritten ?? field.value}</strong>
          </span>
          {field.flagged && <ReviewBadge />}
        </p>
      ))}
    </div>
  );
}

function FormDetails({ fields, matchedCustomer }) {
  if (fields.length === 0) return null;
  return (
    <section aria-labelledby="redemption-details-heading" className="p-4 rounded-lg bg-slate-50 border border-slate-200">
      <h4 id="redemption-details-heading" className="text-xs font-bold text-slate-700">From the form (not saved)</h4>
      {matchedCustomer && (
        <p className="text-[11px] text-amber-800 font-semibold mt-0.5">This form was matched to {matchedCustomer}.</p>
      )}
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3 text-xs">
        {fields.map((field) => (
          <div key={field.key} className="min-w-0">
            <dt className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
              {field.label}
              {field.flagged && <ReviewBadge />}
            </dt>
            <dd className="font-semibold text-slate-800 break-words">
              {field.value}
              {field.asWritten && (
                <span className="block text-[11px] font-normal text-slate-500">As written: {field.asWritten}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ReadingProgress({ onCancel }) {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 text-xs text-slate-700">
        <div className="w-4 h-4 border-2 border-slate-300 border-t-[#183766] rounded-full animate-spin shrink-0" aria-hidden="true"></div>
        <div>
          <span className="font-bold">Reading the form...</span>{' '}
          <span className="font-mono">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
          <p className="text-[11px] text-slate-500">This usually takes 10–60 seconds.</p>
        </div>
      </div>
      <button type="button" onClick={onCancel} className={secondaryButton}>Cancel reading</button>
    </div>
  );
}

// Render with key={customerId} so one customer's history never shows for another.
function RedemptionHistory({ customerId, onStatus }) {
  const [history, setHistory] = useState({ status: 'loading', items: [] });
  const [request, setRequest] = useState(0);
  const onStatusRef = useRef(onStatus);

  useEffect(() => {
    let ignore = false;
    customersApi.getRedemptions(customerId).then((res) => {
      if (ignore) return;
      const loaded = res.ok && Array.isArray(res.data?.items);
      setHistory(loaded ? { status: 'ready', items: res.data.items } : { status: 'error', items: [] });
      onStatusRef.current?.(loaded);
    });
    return () => {
      ignore = true;
    };
  }, [customerId, request]);

  const refresh = () => {
    setHistory({ status: 'loading', items: [] });
    onStatusRef.current?.(false);
    setRequest(request + 1);
  };

  return (
    <section aria-label={`Redemption history for ${customerId}`} className="mt-3 p-3 rounded-lg border border-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h4 className="text-xs font-bold text-slate-700">Redemption history ({customerId})</h4>
        <button type="button" onClick={refresh} disabled={history.status === 'loading'} className={secondaryButton}>
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          Refresh history
        </button>
      </div>
      <div aria-live="polite" className="text-xs">
        {history.status === 'loading' && <p className="text-slate-500">Loading history...</p>}
        {history.status === 'error' && (
          <p className="font-semibold text-rose-700">The history couldn't be loaded. Refresh it to try again.</p>
        )}
        {history.status === 'ready' && history.items.length === 0 && (
          <p className="text-slate-500">No redemptions recorded for this customer.</p>
        )}
        {history.items.length > 0 && (
          <ul
            tabIndex={0}
            aria-label="Redemptions, newest first"
            className="divide-y divide-slate-100 max-h-48 overflow-y-auto"
          >
            {history.items.map((item) => (
              <li key={item.id} className="py-2 flex flex-wrap justify-between gap-x-3">
                <span className="text-slate-600">
                  {item.redeemedAt ? new Date(item.redeemedAt).toLocaleString() : 'Unknown date'} · {item.schemeName}
                </span>
                <span className="font-mono font-bold text-slate-900">{formatMoney(item.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
