const db = require('../config/db');
const { validateFeeType, validateFeeAssignment, sendValidationError } = require('../utils/fees');

// ---- Fee types --------------------------------------------------------------
async function listFeeTypes(req, res) {
  const [rows] = await db.query('SELECT * FROM fee_types WHERE school_id = ? ORDER BY name', [req.schoolId]);
  res.json({ feeTypes: rows });
}

async function createFeeType(req, res) {
  const check = validateFeeType(req.body);
  if (check.errors) return sendValidationError(res, check.errors);
  const { name, category } = check.value;
  const [result] = await db.query(
    'INSERT INTO fee_types (school_id, name, category) VALUES (?, ?, ?)',
    [req.schoolId, name, category]
  );
  res.status(201).json({ id: result.insertId });
}

// Fee types are per school; a fee must never point at another school's type.
async function findFeeType(executor, schoolId, feeTypeId) {
  const [rows] = await executor.query('SELECT id FROM fee_types WHERE id = ? AND school_id = ?', [feeTypeId, schoolId]);
  return rows[0] || null;
}

// ---- Assign a fee (amount required) to a student --------------------------
async function assignStudentFee(req, res) {
  const check = validateFeeAssignment(req.body, { target: 'studentId' });
  if (check.errors) return sendValidationError(res, check.errors);
  const { studentId, feeTypeId, amountRequired, academicYear, dueDate } = check.value;

  const [student] = await db.query('SELECT id FROM students WHERE id = ? AND school_id = ?', [studentId, req.schoolId]);
  if (!student[0]) return res.status(404).json({ error: 'Student not found' });
  if (!(await findFeeType(db, req.schoolId, feeTypeId))) return res.status(404).json({ error: 'Fee type not found' });

  const [result] = await db.query(
    `INSERT INTO student_fees (school_id, student_id, fee_type_id, academic_year, amount_required, due_date)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [req.schoolId, studentId, feeTypeId, academicYear, amountRequired, dueDate]
  );
  res.status(201).json({ id: result.insertId });
}

// Bulk-assign the same fee to every active student in a class (common workflow: term tuition for a whole class).
// Students who already have this fee type for the same academic year and due date are skipped, so a repeated
// submit (double click, retry after a slow response) does not charge the whole class twice.
async function bulkAssignClassFee(req, res) {
  const check = validateFeeAssignment(req.body, { target: 'classId' });
  if (check.errors) return sendValidationError(res, check.errors);
  const { classId, feeTypeId, amountRequired, academicYear, dueDate } = check.value;

  const [cls] = await db.query('SELECT id FROM classes WHERE id = ? AND school_id = ?', [classId, req.schoolId]);
  if (!cls[0]) return res.status(404).json({ error: 'Class not found' });
  if (!(await findFeeType(db, req.schoolId, feeTypeId))) return res.status(404).json({ error: 'Fee type not found' });

  const [students] = await db.query(`SELECT id FROM students WHERE school_id = ? AND class_id = ? AND status = 'active'`, [req.schoolId, classId]);
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [existing] = await conn.query(
      `SELECT sf.student_id FROM student_fees sf
       JOIN students st ON st.id = sf.student_id
       WHERE sf.school_id = ? AND st.class_id = ? AND sf.fee_type_id = ?
         AND sf.academic_year IS NOT DISTINCT FROM ? AND sf.due_date IS NOT DISTINCT FROM ?`,
      [req.schoolId, classId, feeTypeId, academicYear, dueDate]
    );
    const alreadyAssigned = new Set(existing.map(r => Number(r.student_id)));
    let assigned = 0;
    for (const s of students) {
      if (alreadyAssigned.has(Number(s.id))) continue;
      await conn.query(
        `INSERT INTO student_fees (school_id, student_id, fee_type_id, academic_year, amount_required, due_date)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [req.schoolId, s.id, feeTypeId, academicYear, amountRequired, dueDate]
      );
      assigned++;
    }
    await conn.commit();
    res.json({ ok: true, assigned, skipped: students.length - assigned });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// ---- Outstanding balances ----------------------------------------------------
async function outstanding(req, res) {
  const { classId, sectionId } = req.query;
  const where = ['st.school_id = ?'];
  const params = [req.schoolId];
  if (classId) { where.push('st.class_id = ?'); params.push(classId); }
  if (sectionId) { where.push('st.section_id = ?'); params.push(sectionId); }

  const [rows] = await db.query(
    `SELECT st.id AS student_id, st.first_name, st.last_name, st.admission_no,
            c.name AS class_name, sec.name AS section_name,
            COALESCE(SUM(sf.amount_required), 0) AS required,
            COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.student_id = st.id AND p.school_id = st.school_id), 0) AS paid
     FROM students st
     LEFT JOIN classes c ON c.id = st.class_id
     LEFT JOIN sections sec ON sec.id = st.section_id
     LEFT JOIN student_fees sf ON sf.student_id = st.id AND sf.school_id = st.school_id
     WHERE ${where.join(' AND ')}
     GROUP BY st.id, c.name, sec.name
     HAVING COALESCE(SUM(sf.amount_required), 0) > COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.student_id = st.id AND p.school_id = st.school_id), 0)
     ORDER BY (COALESCE(SUM(sf.amount_required), 0) - COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.student_id = st.id AND p.school_id = st.school_id), 0)) DESC`,
    params
  );
  res.json({ students: rows.map(r => ({ ...r, outstanding: Number(r.required) - Number(r.paid) })) });
}

module.exports = { listFeeTypes, createFeeType, assignStudentFee, bulkAssignClassFee, outstanding };
