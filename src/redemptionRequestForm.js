// State and rules for the "New Redemption Request" page (components/NewRedemptionRequestPage.jsx).
// Pure: no network, storage or logging, because forms contain personal data.
//
// Scanning a paper form gives *suggestions* for some fields. A suggestion fills a field only while
// that field is empty; otherwise the page offers a "Use form value" button next to the field.
// Every value remembers where it came from ('admin' or 'form'), so a new scan can clear what the
// last one filled in without touching what the admin typed.

import { formatMoney, parseAmount } from './redemptionForm';

export const MAX_FILES = 5;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 25 * 1024 * 1024;
const SCANNABLE = /\.(pdf|jpe?g|png|webp|heic|tiff?)$/i;

export const EMPTY_VALUES = {
  requestorType: '',
  customerId: '',
  isFormerCompany: false,
  clientId: '',
  requestType: '',
  assignedToUserId: '',
  redemptionType: '',
  redemptionValue: '',
  totalAmountType: '',
  enrollmentId: '',
  paymentMode: '',
  payoutAccountId: '', // '' = none chosen, 'new' = typed below, otherwise a saved account's id
  bankName: '',
  bankBranch: '',
  accountNumber: '',
  accountName: '',
  isThirdParty: false,
  redemptionPurpose: '',
  savePayoutAccount: false,
  contactType: '',
  notificationEmail: '',
  idType: 'Ghana Card',
  idNumber: '',
  waiveTax: 'No',
  requestDate: '',
};

// Which keys of the form reader's result feed each field on the page.
// Keys not listed here (phone, signed, ...) are shown in the "Other details" panel.
export const SCAN_SOURCES = {
  customerId: ['customerName', 'customerPetraID', 'pensionNumber'],
  clientId: ['employerName'],
  enrollmentId: ['schemeName', 'tier'],
  redemptionValue: ['amount'],
  redemptionPurpose: ['reason'],
  bankName: ['bankName'],
  bankBranch: ['bankBranch'],
  accountNumber: ['accountNumber'],
  accountName: ['accountName'],
  notificationEmail: ['email'],
  requestDate: ['requestDate'],
};
const MAPPED_KEYS = new Set(Object.values(SCAN_SOURCES).flat());
export const isMappedScanKey = (key) => MAPPED_KEYS.has(key);
export const pageFieldForScanKey = (key) =>
  Object.keys(SCAN_SOURCES).find((field) => SCAN_SOURCES[field].includes(key)) || null;

// Changing these clears the fields that depend on them.
const DEPENDENTS = {
  customerId: ['clientId', 'isFormerCompany', 'enrollmentId', 'payoutAccountId'],
  isFormerCompany: ['clientId'],
};

// ---------------- Small helpers ----------------

const isBlank = (value) => value === '' || value === null || value === undefined;
const text = (value) => (typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '');
const words = (value) => text(value).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const squash = (value) => words(value).join('');
const digits = (value) => text(value).replace(/\D/g, '');

// Same words in any order ("OSEI, Kwabena Tutu" = "Kwabena Tutu Osei").
export function sameName(a, b) {
  const left = new Set(words(a));
  const right = new Set(words(b));
  return left.size > 0 && left.size === right.size && [...left].every((word) => right.has(word));
}

// Loose match for company names written by hand ("Agboba Block Factory" ~ "Agboba Block Factory Ltd").
function similarName(written, stored) {
  const a = squash(written);
  const b = squash(stored);
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const storedWords = new Set(words(stored));
  const writtenWords = words(written).filter((word) => word.length > 2);
  const shared = writtenWords.filter((word) => storedWords.has(word)).length;
  return writtenWords.length > 0 && shared / writtenWords.length >= 0.6;
}

// Accepts "gha 123456789 0" and similar, and returns GHA-123456789-0. Anything else is returned as typed.
export function normalizeGhanaCard(value) {
  const compact = text(value).toUpperCase().replace(/[\s-]/g, '');
  const match = /^GHA(\d{9})(\d)$/.exec(compact);
  return match ? `GHA-${match[1]}-${match[2]}` : text(value).toUpperCase();
}

const MOBILE_MONEY = /\b(mtn|telecel|vodafone|airtel|tigo|airteltigo|momo|mobile money)\b/i;

export const formatBytes = (bytes) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export const canScan = (file) => SCANNABLE.test(file.name);

// ---------------- State ----------------

