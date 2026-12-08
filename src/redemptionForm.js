// State and rules for the redemption form (see components/RedemptionModal.jsx).
// Everything here is pure: no network, storage or logging, because forms contain personal data.

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

// The fields the form reader returns. `raw` is the key in the response's `fields` object.
// Keep this mapping explicit: converting customer_petra_id to camelCase gives the wrong key.
// `input` is the editable input a field belongs to. Fields without one are read-only and never saved.
// Matches the Petra "Tier 3 Redemption and Bank Details Form". The form has separate name boxes:
// the reader joins them into customerName, and the parts are shown as written.
const FIELDS = [
  { key: 'customerName', raw: 'customer_name', label: 'Name', input: 'customer' },
  { key: 'firstName', raw: 'first_name', label: 'First name (as written)', input: 'customer' },
  { key: 'middleName', raw: 'middle_name', label: 'Middle name (as written)', input: 'customer' },
  { key: 'surname', raw: 'surname', label: 'Surname (as written)', input: 'customer' },
  { key: 'customerPetraID', raw: 'customer_petra_id', label: 'Petra ID', input: 'customer' },
  { key: 'pensionNumber', raw: 'pension_number', label: 'Pension number', input: 'customer' },
  { key: 'schemeName', raw: 'scheme_name', label: 'Scheme', input: 'enrollment' },
  { key: 'tier', raw: 'tier', label: 'Tier', input: 'enrollment' },
  { key: 'withdrawalType', raw: 'withdrawal_type', label: 'Withdrawal type', input: 'amount' },
  { key: 'amount', raw: 'amount', label: 'Amount', input: 'amount' },
  { key: 'ghanaCardNumber', raw: 'ghana_card_number', label: 'Ghana Card number' },
  { key: 'ssnitNumber', raw: 'ssnit_number', label: 'SSNIT number' },
  { key: 'phone', raw: 'phone', label: 'Phone' },
  { key: 'email', raw: 'email', label: 'Email' },
  { key: 'employerName', raw: 'employer_name', label: 'Employer' },
  { key: 'reason', raw: 'reason', label: 'Reason' },
  { key: 'hasPreviousTrustee', raw: 'has_previous_trustee', label: 'Tier 3 funds with a previous trustee' },
  { key: 'previousTenYears', raw: 'previous_ten_years', label: 'Combined contributions 10+ years' },
  { key: 'transferPreviousFunds', raw: 'transfer_previous_funds', label: 'Transfer previous funds for tax exemption' },
  { key: 'employerVested', raw: 'employer_vested', label: 'Employer contribution vested' },
  { key: 'vestedPercent', raw: 'vested_percent', label: 'Vested %' },
  { key: 'hasLoan', raw: 'has_loan', label: 'Loan or lien to recover' },
  { key: 'loanAmount', raw: 'loan_amount', label: 'Loan or lien amount' },
  { key: 'employmentStartDate', raw: 'employment_start_date', label: 'Date of employment' },
  { key: 'employmentExitDate', raw: 'employment_exit_date', label: 'Date of exit' },
  { key: 'employerSigned', raw: 'employer_signed', label: 'Employer signed and stamped' },
  { key: 'bankName', raw: 'bank_name', label: 'Bank' },
  { key: 'bankBranch', raw: 'bank_branch', label: 'Bank branch' },
  { key: 'accountName', raw: 'account_name', label: 'Account name' },
  { key: 'accountNumber', raw: 'account_number', label: 'Account number' },
  { key: 'updateBankRecords', raw: 'update_bank_records', label: 'Update bank records' },
  { key: 'requestDate', raw: 'request_date', label: 'Request date' },
  { key: 'signed', raw: 'signed', label: 'Signed by customer' },
];

const WITHDRAWAL_TYPES = { partial: 'Partial withdrawal', full: 'Full withdrawal (100%)', transfer: 'Transfer' };
const YES_NO_KEYS = new Set([
  'signed', 'employerSigned', 'hasPreviousTrustee', 'previousTenYears', 'transferPreviousFunds', 'hasLoan',
  'updateBankRecords',
]);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ---------------- Formatting ----------------

