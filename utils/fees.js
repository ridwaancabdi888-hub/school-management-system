// Input rules for money endpoints (fee types, fee assignments, payments and
// manual finance records). Everything here is pure so it can be tested
// without a database; the controllers add the ownership checks that need one.

// DECIMAL(12,2) columns (amount_required, payments.amount, finance_records.amount)
const MAX_AMOUNT = 9999999999.99;
const PAYMENT_METHODS = ['cash', 'card', 'bank_transfer', 'mobile_money', 'other'];
const FEE_CATEGORIES = ['tuition', 'registration', 'transport', 'exam', 'other'];
const LIMITS = {
  feeTypeName: 80, // fee_types.name VARCHAR(80)
  academicYear: 20, // student_fees.academic_year VARCHAR(20)
  notes: 255, // payments.notes / finance_records.notes VARCHAR(255)
  category: 100, // finance_records.category VARCHAR(100)
};

function isBlank(value) {
  return value == null || (typeof value === 'string' && value.trim() === '');
}

function toPositiveInt(value) {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? value : null;
  if (typeof value === 'string' && /^\s*\d+\s*$/.test(value)) {
    const n = Number(value);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  return null;
}

// A money amount with at most two decimals that fits DECIMAL(12,2).
// Returns the number, or null when the value is not a valid amount.
function parseAmount(value, { allowZero = false } = {}) {
  let text;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    text = String(value);
  } else if (typeof value === 'string') {
    text = value.trim();
  } else {
    return null;
  }
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const amount = Number(text);
  if (amount > MAX_AMOUNT) return null;
  if (amount === 0 && !allowZero) return null;
  return amount;
}

// A real calendar date in YYYY-MM-DD form (what <input type="date"> sends).
// Returns the normalized string, or null when it is not a valid date.
function parseIsoDate(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return text;
}

// Optional free text: blank -> null, otherwise trimmed and length-checked.
function optionalText(value, max) {
  if (isBlank(value)) return { value: null };
  if (typeof value !== 'string') return { invalid: true };
  const trimmed = value.trim();
  return trimmed.length > max ? { invalid: true } : { value: trimmed };
}

function result(errors, value) {
  return errors.length ? { errors } : { value };
}

function validateFeeType(body = {}) {
  const errors = [];
  let name = null;
  if (typeof body.name !== 'string' || !body.name.trim()) errors.push('name is required');
  else if (body.name.trim().length > LIMITS.feeTypeName) errors.push(`name must be at most ${LIMITS.feeTypeName} characters`);
  else name = body.name.trim();
  if (!isBlank(body.category) && !FEE_CATEGORIES.includes(body.category)) {
    errors.push(`category must be one of: ${FEE_CATEGORIES.join(', ')}`);
  }
  return result(errors, { name, category: isBlank(body.category) ? 'other' : body.category });
}

// Shared by single (studentId) and class-wide (classId) fee assignment.
function validateFeeAssignment(body = {}, { target = 'studentId' } = {}) {
  const errors = [];
  const targetId = toPositiveInt(body[target]);
  const feeTypeId = toPositiveInt(body.feeTypeId);
  if (!targetId || !feeTypeId || isBlank(body.amountRequired)) {
    return { errors: [`${target}, feeTypeId and amountRequired are required`] };
  }

  const amountRequired = parseAmount(body.amountRequired);
  if (amountRequired == null) errors.push('amountRequired must be an amount greater than 0 with at most 2 decimals');

  const academicYear = optionalText(body.academicYear, LIMITS.academicYear);
  if (academicYear.invalid) errors.push(`academicYear must be at most ${LIMITS.academicYear} characters`);

  let dueDate = null;
  if (!isBlank(body.dueDate)) {
    dueDate = parseIsoDate(body.dueDate);
    if (!dueDate) errors.push('dueDate must be a valid date (YYYY-MM-DD)');
  }

  return result(errors, { [target]: targetId, feeTypeId, amountRequired, academicYear: academicYear.value, dueDate });
}

function validatePayment(body = {}) {
  const errors = [];
  const studentId = toPositiveInt(body.studentId);
  if (!studentId || isBlank(body.amount) || isBlank(body.paymentDate)) {
    return { errors: ['studentId, amount and paymentDate are required'] };
  }

  const amount = parseAmount(body.amount);
  if (amount == null) errors.push('amount must be an amount greater than 0 with at most 2 decimals');

  const paymentDate = parseIsoDate(body.paymentDate);
  if (!paymentDate) errors.push('paymentDate must be a valid date (YYYY-MM-DD)');

  let method = 'cash';
  if (!isBlank(body.method)) {
    if (PAYMENT_METHODS.includes(body.method)) method = body.method;
    else errors.push(`method must be one of: ${PAYMENT_METHODS.join(', ')}`);
  }

  let studentFeeId = null;
  if (!isBlank(body.studentFeeId)) {
    studentFeeId = toPositiveInt(body.studentFeeId);
    if (!studentFeeId) errors.push('studentFeeId must be a positive integer');
  }

  const notes = optionalText(body.notes, LIMITS.notes);
  if (notes.invalid) errors.push(`notes must be at most ${LIMITS.notes} characters`);

  return result(errors, { studentId, studentFeeId, amount, paymentDate, method, notes: notes.value });
}

function validateFinanceRecord(body = {}) {
  const { type } = body;
  if (!['income', 'expense'].includes(type) || isBlank(body.category) || isBlank(body.amount) || isBlank(body.recordDate)) {
    return { errors: ['type, category, amount and recordDate are required'] };
  }
  const errors = [];
  const category = optionalText(body.category, LIMITS.category);
  if (category.invalid) errors.push(`category must be at most ${LIMITS.category} characters`);

  const amount = parseAmount(body.amount);
  if (amount == null) errors.push('amount must be an amount greater than 0 with at most 2 decimals');

  const recordDate = parseIsoDate(body.recordDate);
  if (!recordDate) errors.push('recordDate must be a valid date (YYYY-MM-DD)');

  const notes = optionalText(body.notes, LIMITS.notes);
  if (notes.invalid) errors.push(`notes must be at most ${LIMITS.notes} characters`);

  return result(errors, { type, category: category.value, amount, recordDate, notes: notes.value });
}

// One response shape for every validation failure.
function sendValidationError(res, errors) {
  return res.status(400).json({ error: errors.join('; '), errors });
}

module.exports = {
  MAX_AMOUNT,
  PAYMENT_METHODS,
  FEE_CATEGORIES,
  LIMITS,
  toPositiveInt,
  parseAmount,
  parseIsoDate,
  validateFeeType,
  validateFeeAssignment,
  validatePayment,
  validateFinanceRecord,
  sendValidationError,
};