export function createState() {
  return {
    values: { ...EMPTY_VALUES },
    sources: {}, // field -> 'admin' | 'form'
    autoApplied: {}, // field -> true once the current scan has had its chance to fill it
    attachments: [], // { id, file }
    attachmentError: '',
    scan: { status: 'idle' }, // idle | reading | done | error | cancelled
    confirmed: false,
    submit: { status: 'idle' }, // idle | saving | rejected | unclear
    fieldErrors: {}, // from the backend's last rejection
  };
}

function setValues(state, changes, source) {
  const values = { ...state.values };
  const sources = { ...state.sources };
  const fieldErrors = { ...state.fieldErrors };
  Object.entries(changes).forEach(([field, value]) => {
    if (values[field] !== value) {
      (DEPENDENTS[field] || []).forEach((dependent) => {
        if (!(dependent in changes)) {
          values[dependent] = EMPTY_VALUES[dependent];
          delete sources[dependent];
        }
      });
    }
    values[field] = value;
    sources[field] = source;
    delete fieldErrors[field];
  });
  return {
    ...state,
    values,
    sources,
    fieldErrors,
    confirmed: false,
    submit: state.submit.status === 'rejected' ? { status: 'idle' } : state.submit,
  };
}

// Empties every field whose value still comes from the form.
function withdrawScan(state) {
  const values = { ...state.values };
  const sources = { ...state.sources };
  Object.keys(sources).forEach((field) => {
    if (sources[field] === 'form') {
      values[field] = EMPTY_VALUES[field];
      delete sources[field];
    }
  });
  return { ...state, values, sources, autoApplied: {}, confirmed: false };
}

let nextAttachmentId = 1;

export function reducer(state, action) {
  switch (action.type) {
    // `also` holds extra fields that change with this one (e.g. a saved payout account's details).
    case 'set':
      return setValues(state, { [action.field]: action.value, ...(action.also || {}) }, 'admin');

    // The admin chose the form's value for this field.
    case 'useScan':
      return setValues(state, { [action.field]: action.value, ...(action.also || {}) }, 'form');

    // Fill empty fields from the scan, once per field per scan.
    case 'autoFill': {
      let next = state;
      Object.entries(action.suggestions).forEach(([field, suggestion]) => {
        if (next.autoApplied[field]) return;
        next = { ...next, autoApplied: { ...next.autoApplied, [field]: true } };
        if (isBlank(next.values[field])) {
          next = setValues(next, { [field]: suggestion.value, ...(suggestion.also || {}) }, 'form');
        }
      });
      return next;
    }

    case 'attachmentsAdded': {
      const added = action.files.map((file) => ({ id: nextAttachmentId++, file }));
      const all = [...state.attachments, ...added];
      const error = checkAttachments(all);
      if (error) return { ...state, attachmentError: error };
      const fieldErrors = { ...state.fieldErrors };
      delete fieldErrors.attachments;
      return { ...state, attachments: all, attachmentError: '', fieldErrors };
    }

    case 'attachmentRemoved': {
      const next = { ...state, attachments: state.attachments.filter((item) => item.id !== action.id), attachmentError: '' };
      // The scanned file is gone, so are the values read from it.
      if (state.scan.attachmentId === action.id) return { ...withdrawScan(next), scan: { status: 'idle' } };
      return next;
    }

    case 'scanStarted':
      return { ...withdrawScan(state), scan: { status: 'reading', attachmentId: action.attachmentId } };

    case 'scanSucceeded':
      return {
        ...state,
        scan: { ...state.scan, status: 'done', result: action.result, draft: action.draft, acceptedUnmatched: false },
      };

    case 'scanFailed':
      return { ...state, scan: { ...state.scan, status: 'error', error: action.error, retryable: action.retryable } };

    case 'scanCancelled':
      return { ...state, scan: { ...state.scan, status: 'cancelled' } };

    case 'scanCleared':
      return { ...withdrawScan(state), scan: { status: 'idle' } };

    // No customer matched the form, and the admin says it belongs to the selected customer anyway.
    case 'acceptUnmatched':
      return state.scan.status === 'done' ? { ...state, scan: { ...state.scan, acceptedUnmatched: true } } : state;

    case 'confirmedChanged':
      return { ...state, confirmed: action.confirmed };

    case 'submitStarted':
      return { ...state, submit: { status: 'saving' } };

    case 'submitRejected':
      return { ...state, submit: { status: 'rejected', error: action.error }, fieldErrors: action.fieldErrors || {} };

    case 'submitUnclear':
      return { ...state, submit: { status: 'unclear' }, confirmed: false };

    default:
      return state;
  }
}