export const formatMoney = (value) =>
  `GH₵ ${(Number(value) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const tierLabel = (tier) => {
  if (tier === 0 || tier === 'Tier2') return 'Tier 2';
  if (tier === 1 || tier === 'Tier3') return 'Tier 3';
  return 'Unknown tier';
};

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const asList = (value) => (Array.isArray(value) ? value : []);

// Text, numbers and booleans (including false) count as values. Blank text doesn't.
const hasValue = (value) =>
  typeof value === 'boolean' ||
  (typeof value === 'number' && Number.isFinite(value)) ||
  (typeof value === 'string' && value.trim() !== '');

const plainText = (value) => {
  if (!hasValue(value)) return null;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value).trim();
};

function formatValue(key, value) {
  if (YES_NO_KEYS.has(key) && !hasValue(value)) return 'Unknown';
  if (!hasValue(value)) return 'Not read';
  if (key === 'tier') return value === 'Tier2' || value === 'Tier3' ? tierLabel(value) : plainText(value);
  if (key === 'amount' && typeof value === 'number') return formatMoney(value);
  if (key === 'withdrawalType') return WITHDRAWAL_TYPES[value] || plainText(value);
  if (key === 'employerVested' && typeof value === 'string') return value.charAt(0).toUpperCase() + value.slice(1);
  if (key.endsWith('Date')) {
    // Split the text rather than using Date, which could shift the day between timezones.
    const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) || [];
    if (MONTHS[Number(month) - 1]) return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
  }
  return plainText(value);
}

const labelFromKey = (key) => {
  const words = key.replace(/_/g, ' ').replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

// ---------------- Amounts and files ----------------

// Amounts are compared in pesewas (GH₵ 0.01) to avoid floating-point errors.
export function parseAmount(text) {
  const value = text.trim();
  if (!value) return { error: 'Enter an amount.' };
  if (/^\d*\.\d{3,}$/.test(value)) return { error: 'Use at most 2 decimal places.' };
  if (!/^(\d+\.?\d{0,2}|\.\d{1,2})$/.test(value)) {
    return { error: 'Enter the amount as a number without commas, such as 1500.00.' };
  }
  const pesewas = Math.round(Number(value) * 100);
  if (pesewas <= 0) return { error: 'The amount must be more than zero.' };
  if (!Number.isSafeInteger(pesewas)) return { error: 'This amount is too large.' };
  return { value: pesewas / 100, pesewas };
}

// Never rounds: an amount with too many decimals is kept as it is, so validation flags it.
function amountToText(amount) {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return null;
  const fixed = amount.toFixed(2);
  return Number(fixed) === amount ? fixed : String(amount);
}

// Basic checks only. The backend decides which file types it accepts.
export function checkFile(file) {
  if (file.size === 0) return 'That file is empty.';
  if (file.size > MAX_FILE_BYTES) return 'That file is larger than 10 MB.';
  return null;
}

// ---------------- Reading the extract response ----------------

// Turns the extract response into what the form displays. Any key may be missing.
export function normalizeResult(data) {
  const draft = data.redemption;
  const written = isObject(data.fields) ? data.fields : {};
  const match = isObject(data.match) ? data.match : {};

  const warningList = (list, fromMatch) =>
    asList(list)
      .filter((item) => typeof item?.message === 'string' && item.message.trim())
      .map((item) => ({
        field: typeof item.field === 'string' ? item.field : '_document',
        message: item.message,
        fromMatch,
      }));
  const warnings = [...warningList(data.warnings, false), ...warningList(match.warnings, true)].filter(
    (item, index, all) =>
      all.findIndex((other) => other.field === item.field && other.message === item.message) === index
  );

  const needsReview = asList(data.needsReview).filter((key) => typeof key === 'string');
  const flagged = new Set([...needsReview, ...warnings.map((item) => item.field)]);
  flagged.delete('_document');

  // Include fields added to the form reader later. They're always read-only.
  const defs = [...FIELDS];
  const addUnknown = (key, raw) => {
    if (!defs.some((def) => def.key === key || (raw && def.raw === raw))) {
      defs.push({ key, raw, label: labelFromKey(key) });
    }
  };
  Object.keys(written).forEach((raw) => addUnknown(raw.replace(/_([a-z\d])/g, (_, char) => char.toUpperCase()), raw));
  [...Object.keys(draft), ...flagged].forEach((key) => addUnknown(key));

  const fields = defs
    .filter((def) => def.key in draft || flagged.has(def.key) || hasValue(written[def.raw]))
    .map((def) => {
      // Fields that aren't in the draft (such as the name parts) are shown as written.
      const value = formatValue(def.key, def.key in draft ? draft[def.key] : written[def.raw]);
      const asWritten = plainText(written[def.raw]);
      return {
        key: def.key,
        label: def.label,
        input: def.input || null,
        value,
        asWritten: asWritten !== value && asWritten !== plainText(draft[def.key]) ? asWritten : null,
        flagged: flagged.has(def.key),
      };
    });

  // nameMatch says how the name on the form compares with the matched customer's CRM name.
  // 'exact' (or missing, from an older backend) fills the customer in; 'similar' and 'missing'
  // only suggest it. On 'different' the backend returns no customer.
  let customer = null;
  if (isObject(match.customer) && plainText(match.customer.petraID)) {
    customer = {
      petraID: plainText(match.customer.petraID),
      pensionNumber: plainText(match.customer.pensionNumber) || '',
      name: plainText(match.customer.name) || plainText(match.customer.petraID),
      nameMatch: ['similar', 'missing'].includes(match.nameMatch) ? match.nameMatch : 'exact',
    };
  }
  const suggested = customer && hasValue(match.suggestedEnrollmentId)
    ? asList(match.enrollments).find((item) => String(item?.id) === String(match.suggestedEnrollmentId))
    : null;

  const draftValues = Object.values(draft);
  const readCount = draftValues.filter(hasValue).length;

  return {
    fields,
    warnings,
    needsReview,
    customer,
    formName: plainText(draft.customerName),
    suggestedId: suggested ? String(suggested.id) : '',
    amountText: amountToText(draft.amount),
    // Keep only whether parseError was set: its text is internal and may quote the form.
    incomplete: Boolean(data.parseError) || readCount * 2 < draftValues.length || readCount === 0,
    hasData: readCount > 0 || Object.values(written).some(hasValue),
  };
}

export const inputForField = (field) => FIELDS.find((def) => def.key === field)?.input || null;

// Match warnings describe the customer the backend matched, not whoever is selected now.
export const matchWarningsApply = (state) =>
  Boolean(state.result) && (state.result.customer?.petraID || '') === state.customerId;

// ---------------- Form state ----------------

// A value's source is 'admin' (typed, chosen, or set by the Redeem button) or 'form' (filled in
// from the file). Only untouched 'form' values are cleared when the file changes.
//
// `link` is how the result relates to the selected customer:
//   'applied'   - values could be used
//   'suggested' - the form's ID matched a customer whose name is only similar (or wasn't read);
//                 the admin must accept the customer or choose one (blocks saving)
//   'conflict'  - the form matches a different customer (blocks saving)
//   'unlinked'  - no customer matched; the admin must confirm it's the right one (blocks saving)
export function createFormState({ customerId = '', enrollmentId = '' }) {
  return {
    openedFromEnrollment: Boolean(enrollmentId),
    customerId,
    customerSource: customerId ? 'admin' : null,
    enrollmentId: enrollmentId ? String(enrollmentId) : '',
    enrollmentSource: enrollmentId ? 'admin' : null,
    amount: '',
    amountSource: null,
    enrollments: { status: customerId ? 'loading' : 'idle', items: [], warnings: [], error: '' },
    enrollmentsRequest: 0,
    file: null,
    fileError: '',
    read: { status: 'idle' }, // 'idle' | 'reading' | 'done' | 'cancelled' | 'error'
    result: null,
    link: null,
    customerChosenBeforeResult: false,
    confirmed: false,
    save: { status: 'idle' }, // 'idle' | 'saving' | 'rejected' | 'unclear'
    mayHaveSaved: false,
  };
}

// Any edit clears the "I've checked these details" tick and an old rejection message.
// An unclear save stays until the admin has checked the history.
const edited = (state, changes) => ({
  ...state,
  ...changes,
  confirmed: false,
  save: state.save.status === 'rejected' ? { status: 'idle' } : state.save,
});

function setCustomer(state, customerId, source) {
  if (customerId === state.customerId) return { ...state, customerSource: source };
  return edited(state, {
    customerId,
    customerSource: source,
    enrollmentId: '',
    enrollmentSource: null,
    enrollments: { status: customerId ? 'loading' : 'idle', items: [], warnings: [], error: '' },
    enrollmentsRequest: state.enrollmentsRequest + 1,
  });
}

const withdrawFormAmount = (state) =>
  state.amountSource === 'form' ? edited(state, { amount: '', amountSource: null }) : state;

// Removes the current result and everything it filled in, but keeps the admin's own entries.
function clearResult(state) {
  let next = withdrawFormAmount(edited(state, { result: null, link: null, customerChosenBeforeResult: false }));
  if (next.customerSource === 'form') {
    next = setCustomer(next, '', null);
  } else if (next.enrollmentSource === 'form') {
    next = { ...next, enrollmentId: '', enrollmentSource: null };
  }
  return next;
}

// Fills in empty inputs only.
function applyResult(state, { selectSuggestion }) {
  const { customer, suggestedId, amountText } = state.result;
  let next = edited(state, { link: 'applied' });

  if (customer && !next.customerId) next = setCustomer(next, customer.petraID, 'form');

  const canSuggest =
    suggestedId &&
    next.customerId === customer.petraID &&
    (next.enrollments.status !== 'ready' || next.enrollments.items.some((item) => String(item.id) === suggestedId));
  if (selectSuggestion && canSuggest && !next.enrollmentId) {
    next = { ...next, enrollmentId: suggestedId, enrollmentSource: 'form' };
  }

  if (amountText && !next.amount.trim()) {
    next = { ...next, amount: amountText, amountSource: 'form' };
  }
  return next;
}

// Compares the result with the selected customer and applies it only if that's safe.
function linkResult(state, options) {
  const { customer, hasData } = state.result;
  if (customer && state.customerId && customer.petraID !== state.customerId) {
    return edited(state, { link: 'conflict' });
  }
  if (!customer && state.customerId && hasData) {
    return edited(state, { link: 'unlinked' });
  }
  // A name that's only similar doesn't prove it's the same person, so don't fill the customer in.
  // (If the admin had already chosen this customer, the checks above have passed and it's used.)
  if (customer && !state.customerId && customer.nameMatch !== 'exact') {
    return edited(state, { link: 'suggested' });
  }
  return applyResult(state, options);
}

// The admin chose a customer while a suggestion or the resulting conflict was showing.
function relinkSuggestion(state, customerId) {
  const next = setCustomer(state, customerId, 'admin');
  if (!customerId) return edited(next, { link: 'suggested' });
  if (customerId === state.result.customer.petraID) return applyResult(next, { selectSuggestion: true });
  return edited(next, { link: 'conflict' });
}

export function formReducer(state, action) {
  switch (action.type) {
    case 'customerChanged': {
      if (action.customerId === state.customerId) return state;
      const fromSuggestion =
        state.result?.customer &&
        !state.customerChosenBeforeResult &&
        (state.link === 'suggested' || state.link === 'conflict');
      if (fromSuggestion) return relinkSuggestion(state, action.customerId);
      const next = setCustomer(state, action.customerId, 'admin');
      // If a customer was already selected when the result arrived, check the link again for
      // the new customer. Otherwise the admin is choosing or correcting it, so just show a note.
      if (!next.result || !next.customerChosenBeforeResult) return next;
      return linkResult(withdrawFormAmount(next), { selectSuggestion: false });
    }

    case 'enrollmentChanged':
      // Choosing an enrollment also accepts its customer, so a new file must not clear either.
      return edited(state, {
        enrollmentId: action.enrollmentId,
        enrollmentSource: 'admin',
        customerSource: 'admin',
      });

    case 'amountChanged':
      return edited(state, { amount: action.amount, amountSource: 'admin' });

    case 'useFormAmount':
      if (!state.result?.amountText) return state;
      return edited(state, { amount: state.result.amountText, amountSource: 'form' });

    case 'confirmedChanged':
      return { ...state, confirmed: action.confirmed };

    case 'reloadEnrollments':
      if (!state.customerId) return state;
      return {
        ...state,
        enrollments: { ...state.enrollments, status: 'loading', error: '' },
        enrollmentsRequest: state.enrollmentsRequest + 1,
      };

    case 'enrollmentsLoaded': {
      if (action.customerId !== state.customerId) return state;
      const next = {
        ...state,
        enrollments: { status: 'ready', items: action.items, warnings: action.warnings, error: '' },
      };
      const stillExists = action.items.some((item) => String(item.id) === state.enrollmentId);
      return state.enrollmentId && !stillExists
        ? edited(next, { enrollmentId: '', enrollmentSource: null })
        : next;
    }

    case 'enrollmentsFailed':
      if (action.customerId !== state.customerId) return state;
      return { ...state, enrollments: { ...state.enrollments, status: 'error', error: action.error } };

    // The rejected file was never read, so any earlier file and its result stay.
    case 'fileRejected':
      return { ...state, fileError: action.error };

    case 'readStarted':
      return { ...clearResult(state), file: action.file, fileError: '', read: { status: 'reading' } };

    case 'readCancelled':
      return { ...state, read: { status: 'cancelled' } };

    case 'readFailed':
      return { ...state, read: { status: 'error', error: action.error, retryable: action.retryable } };

    case 'readSucceeded':
      return linkResult(
        {
          ...state,
          read: { status: 'done' },
          result: action.result,
          customerChosenBeforeResult: Boolean(state.customerId),
        },
        { selectSuggestion: !state.openedFromEnrollment }
      );

    case 'resultDismissed':
      return { ...clearResult(state), file: null, fileError: '', read: { status: 'idle' } };

    case 'switchedToMatch':
      if (state.link !== 'conflict' && state.link !== 'suggested') return state;
      return applyResult(setCustomer(state, state.result.customer.petraID, 'admin'), { selectSuggestion: true });

    case 'formOwnerConfirmed':
      if (state.link !== 'unlinked') return state;
      return applyResult(state, { selectSuggestion: false });

    case 'saveStarted':
      return { ...state, save: { status: 'saving' } };

    case 'saveRejected':
      return { ...state, save: { status: 'rejected', error: action.error } };

    case 'saveUnclear':
      return {
        ...state,
        confirmed: false,
        mayHaveSaved: true,
        save: { status: 'unclear', attempt: action.attempt, historyLoaded: false, historyChecked: false },
      };

    case 'historyStatus':
      if (state.save.status !== 'unclear') return state;
      return { ...state, save: { ...state.save, historyLoaded: action.loaded, historyChecked: false } };

    case 'historyChecked':
      if (state.save.status !== 'unclear' || !state.save.historyLoaded) return state;
      return { ...state, save: { ...state.save, historyChecked: action.checked } };

    default:
      return state;
  }
}

// ---------------- Checks before saving ----------------

export const selectedEnrollment = (state) =>
  state.enrollments.items.find((item) => String(item.id) === state.enrollmentId) || null;

export const needsConfirmation = (state) => Boolean(state.result?.hasData);

// Why saving is blocked whatever the inputs say, or null.
export function blockedReason(state) {
  if (state.save.status === 'saving') return 'Saving the redemption.';
  if (state.read.status === 'reading') return 'Wait for the form to be read, or cancel reading.';
  if (state.link === 'suggested') return 'Accept the suggested customer, or choose the customer yourself.';
  if (state.link === 'conflict') return 'Choose what to do about the customer mismatch first.';
  if (state.link === 'unlinked') return 'Confirm that the form belongs to this customer, or dismiss it.';
  if (state.save.status === 'unclear' && !state.save.historyChecked) {
    return 'Check the redemption history before trying again.';
  }
  return null;
}

export function validateForm(state) {
  const errors = {};
  if (!state.customerId) errors.customer = 'Choose a customer.';

  const enrollment = selectedEnrollment(state);
  if (state.enrollments.status === 'loading') {
    errors.enrollment = 'Wait for the enrollments to load.';
  } else if (state.enrollments.status === 'error') {
    errors.enrollment = 'Reload the enrollments before saving.';
  } else if (!enrollment) {
    errors.enrollment = 'Choose an enrollment.';
  }

  const amount = parseAmount(state.amount);
  if (amount.error) {
    errors.amount = amount.error;
  } else if (enrollment && amount.pesewas > Math.round((Number(enrollment.balance) || 0) * 100)) {
    errors.amount = `The amount is more than the available balance (${formatMoney(enrollment.balance)}).`;
  }

  if (needsConfirmation(state) && !state.confirmed) {
    errors.confirmed = "Tick this after checking the details against the form.";
  }
  return errors;
}

// Sorts a save response into 'saved', 'rejected' (definitely not saved) or 'unclear'.
// Saving isn't idempotent, so anything that isn't a definite answer counts as unclear.
export function classifySave(res) {
  if (res.ok) return res.data?.id != null ? 'saved' : 'unclear';
  // 408 and 499 come from proxies that stopped waiting, so the backend may still have saved it.
  if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 499) return 'rejected';
  return 'unclear';
}

export function describeRejectedSave({ status, message }) {
  if (status === 401) return "Not saved: your session had expired. Once you've signed in again, check the details and post it again.";
  if (status === 403) return "Not saved: you don't have permission to record this redemption.";
  return message || `The redemption was not saved: the server rejected it (HTTP ${status}).`;
}
