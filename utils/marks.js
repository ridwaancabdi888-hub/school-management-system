// Exam marks rules shared by the results controller: validating a marksheet
// submission before anything is written, and turning marks into grades.

const MAX_COMMENT_LENGTH = 255; // results.teacher_comment is VARCHAR(255)

function computeGrade(pct) {
  if (pct == null) return null;
  if (pct >= 90) return 'A+';
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B';
  if (pct >= 60) return 'C';
  if (pct >= 50) return 'D';
  if (pct >= 40) return 'E';
  return 'F';
}

// Grade for one subject. A subject whose marks were never entered has no
// grade (null) — it must not show up as an "F".
function subjectGrade(marksObtained, maxMarks) {
  if (marksObtained == null || marksObtained === '') return null;
  const max = Number(maxMarks);
  const marks = Number(marksObtained);
  if (!Number.isFinite(max) || max <= 0 || !Number.isFinite(marks)) return null;
  return computeGrade((marks / max) * 100);
}

function toPositiveInt(value) {
  if (typeof value === 'number') return Number.isInteger(value) && value > 0 ? value : null;
  if (typeof value === 'string' && /^\s*\d+\s*$/.test(value)) {
    const n = Number(value);
    return n > 0 ? n : null;
  }
  return null;
}

// Positive integer ids from a submission, for looking students up in one query.
function entryStudentIds(entries) {
  const ids = new Set();
  for (const entry of entries || []) {
    const id = entry && typeof entry === 'object' ? toPositiveInt(entry.studentId) : null;
    if (id) ids.add(id);
  }
  return [...ids];
}

// Blank marks clear a result; anything else must be a plain decimal number.
function parseMarks(value) {
  if (value == null) return { value: null };
  if (typeof value === 'number') return Number.isFinite(value) ? { value } : { invalid: true };
  if (typeof value !== 'string') return { invalid: true };
  const trimmed = value.trim();
  if (trimmed === '') return { value: null };
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return { invalid: true };
  return { value: Number(trimmed) };
}

// Validates a marksheet submission against the exam's own subjects.
//
// entries:      [{ studentId, examSubjectId, marks, comment }] from the client
// examSubjects: [{ id, max_marks, subject_name? }] belonging to this exam
// studentNames: optional Map(studentId -> display name) used in messages so
//               the user can tell which row to fix
//
// Returns { rows, errors }. Entries without ids are skipped (as before);
// every other problem is reported so the caller can reject the whole
// submission instead of saving a partial or out-of-range marksheet.
function validateMarkEntries(entries, examSubjects, studentNames = new Map()) {
  const subjectsById = new Map();
  for (const s of examSubjects || []) subjectsById.set(Number(s.id), s);

  const rows = [];
  const errors = [];

  (entries || []).forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') {
      errors.push({ index, message: 'Entry must be an object' });
      return;
    }
    if (entry.studentId == null || entry.studentId === '' || entry.examSubjectId == null || entry.examSubjectId === '') return;

    const studentId = toPositiveInt(entry.studentId);
    const examSubjectId = toPositiveInt(entry.examSubjectId);
    if (!studentId || !examSubjectId) {
      errors.push({ index, message: 'studentId and examSubjectId must be positive integers' });
      return;
    }

    const subject = subjectsById.get(examSubjectId);
    if (!subject) {
      errors.push({ index, studentId, examSubjectId, message: 'Subject does not belong to this exam' });
      return;
    }
    const subjectLabel = subject.subject_name || 'this subject';
    const studentName = studentNames.get(studentId);
    const label = studentName ? `${subjectLabel} (${studentName})` : subjectLabel;
    const maxMarks = Number(subject.max_marks);

    const parsed = parseMarks(entry.marks);
    if (parsed.invalid) {
      errors.push({ index, studentId, examSubjectId, message: `Marks for ${label} must be a number` });
      return;
    }
    if (parsed.value != null && parsed.value < 0) {
      errors.push({ index, studentId, examSubjectId, message: `Marks for ${label} cannot be negative` });
      return;
    }
    if (parsed.value != null && Number.isFinite(maxMarks) && parsed.value > maxMarks) {
      errors.push({ index, studentId, examSubjectId, message: `Marks for ${label} cannot be more than ${maxMarks}` });
      return;
    }

    let comment = null;
    if (entry.comment != null && entry.comment !== '') {
      if (typeof entry.comment !== 'string') {
        errors.push({ index, studentId, examSubjectId, message: 'Comment must be text' });
        return;
      }
      const trimmed = entry.comment.trim();
      if (trimmed.length > MAX_COMMENT_LENGTH) {
        errors.push({ index, studentId, examSubjectId, message: `Comment must be at most ${MAX_COMMENT_LENGTH} characters` });
        return;
      }
      comment = trimmed || null;
    }

    rows.push({ studentId, examSubjectId, marks: parsed.value, comment });
  });

  return { rows, errors };
}

module.exports = { computeGrade, subjectGrade, parseMarks, entryStudentIds, validateMarkEntries, MAX_COMMENT_LENGTH };