export function checkAttachments(attachments) {
  if (attachments.length > MAX_FILES) return `Attach at most ${MAX_FILES} files.`;
  if (attachments.some(({ file }) => file.size === 0)) return 'That file is empty.';
  if (attachments.some(({ file }) => file.size > MAX_FILE_BYTES)) return 'Each file must be 10 MB or smaller.';
  if (attachments.reduce((sum, { file }) => sum + file.size, 0) > MAX_TOTAL_BYTES) {
    return 'The attachments add up to more than 25 MB.';
  }
  if (attachments.some(({ file }) => !canScan(file))) return 'Attach PDFs or images (JPG, PNG, WEBP, HEIC or TIFF) only.';
  return null;
}

// ---------------- The scan and the selected customer ----------------

// How the scan relates to the selected customer:
//   'none'        no scan result
//   'matched'     the form matched a customer in the CRM, and no other customer is selected
//   'conflict'    the form matched a different customer than the one selected (nothing is filled in)
//   'nomatch'     no customer matched and none is selected (only non-customer fields are filled in)
//   'unconfirmed' no customer matched, but one is selected: the admin must say the form is theirs
//   'accepted'    ...and they did
export function scanLink(state) {
  const { scan, values } = state;
  if (scan.status !== 'done') return 'none';
  const matched = scan.result.customer?.petraID;
  if (matched) return !values.customerId || values.customerId === matched ? 'matched' : 'conflict';
  if (!values.customerId) return 'nomatch';
  return scan.acceptedUnmatched ? 'accepted' : 'unconfirmed';
}

// What the scan suggests for each field, given the lists loaded for the selected customer.
// ctx: { options, employments: [{ clientPetraID, clientName, isActive }], enrollments, payoutAccounts }
// The lists must belong to state.values.customerId.
export function scanSuggestions(state, ctx) {
  const link = scanLink(state);
  if (link === 'none' || link === 'conflict' || link === 'unconfirmed') return {};
  const { result, draft } = state.scan;
  const suggestions = {};
  const put = (field, value, also) => {
    if (!isBlank(value)) suggestions[field] = { value, ...(also ? { also } : {}) };
  };

  if (result.hasData) put('requestorType', ctx.options?.requestorTypes?.includes('Customer') ? 'Customer' : '');
  if (link === 'matched') put('customerId', result.customer.petraID);

  // The form is the selected customer's, so their companies and saved accounts can be matched.
  const forThisCustomer = link === 'matched' && state.values.customerId === result.customer.petraID;
  const listsApply = forThisCustomer || link === 'accepted';

  // Company: the customer's employer whose name is closest to what was written.
  if (listsApply && text(draft.employerName) && ctx.employments) {
    const matches = ctx.employments.filter((item) => similarName(draft.employerName, item.clientName));
    const best = matches.find((item) => item.isActive) || matches[0];
    if (best) put('clientId', best.clientPetraID, { isFormerCompany: !best.isActive });
  }

  // Product, and the amount: the paper form asks for an amount in GHS, not a percentage.
  if (forThisCustomer && result.suggestedId && ctx.enrollments?.some((item) => String(item.id) === result.suggestedId)) {
    put('enrollmentId', result.suggestedId);
  }
  if (result.amountText) {
    put('redemptionValue', result.amountText);
    put('redemptionType', AMOUNT);
  }

  put('redemptionPurpose', text(draft.reason));

  // Payout: a saved account with the same number, otherwise a new one with the written details.
  const hasBankDetails = text(draft.bankName) || text(draft.accountNumber);
  if (hasBankDetails) {
    put('paymentMode', MOBILE_MONEY.test(text(draft.bankName)) ? 'Mobile Money' : 'Bank Transfer');
    if (link === 'nomatch') {
      put('payoutAccountId', 'new');
    } else if (listsApply && ctx.payoutAccounts) {
      // Wait for the saved accounts, so a known account isn't entered again as a new one.
      const saved = digits(draft.accountNumber)
        ? ctx.payoutAccounts.find((item) => digits(item.accountNumber) === digits(draft.accountNumber))
        : null;
      if (saved) put('payoutAccountId', String(saved.id), { paymentMode: saved.paymentMode });
      else put('payoutAccountId', 'new');
    }
  }
  put('bankName', text(draft.bankName));
  put('bankBranch', text(draft.bankBranch));
  put('accountNumber', text(draft.accountNumber));
  put('accountName', text(draft.accountName));

  if (text(draft.email)) {
    put('notificationEmail', text(draft.email));
    put('contactType', ctx.options?.contactTypes?.includes('Email') ? 'Email' : '');
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(text(draft.requestDate))) put('requestDate', text(draft.requestDate));

  return suggestions;
}

// ---------------- Checks before submitting ----------------

const isAccountMode = (ctx, mode) => (ctx.options?.accountPaymentModes || []).includes(mode);
const AMOUNT = 'Amount';
const PERCENTAGE = 'Percentage';
const FULL = 'Full';
export const isPercentageRedemption = (values) => values.redemptionType === PERCENTAGE;

// A full redemption takes the product's whole balance, so there's no value to type in.
// ctx: { options }. The backend's options currently offer only Percentage and Amount, so this is true
// only once they include a full type (named by options.fullRedemption, or "Full").
export function isFullRedemption(ctx, values) {
  const full = ctx?.options?.fullRedemption || FULL;
  return values.redemptionType === full && Boolean(ctx?.options?.redemptionTypes?.includes(full));
}

// A percentage (0-100, up to 2 decimals) of the product's balance.
export function parsePercentage(text) {
  const value = text.trim().replace(/%$/, '').trim();
  if (!value) return { error: 'Enter a percentage.' };
  if (!/^(\d+\.?\d{0,2}|\.\d{1,2})$/.test(value)) return { error: 'Enter the percentage as a number, such as 25 or 12.5.' };
  const number = Number(value);
  if (number <= 0) return { error: 'The percentage must be more than zero.' };
  if (number > 100) return { error: "The percentage can't be more than 100." };
  return { value: number };
}

// What a percentage comes to, in GHS, rounded to the pesewa. Null when it can't be worked out.
export function percentageAmount(text, balance) {
  const percent = parsePercentage(text);
  if (percent.error || !(Number(balance) > 0)) return null;
  return Math.round(Number(balance) * percent.value) / 100;
}

// "25%" for a percentage redemption, "GH₵ 1,500.00" for an amount.
export const formatRedemptionValue = (type, value) =>
  type === PERCENTAGE ? `${Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })}%` : formatMoney(value);

// ctx: { options, companyChoices, enrollment, needsConfirmation }
export function validate(state, ctx) {
  const { values } = state;
  const errors = {};
  const need = (field, message) => {
    if (isBlank(typeof values[field] === 'string' ? values[field].trim() : values[field])) errors[field] = message;
  };

  need('requestorType', 'Choose the requestor type.');
  need('customerId', 'Choose the customer.');
  if (values.customerId && ctx.companyChoices?.length > 0) need('clientId', 'Choose the company.');
  need('requestType', 'Choose the request type.');
  need('assignedToUserId', 'Choose who the request is assigned to.');
  need('redemptionType', 'Choose the redemption type.');
  need('totalAmountType', 'Choose the total amount type.');
  need('enrollmentId', values.customerId ? 'Choose the product.' : 'Choose the customer first.');

  if (isFullRedemption(ctx, values)) {
    // The value is the product's balance, checked below.
  } else if (isPercentageRedemption(values)) {
    const percent = parsePercentage(values.redemptionValue);
    if (percent.error) errors.redemptionValue = percent.error;
  } else {
    const amount = parseAmount(values.redemptionValue);
    if (amount.error) errors.redemptionValue = amount.error;
    else if (ctx.enrollment && amount.pesewas > Math.round(Number(ctx.enrollment.balance) * 100)) {
      errors.redemptionValue = `The value is more than the available balance (${formatMoney(ctx.enrollment.balance)}).`;
    }
  }
  if (!errors.redemptionValue && ctx.enrollment && !(Number(ctx.enrollment.balance) > 0)) {
    errors.redemptionValue = 'This product has no balance to redeem.';
  }

  if (isAccountMode(ctx, values.paymentMode)) {
    if (!values.payoutAccountId) errors.payoutAccountId = 'Choose a saved account, or New payout account.';
    if (values.payoutAccountId === 'new') {
      const isBank = values.paymentMode === 'Bank Transfer';
      need('bankName', isBank ? 'Enter the bank name.' : 'Enter the mobile money network.');
      need('accountNumber', isBank ? 'Enter the account number.' : 'Enter the mobile money number.');
      if (!errors.accountNumber && !/^\d[\d -]{3,30}$/.test(values.accountNumber.trim())) {
        errors.accountNumber = 'Use digits only (spaces and dashes are fine).';
      }
    }
  }
  if (values.savePayoutAccount && !(isAccountMode(ctx, values.paymentMode) && values.payoutAccountId === 'new')) {
    errors.savePayoutAccount = 'Only a new bank or mobile money account can be saved.';
  }
  need('accountName', 'Enter the account name.');
  need('redemptionPurpose', 'Enter the purpose of the redemption.');

  const email = values.notificationEmail.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.notificationEmail = 'Enter a valid email address.';
  else if (!email && values.contactType === 'Email') errors.notificationEmail = 'Enter the email address the notification goes to.';

  need('idType', 'Choose the ID type.');
  if (!values.idNumber.trim()) errors.idNumber = 'Enter the Ghana Card number.';
  else if (!/^GHA-\d{9}-\d$/.test(normalizeGhanaCard(values.idNumber))) errors.idNumber = 'Enter the Ghana Card number as GHA-123456789-0.';
  need('waiveTax', 'Choose whether tax is waived.');
  need('requestDate', 'Choose the request date.');

  if (state.attachments.length === 0) errors.attachments = 'Attach the redemption form.';
  if (ctx.needsConfirmation && !state.confirmed) errors.confirmed = 'Tick this after checking the details against the form.';
  return errors;
}

// The order errors are shown in, which is the order of the fields on the page.
export const FIELD_ORDER = [
  'requestorType', 'customerId', 'clientId', 'requestType', 'assignedToUserId', 'redemptionType',
  'redemptionValue', 'totalAmountType', 'enrollmentId', 'paymentMode', 'payoutAccountId', 'bankName',
  'bankBranch', 'accountNumber', 'accountName', 'redemptionPurpose', 'savePayoutAccount', 'contactType',
  'notificationEmail', 'idType', 'idNumber', 'waiveTax', 'requestDate', 'attachments', 'confirmed',
];

// ctx: { options, enrollment }, as for validate.
export function buildPayload(state, ctx = {}) {
  const { values } = state;
  const redemptionValue = isFullRedemption(ctx, values)
    ? Number(ctx.enrollment?.balance)
    : (isPercentageRedemption(values) ? parsePercentage : parseAmount)(values.redemptionValue).value;
  const saved = values.payoutAccountId && values.payoutAccountId !== 'new' ? Number(values.payoutAccountId) : null;
  const typed = values.payoutAccountId === 'new';
  const clean = (value) => value.trim() || null;
  return {
    requestorType: values.requestorType,
    customerPetraID: values.customerId,
    isFormerCompany: values.isFormerCompany,
    clientPetraID: values.clientId || null,
    requestType: values.requestType,
    assignedToUserId: values.assignedToUserId,
    redemptionType: values.redemptionType,
    redemptionValue,
    totalAmountType: values.totalAmountType,
    schemeEnrollmentId: Number(values.enrollmentId),
    paymentMode: values.paymentMode || null,
    payoutAccountId: saved,
    bankName: typed ? clean(values.bankName) : null,
    bankBranch: typed ? clean(values.bankBranch) : null,
    accountNumber: typed ? clean(values.accountNumber) : null,
    accountName: values.accountName.trim(),
    isThirdParty: values.isThirdParty,
    redemptionPurpose: values.redemptionPurpose.trim(),
    savePayoutAccount: values.savePayoutAccount,
    contactType: values.contactType || null,
    notificationEmail: clean(values.notificationEmail),
    idType: values.idType,
    idNumber: normalizeGhanaCard(values.idNumber),
    waiveTax: values.waiveTax === 'Yes',
    requestDate: values.requestDate,
  };
}

// Stand-in for a bank's name enquiry: compares the account name with the customer's CRM name.
export function verifyAccountName({ accountName, isThirdParty, customerName }) {
  if (!accountName.trim()) return { tone: 'error', message: 'Enter the account name first.' };
  if (!customerName) return { tone: 'error', message: 'Choose the customer first.' };
  if (isThirdParty) {
    return { tone: 'info', message: "Third-party account: check the account holder's details against the attached documents." };
  }
  if (sameName(accountName, customerName)) {
    return { tone: 'success', message: `Matches the customer's name in the CRM (${customerName}).` };
  }
  return {
    tone: 'warning',
    message: `Doesn't match the customer's name in the CRM (${customerName}). If the account belongs to someone else, tick Third Party.`,
  };
}
