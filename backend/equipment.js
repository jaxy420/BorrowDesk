const express = require('express');
const { randomBytes, randomUUID } = require('node:crypto');
const { mkdir, writeFile, unlink } = require('node:fs/promises');
const { join } = require('node:path');
const pool = require('./db');
const { authenticate, digest } = require('./auth');
const router = express.Router();

function requireRule(condition, status, message) {
  if (!condition) throw Object.assign(new Error(message), { status, publicMessage: message });
}

async function transaction(work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function membership(db, groupId, userId) {
  const [[group]] = await db.execute(
    'SELECT g.id, g.owner_id FROM groups g JOIN group_members m ON m.group_id = g.id WHERE g.id = ? AND g.deleted_at IS NULL AND m.user_id = ? AND m.left_at IS NULL',
    [groupId, userId],
  );
  requireRule(group, 404, 'Group not found.');
  return group;
}

async function lockGroup(db, groupId) {
  const [[group]] = await db.execute('SELECT id, owner_id FROM groups WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [groupId]);
  requireRule(group, 404, 'Group not found.');
}

function text(value, length) {
  return typeof value === 'string' ? value.trim().slice(0, length) : '';
}

const invitation = () => randomBytes(12).toString('hex');
router.use(authenticate);

router.get('/groups', async (request, response) => {
  const [groups] = await pool.execute(
    'SELECT g.id, g.name, g.description, g.owner_id, g.photo_path, u.display_name AS leader_name, (SELECT COUNT(*) FROM group_members active WHERE active.group_id = g.id AND active.left_at IS NULL) AS member_count FROM groups g JOIN users u ON u.id = g.owner_id JOIN group_members m ON m.group_id = g.id WHERE m.user_id = ? AND m.left_at IS NULL AND g.deleted_at IS NULL ORDER BY g.name',
    [request.user.id],
  );
  response.json(groups);
});

router.post('/groups', async (request, response) => {
  const name = text(request.body?.name, 100);
  requireRule(name, 400, 'Enter a group name.');
  const code = invitation();
  const id = await transaction(async (db) => {
    const [result] = await db.execute('INSERT INTO groups (owner_id, name, description, invite_code_hash) VALUES (?, ?, ?, ?)',
      [request.user.id, name, text(request.body.description, 5000), digest(code)]);
    await db.execute('INSERT INTO group_members (group_id, user_id) VALUES (?, ?)', [result.insertId, request.user.id]);
    return result.insertId;
  });
  response.status(201).json({ id, invite_code: code });
});

router.post('/groups/join', async (request, response) => {
  const code = text(request.body?.invite_code, 24);
  requireRule(/^[a-f0-9]{24}$/.test(code), 400, 'Enter a valid invitation code.');
  const id = await transaction(async (db) => {
    const [[group]] = await db.execute('SELECT id, owner_id, name FROM groups WHERE invite_code_hash = ? AND deleted_at IS NULL FOR UPDATE', [digest(code)]);
    requireRule(group, 404, 'Invitation not found.');
    const [[existingMember]] = await db.execute('SELECT left_at FROM group_members WHERE group_id = ? AND user_id = ?', [group.id, request.user.id]);
    await db.execute('INSERT INTO group_members (group_id, user_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE left_at = NULL',
      [group.id, request.user.id]);
    if (!existingMember || existingMember.left_at) {
      await groupNotice(db, group.owner_id, group.id, 'Member joined', request.user.display_name + ' joined ' + group.name + '.');
    }
    return group.id;
  });
  response.json({ id });
});

router.get('/groups/:groupId/members', async (request, response) => {
  await membership(pool, request.params.groupId, request.user.id);
  const [members] = await pool.execute(
    'SELECT u.id, u.display_name, m.joined_at, (SELECT COUNT(*) FROM items i WHERE i.group_id = m.group_id AND i.owner_id = u.id AND i.deleted_at IS NULL) AS posted_count FROM group_members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? AND m.left_at IS NULL ORDER BY u.display_name',
    [request.params.groupId],
  );
  response.json(members);
});

async function manageGroup(request, work) {
  const { groupId } = request.params;
  return transaction(async (db) => {
    await lockGroup(db, groupId);
    const group = await membership(db, groupId, request.user.id);
    requireRule(group.owner_id === request.user.id, 403, 'Only the group leader can perform this action.');
    return work(db, groupId);
  });
}

router.patch('/groups/:groupId', async (request, response) => {
  const name = text(request.body?.name, 100);
  requireRule(name, 400, 'Enter a group name.');
  await manageGroup(request, (db, groupId) =>
    db.execute('UPDATE groups SET name = ?, description = ? WHERE id = ?', [name, text(request.body.description, 5000), groupId]));
  response.sendStatus(204);
});

router.post('/groups/:groupId/invitations', async (request, response) => {
  const code = invitation();
  await manageGroup(request, (db, groupId) =>
    db.execute('UPDATE groups SET invite_code_hash = ? WHERE id = ?', [digest(code), groupId]));
  response.json({ invite_code: code });
});

router.patch('/groups/:groupId/leader', async (request, response) => {
  const nextLeader = request.body?.user_id;
  requireRule(Number.isSafeInteger(nextLeader) && nextLeader > 0 && nextLeader !== request.user.id, 400, 'Choose another active member.');
  await manageGroup(request, async (db, groupId) => {
    await membership(db, groupId, nextLeader);
    if (request.body?.leave === true) await endMembership(db, groupId, request.user.id);
    await db.execute('UPDATE groups SET owner_id = ?, invite_code_hash = ? WHERE id = ?', [nextLeader, digest(invitation()), groupId]);
    await groupNotice(db, nextLeader, groupId, 'Group leadership transferred', 'You are now the group leader.');
  });
  response.sendStatus(204);
});

async function groupHealth(db, groupId) {
  const [[loans]] = await db.execute(
    "SELECT COUNT(CASE WHEN status = 'pending' THEN 1 END) AS requests, COUNT(CASE WHEN status = 'approved' THEN 1 END) AS reservations, COUNT(CASE WHEN status = 'borrowed' THEN 1 END) AS loans, COUNT(CASE WHEN status = 'return_requested' THEN 1 END) AS returns FROM borrowings WHERE group_id = ? AND status IN ('pending','approved','borrowed','return_requested')",
    [groupId],
  );
  const [[incidents]] = await db.execute(
    'SELECT COUNT(*) AS incidents FROM loan_incidents i JOIN borrowings b ON b.id = i.borrowing_id WHERE b.group_id = ? AND i.resolved_at IS NULL',
    [groupId],
  );
  return { ...loans, ...incidents };
}

router.get('/groups/:groupId/health', async (request, response) => {
  response.json(await manageGroup(request, groupHealth));
});

router.delete('/groups/:groupId', async (request, response) => {
  await manageGroup(request, async (db, groupId) => {
    const health = await groupHealth(db, groupId);
    requireRule(!health.requests && !health.reservations && !health.loans && !health.returns, 409,
      'Resolve all requests, reservations and loans before deleting the group.');
    requireRule(!health.incidents, 409, 'Resolve equipment incidents before deleting the group.');
    await db.execute('UPDATE groups SET deleted_at = UTC_TIMESTAMP() WHERE id = ?', [groupId]);
    await db.execute('UPDATE group_members SET left_at = UTC_TIMESTAMP() WHERE group_id = ? AND left_at IS NULL', [groupId]);
  });
  response.sendStatus(204);
});

async function endMembership(db, groupId, userId) {
  const [[unresolved]] = await db.execute(
    "SELECT b.id FROM borrowings b JOIN items i ON i.id = b.item_id WHERE b.group_id = ? AND (i.owner_id = ? OR b.borrower_id = ?) AND b.status IN ('pending','approved','borrowed','return_requested') LIMIT 1",
    [groupId, userId, userId],
  );
  requireRule(!unresolved, 409, 'Resolve outstanding borrowing requests or loans first.');
  const [[incident]] = await db.execute('SELECT li.id FROM loan_incidents li JOIN borrowings b ON b.id = li.borrowing_id JOIN items i ON i.id = b.item_id WHERE b.group_id = ? AND (i.owner_id = ? OR b.borrower_id = ?) AND li.resolved_at IS NULL LIMIT 1', [groupId, userId, userId]);
  requireRule(!incident, 409, 'Resolve equipment incidents involving this member first.');
  await db.execute('UPDATE items SET deleted_at = UTC_TIMESTAMP() WHERE group_id = ? AND owner_id = ? AND deleted_at IS NULL', [groupId, userId]);
  await db.execute('UPDATE group_members SET left_at = UTC_TIMESTAMP() WHERE group_id = ? AND user_id = ?', [groupId, userId]);
}

router.delete('/groups/:groupId/members/:userId', async (request, response) => {
  const { groupId, userId } = request.params;
  await transaction(async (db) => {
    await lockGroup(db, groupId);
    const group = await membership(db, groupId, request.user.id);
    requireRule(Number(userId) === request.user.id || group.owner_id === request.user.id, 403, 'You cannot remove this member.');
    requireRule(Number(userId) !== group.owner_id, 409, 'Transfer leadership before leaving the group.');
    await membership(db, groupId, userId);
    await endMembership(db, groupId, userId);
    if (Number(userId) !== request.user.id) await groupNotice(db, userId, groupId, 'Group membership ended', 'The group leader removed your membership.');
    else await groupNotice(db, group.owner_id, groupId, 'Member left', request.user.display_name + ' left the group.');
  });
  response.sendStatus(204);
});

router.patch('/groups/:groupId/items/:itemId/moderation', async (request, response) => {
  const action = request.body?.action;
  requireRule(['restrict', 'restore', 'remove'].includes(action), 400, 'Choose a moderation action.');
  await manageGroup(request, async (db, groupId) => {
    const item = await findItem(db, groupId, request.params.itemId);
    if (action === 'remove') {
      const [[active]] = await db.execute(
        "SELECT id FROM borrowings WHERE item_id = ? AND status IN ('pending','approved','borrowed','return_requested') LIMIT 1",
        [item.id],
      );
      requireRule(!active && !['reserved','borrowed'].includes(item.status), 409, 'Resolve outstanding requests or loans before removing this listing.');
      await requireResolvedIncidents(db, item.id);
      await db.execute('UPDATE items SET deleted_at = UTC_TIMESTAMP() WHERE id = ?', [item.id]);
    } else {
      await db.execute('UPDATE items SET restricted_at = IF(?, UTC_TIMESTAMP(), NULL) WHERE id = ?', [action === 'restrict', item.id]);
    }
  });
  response.sendStatus(204);
});

router.get('/items/mine', async (request, response) => {
  const [items] = await pool.execute('SELECT i.id, i.group_id, i.owner_id, i.name, i.category, i.description, i.brand, i.status, i.restricted_at, g.name AS group_name FROM items i JOIN groups g ON g.id = i.group_id WHERE i.owner_id = ? AND i.deleted_at IS NULL AND g.deleted_at IS NULL ORDER BY i.name', [request.user.id]);
  response.json(items);
});

router.get('/groups/:groupId/items', async (request, response) => {
  const { groupId } = request.params;
  const group = await membership(pool, groupId, request.user.id);
  await expireReservations(request.user.id, groupId);
  const pattern = '%' + text(request.query.search, 120) + '%';
  const category = text(request.query.category, 80);
  const status = text(request.query.status, 20);
  const [items] = await pool.execute(
    "SELECT i.*, u.display_name AS owner_name FROM items i JOIN users u ON u.id = i.owner_id WHERE i.group_id = ? AND i.deleted_at IS NULL AND (i.restricted_at IS NULL OR i.owner_id = ? OR ? = 1) AND (i.name LIKE ? OR i.description LIKE ? OR i.category LIKE ? OR i.brand LIKE ? OR u.display_name LIKE ?) AND (? = '' OR i.category = ?) AND (? = '' OR i.status = ?) ORDER BY i.name",
    [groupId, request.user.id, Number(group.owner_id === request.user.id), pattern, pattern, pattern, pattern, pattern, category, category, status, status],
  );
  response.json(items.map(({ qr_code, ...item }) => item));
});

async function findItem(database, groupId, itemId) {
  const [[item]] = await database.execute("SELECT i.*, (SELECT display_name FROM users WHERE id = i.owner_id) AS owner_name, EXISTS(SELECT 1 FROM borrowings b WHERE b.item_id = i.id AND b.status IN ('pending','approved','borrowed','return_requested')) AS has_open_loans FROM items i WHERE group_id = ? AND id = ? AND deleted_at IS NULL", [groupId, itemId]);
  requireRule(item, 404, 'Equipment not found.');
  delete item.qr_code;
  return item;
}

async function requireResolvedIncidents(db, itemId) {
  const [[incident]] = await db.execute('SELECT li.id FROM loan_incidents li JOIN borrowings b ON b.id = li.borrowing_id WHERE b.item_id = ? AND li.resolved_at IS NULL LIMIT 1', [itemId]);
  requireRule(!incident, 409, 'Resolve this equipment incident first.');
}

function itemFields(body = {}) {
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  requireRule(description.length <= 5000 && (!description || description.split(/\s+/).length <= 100), 400, 'Use up to 100 words and 5,000 characters for the description.');
  const fields = [text(body.name, 120), text(body.category, 80), text(body.description, 5000), text(body.current_condition, 5000)];
  requireRule(fields[0] && fields[1] && fields[3], 400, 'Enter the name, category and condition.');
  const maxHours = body.max_hours === null || body.max_hours === undefined || body.max_hours === '' ? null : Number(body.max_hours);
  requireRule(maxHours === null || Number.isInteger(maxHours) && maxHours >= 1 && maxHours <= 8760, 400, 'Maximum borrowing time must be 1 to 8,760 hours.');
  return [...fields, text(body.brand, 120), maxHours, text(body.pickup_instructions, 500),
    text(body.lending_restrictions, 500), text(body.unavailable_reason, 120)];
}

router.get('/groups/:groupId/items/:itemId', async (request, response) => {
  const { groupId, itemId } = request.params;
  await membership(pool, groupId, request.user.id);
  await expireReservations(request.user.id, groupId);
  const item = await findItem(pool, groupId, itemId);
  const [[access]] = await pool.execute('SELECT owner_id FROM groups WHERE id = ?', [groupId]);
  requireRule(!item.restricted_at || item.owner_id === request.user.id || access.owner_id === request.user.id, 404, 'Equipment not found.');
  const [[active]] = await pool.execute("SELECT id, status FROM borrowings WHERE item_id = ? AND borrower_id = ? AND status IN ('pending','approved','borrowed','return_requested') ORDER BY id DESC LIMIT 1", [itemId, request.user.id]);
  response.json({ ...item, my_loan: active || null });
});

router.post('/groups/:groupId/items', async (request, response) => {
  const { groupId } = request.params;
  const fields = itemFields(request.body);
  const result = await transaction(async (db) => {
    await lockGroup(db, groupId);
    await membership(db, groupId, request.user.id);
    const [item] = await db.execute('INSERT INTO items (group_id, owner_id, name, category, description, current_condition, brand, max_hours, pickup_instructions, lending_restrictions, unavailable_reason, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [groupId, request.user.id, ...fields, request.body.status === 'unavailable' ? 'unavailable' : 'available']);
    return { id: item.insertId };
  });
  response.status(201).json(result);
});

router.put('/groups/:groupId/items/:itemId', async (request, response) => {
  const { groupId, itemId } = request.params;
  const fields = itemFields(request.body);
  await transaction(async (db) => {
    await lockGroup(db, groupId);
    await membership(db, groupId, request.user.id);
    const item = await findItem(db, groupId, itemId);
    requireRule(item.owner_id === request.user.id, 403, 'Only the equipment owner can edit this item.');
    const status = request.body.status ?? item.status;
    requireRule(status === item.status || ['available', 'unavailable'].includes(status) && ['available', 'unavailable'].includes(item.status),
      409, 'Availability cannot be changed while reserved or borrowed.');
    if (status === 'available' && item.status !== 'available') await requireResolvedIncidents(db, itemId);
    await db.execute('UPDATE items SET name = ?, category = ?, description = ?, current_condition = ?, brand = ?, max_hours = ?, pickup_instructions = ?, lending_restrictions = ?, unavailable_reason = ?, status = ? WHERE id = ?', [...fields, status, itemId]);
  });
  response.sendStatus(204);
});

router.delete('/groups/:groupId/items/:itemId', async (request, response) => {
  const { groupId, itemId } = request.params;
  await transaction(async (db) => {
    await lockGroup(db, groupId);
    const group = await membership(db, groupId, request.user.id);
    const item = await findItem(db, groupId, itemId);
    requireRule(item.owner_id === request.user.id, 403, 'Only the equipment owner can delete this item.');
    const [[unresolved]] = await db.execute("SELECT id FROM borrowings WHERE item_id = ? AND status IN ('pending','approved','borrowed','return_requested') LIMIT 1", [itemId]);
    requireRule(!unresolved && !['reserved','borrowed'].includes(item.status), 409, 'Resolve outstanding requests or loans before removing this item.');
    await requireResolvedIncidents(db, itemId);
    await db.execute('UPDATE items SET deleted_at = UTC_TIMESTAMP() WHERE id = ?', [itemId]);
  });
  response.sendStatus(204);
});

router.post('/groups/:groupId/items/:itemId/borrowings', async (request, response) => {
  const { groupId, itemId } = request.params;
  const purpose = text(request.body?.purpose, 5000);
  const start = new Date(request.body?.requested_start_at);
  const due = new Date(request.body?.due_at);
  requireRule(purpose && start.getUTCFullYear() >= 1000 && due.getUTCFullYear() <= 9999 && due > start && due > new Date(), 400, 'Enter a purpose and valid dates.');
  const id = await transaction(async (db) => {
    await lockGroup(db, groupId);
    await membership(db, groupId, request.user.id);
    const item = await findItem(db, groupId, itemId);
    requireRule(item.owner_id !== request.user.id, 403, 'You cannot borrow your own equipment.');
    requireRule(item.status === 'available' && !item.restricted_at, 409, 'Equipment is unavailable.');
    validateDuration(item.max_hours, start, due);
    const [[existing]] = await db.execute(
      "SELECT id FROM borrowings WHERE item_id = ? AND borrower_id = ? AND status IN ('pending','approved','borrowed','return_requested') LIMIT 1",
      [itemId, request.user.id],
    );
    requireRule(!existing, 409, 'You already have an open request or loan for this item.');
    const [result] = await db.execute('INSERT INTO borrowings (group_id, item_id, borrower_id, purpose, requested_start_at, due_at, borrower_message) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [groupId, itemId, request.user.id, purpose, start, due, text(request.body?.message, 500)]);
    await logLoan(db, result.insertId, request.user.id, 'requested', purpose, item.owner_id);
    return result.insertId;
  });
  response.status(201).json({ id });
});

router.get('/borrowings', async (request, response) => {
  await expireReservations(request.user.id);
  const id = request.user.id;
  const [rows] = await pool.execute(
    "SELECT b.*, i.name AS item_name, i.owner_id, owner.display_name AS owner_name, borrower.display_name AS borrower_name, g.name AS group_name, i.pickup_instructions, i.max_hours, i.description AS item_description, i.current_condition, i.photo_path AS item_photo, EXISTS(SELECT 1 FROM loan_proposals p WHERE p.borrowing_id = b.id AND p.status = 'pending') AS has_pending_proposal, b.status IN ('borrowed','return_requested') AND b.due_at < UTC_TIMESTAMP() AS overdue, EXISTS (SELECT 1 FROM loan_checkins c WHERE c.borrowing_id = b.id AND c.status = 'pending') AS awaiting_checkin, EXISTS (SELECT 1 FROM loan_incidents c WHERE c.borrowing_id = b.id AND c.resolved_at IS NULL) AS unresolved_issue, h.description AS handover_description, h.photo_path IS NOT NULL AS handover_photo, h.audio_path IS NOT NULL AS handover_audio, r.description AS return_description, r.photo_path IS NOT NULL AS return_photo, r.audio_path IS NOT NULL AS return_audio FROM borrowings b JOIN items i ON i.id = b.item_id JOIN users borrower ON borrower.id = b.borrower_id JOIN users owner ON owner.id = i.owner_id JOIN groups g ON g.id = b.group_id LEFT JOIN condition_reports h ON h.borrowing_id = b.id AND h.stage = 'handover' LEFT JOIN condition_reports r ON r.borrowing_id = b.id AND r.stage = 'return' WHERE (b.borrower_id = ? OR i.owner_id = ?) ORDER BY b.id DESC",
    [id, id],
  );
  response.json(rows);
});

const transitions = {
  approve: { from: ['pending'], to: 'approved', role: 'owner', item: 'reserved' },
  reject: { from: ['pending'], to: 'rejected', role: 'owner' },
  cancel: { from: ['pending', 'approved'], to: 'cancelled', role: 'borrower' },
  handover: { from: ['approved'], to: 'borrowed', role: 'owner', item: 'borrowed' },
  return: { from: ['borrowed'], to: 'return_requested', role: 'borrower' },
  complete: { from: ['return_requested'], to: 'completed', role: 'owner', item: 'available' },
};

router.post('/groups/:groupId/borrowings/:id/:action', async (request, response) => {
  const { groupId, id, action } = request.params;
  const transition = Object.hasOwn(transitions, action) && transitions[action];
  requireRule(transition, 404, 'Unknown borrowing action.');
  await transaction(async (db) => {
    await lockGroup(db, groupId);
    await membership(db, groupId, request.user.id);
    const [[loan]] = await db.execute('SELECT b.*, i.owner_id, i.status AS item_status, i.name AS item_name, i.restricted_at FROM borrowings b JOIN items i ON i.id = b.item_id WHERE b.id = ? AND b.group_id = ?', [id, groupId]);
    requireRule(loan, 404, 'Borrowing not found.');
    requireRule(request.user.id === (transition.role === 'owner' ? loan.owner_id : loan.borrower_id), 403, 'You cannot perform this action.');
    requireRule(transition.from.includes(loan.status), 409, 'This action is unavailable in the current state.');
    if (action === 'approve' || action === 'handover') await ensureNoPendingAlternative(db, id);
    if (action === 'approve') requireRule(loan.item_status === 'available' && !loan.restricted_at && new Date(loan.due_at) > new Date(), 409, 'Item or request is no longer available.');
    if (action === 'handover') requireRule(Math.min(+new Date(loan.due_at), +new Date(loan.requested_start_at) + 7200000) > Date.now(), 409, 'The reservation expired.');
    const description = text(request.body?.description, 5000);
    const condition = text(request.body?.condition, 80);
    const reportText = [condition, description].filter(Boolean).join(': ');
    if (action === 'complete' || (action === 'handover' && reportText)) {
      const stage = action === 'complete' ? 'return' : 'handover';
      const [[report]] = await db.execute('SELECT id FROM condition_reports WHERE borrowing_id = ? AND stage = ?', [id, stage]);
      requireRule(reportText || report, 400, 'Record the returned condition.');
      if (reportText) await db.execute(
        'INSERT INTO condition_reports (borrowing_id, author_id, stage, description) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE description = VALUES(description)',
        [id, request.user.id, stage, reportText],
      );
    }
    await db.execute('UPDATE borrowings SET status = ?, handed_over_at = IF(? = "borrowed", UTC_TIMESTAMP(), handed_over_at), completed_at = IF(? = "completed", UTC_TIMESTAMP(), completed_at), approved_at = IF(? = "approved", UTC_TIMESTAMP(), approved_at), return_requested_at = IF(? = "return_requested", UTC_TIMESTAMP(), return_requested_at) WHERE id = ?',
      [transition.to, transition.to, transition.to, transition.to, transition.to, id]);
    await logLoan(db, id, request.user.id, transition.to, action === 'reject' ? text(request.body?.reason, 500) : null,
      transition.role === 'owner' ? loan.borrower_id : loan.owner_id);
    if (action === 'complete' && +new Date(loan.due_at) <= Date.now()) {
      const deadline = new Date(loan.due_at);
      await db.execute('INSERT IGNORE INTO loan_events (borrowing_id, event_type, created_at, deadline_key) VALUES (?, ?, ?, ?)', [id, 'deadline', deadline, 'deadline:' + id + ':' + +deadline]);
    }
    if (action === 'complete') await db.execute("UPDATE loan_checkins SET status = 'cancelled' WHERE borrowing_id = ? AND status = 'pending'", [id]);
    if (['approve','handover','complete'].includes(action)) await notify(db, request.user.id, id, action + ':' + id, loanLabels[transition.to], loan.item_name || 'Equipment #' + loan.item_id);
    if (action === 'complete' || action === 'cancel' || action === 'reject' || action === 'return') {
      await db.execute("UPDATE loan_proposals SET status = 'closed', decided_at = UTC_TIMESTAMP() WHERE borrowing_id = ? AND status = 'pending'", [id]);
    }
    const [[incident]] = action === 'complete'
      ? await db.execute("SELECT id FROM loan_incidents WHERE borrowing_id = ? AND resolved_at IS NULL LIMIT 1", [id])
      : [[]];
    const itemStatus = action === 'complete' && (request.body?.unavailable === true || incident) ? 'unavailable' : transition.item || (action === 'cancel' && loan.status === 'approved' ? 'available' : null);
    if (itemStatus) await db.execute('UPDATE items SET status = ?, current_condition = COALESCE(?, current_condition) WHERE id = ?',
      [itemStatus, reportText && ['handover', 'complete'].includes(action) ? reportText : null, loan.item_id]);
  });
  response.sendStatus(204);
});

const uploadDirectory = join(__dirname, 'uploads');
const photoTypes = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const audioTypes = { 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' };
const rawMedia = express.raw({ type: ['image/*', 'audio/*'], limit: '10mb' });

async function storeMedia(request, types, update) {
  const contentType = request.get('content-type')?.split(';')[0];
  const extension = contentType && Object.hasOwn(types, contentType) && types[contentType];
  requireRule(extension && Buffer.isBuffer(request.body) && request.body.length > 0, 400, 'Choose a supported media file under 10 MB.');
  const filename = randomUUID() + '.' + extension;
  await mkdir(uploadDirectory, { recursive: true });
  await writeFile(join(uploadDirectory, filename), request.body, { flag: 'wx' });
  try {
    await update(filename);
  } catch (error) {
    await unlink(join(uploadDirectory, filename)).catch(() => {});
    throw error;
  }
}

function sendMedia(response, filename) {
  requireRule(filename && /^[a-f0-9-]+\.(jpg|png|webp|webm|m4a|ogg)$/.test(filename), 404, 'Media not found.');
  response.set('X-Content-Type-Options', 'nosniff');
  response.sendFile(filename, { root: uploadDirectory });
}

router.put('/groups/:groupId/photo', rawMedia, async (request, response) => {
  await storeMedia(request, photoTypes, (filename) =>
    manageGroup(request, (db, groupId) => db.execute('UPDATE groups SET photo_path = ? WHERE id = ?', [filename, groupId])));
  response.sendStatus(204);
});

router.get('/groups/:groupId/photo', async (request, response) => {
  await membership(pool, request.params.groupId, request.user.id);
  const [[group]] = await pool.execute('SELECT photo_path FROM groups WHERE id = ?', [request.params.groupId]);
  sendMedia(response, group?.photo_path);
});

router.put('/profile/photo', rawMedia, async (request, response) => {
  await storeMedia(request, photoTypes, (filename) =>
    pool.execute('UPDATE users SET profile_photo_path = ? WHERE id = ?', [filename, request.user.id]));
  response.sendStatus(204);
});

router.get('/profile/photo', (request, response) => sendMedia(response, request.user.profile_photo_path));

router.get('/users/:id/avatar', async (request, response) => {
  const viewer = request.user.id;
  const id = Number(request.params.id);
  requireRule(Number.isSafeInteger(id) && id > 0, 404, 'Photo not found.');
  const [[user]] = await pool.execute(
    "SELECT u.profile_photo_path FROM users u WHERE u.id = ? AND (u.id = ? OR EXISTS (SELECT 1 FROM group_members target JOIN group_members viewer ON viewer.group_id = target.group_id JOIN groups g ON g.id = target.group_id WHERE target.user_id = u.id AND viewer.user_id = ? AND target.left_at IS NULL AND viewer.left_at IS NULL AND g.deleted_at IS NULL) OR EXISTS (SELECT 1 FROM borrowings b JOIN items i ON i.id = b.item_id WHERE (i.owner_id = u.id AND b.borrower_id = ?) OR (b.borrower_id = u.id AND i.owner_id = ?)))",
    [id, viewer, viewer, viewer, viewer],
  );
  sendMedia(response, user?.profile_photo_path);
});

router.put('/groups/:groupId/items/:itemId/photo', rawMedia, async (request, response) => {
  const { groupId, itemId } = request.params;
  await storeMedia(request, photoTypes, (filename) => transaction(async (db) => {
    await lockGroup(db, groupId);
    await membership(db, groupId, request.user.id);
    const item = await findItem(db, groupId, itemId);
    requireRule(item.owner_id === request.user.id, 403, 'Only the equipment owner can change the photo.');
    await db.execute('UPDATE items SET photo_path = ? WHERE id = ?', [filename, itemId]);
  }));
  response.sendStatus(204);
});

router.get('/groups/:groupId/items/:itemId/photo', async (request, response) => {
  const { groupId, itemId } = request.params;
  const group = await membership(pool, groupId, request.user.id);
  const item = await findItem(pool, groupId, itemId);
  requireRule(!item.restricted_at || item.owner_id === request.user.id || group.owner_id === request.user.id, 404, 'Equipment not found.');
  sendMedia(response, item.photo_path);
});

async function findLoan(db, id) {
  const [[loan]] = await db.execute('SELECT b.*, i.owner_id FROM borrowings b JOIN items i ON i.id = b.item_id WHERE b.id = ?', [id]);
  requireRule(loan, 404, 'Borrowing not found.');
  return loan;
}

router.put('/borrowings/:id/reports/:stage/:kind', rawMedia, async (request, response) => {
  const { id, stage, kind } = request.params;
  requireRule(['handover', 'return'].includes(stage) && ['photo', 'audio'].includes(kind), 404, 'Unknown report type.');
  const loan = await findLoan(pool, id);
  await storeMedia(request, kind === 'photo' ? photoTypes : audioTypes, (filename) => transaction(async (db) => {
    await lockGroup(db, loan.group_id);
    const current = await findLoan(db, id);
    await membership(db, current.group_id, request.user.id);
    requireRule(current.owner_id === request.user.id, 403, 'Only the equipment owner can record its condition.');
    requireRule(current.status === (stage === 'handover' ? 'approved' : 'return_requested'), 409, 'This report stage is closed.');
    const column = kind === 'photo' ? 'photo_path' : 'audio_path';
    await db.execute('INSERT INTO condition_reports (borrowing_id, author_id, stage, ' + column + ') VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE ' + column + ' = VALUES(' + column + ')',
      [id, request.user.id, stage, filename]);
  }));
  response.sendStatus(204);
});

router.get('/borrowings/:id/reports/:stage/:kind', async (request, response) => {
  const { id, stage, kind } = request.params;
  const loan = await findLoan(pool, id);
  requireRule(loan.owner_id === request.user.id || loan.borrower_id === request.user.id, 404, 'Borrowing not found.');
  requireRule(['photo', 'audio'].includes(kind), 404, 'Unknown report type.');
  const [[report]] = await pool.execute('SELECT photo_path, audio_path FROM condition_reports WHERE borrowing_id = ? AND stage = ?', [id, stage]);
  sendMedia(response, kind === 'photo' ? report?.photo_path : report?.audio_path);
});

const loanLabels = {
  requested: 'Borrowing request', approved: 'Request approved', rejected: 'Request declined',
  cancelled: 'Reservation cancelled', expired: 'Reservation expired', borrowed: 'Equipment handed over',
  return_requested: 'Return requested', completed: 'Return confirmed', reminder: 'Return reminder',
  extension: 'Extension requested', early_return: 'Early return requested', alternate_pickup: 'Alternative dates proposed',
  proposal_accepted: 'Schedule change accepted', proposal_declined: 'Schedule change declined',
  checkin_requested: 'Item update requested', checkin_responded: 'Borrower sent an item update', checkin_cancelled: 'Item update cancelled',
  incident: 'Equipment incident reported', incident_resolved: 'Equipment incident resolved',
};

async function groupNotice(db, userId, groupId, title, message) {
  await db.execute('INSERT INTO notifications (user_id, group_id, dedupe_key, title, message) VALUES (?, ?, ?, ?, ?)',
    [userId, groupId, 'group:' + randomUUID(), title, message]);
}

async function notify(db, userId, loanId, key, title, message) {
  await db.execute('INSERT IGNORE INTO notifications (user_id, borrowing_id, dedupe_key, title, message) VALUES (?, ?, ?, ?, ?)',
    [userId, loanId, key, title, message.slice(0, 500)]);
}

async function logLoan(db, loanId, actor, type, note, recipient) {
  const [event] = await db.execute('INSERT INTO loan_events (borrowing_id, actor_id, event_type, note) VALUES (?, ?, ?, ?)',
    [loanId, actor, type, text(note, 500) || null]);
  const [[context]] = await db.execute('SELECT i.name, u.display_name FROM borrowings b JOIN items i ON i.id = b.item_id JOIN users u ON u.id = ? WHERE b.id = ?', [actor, loanId]);
  const message = context.name + ' � ' + context.display_name + (note ? ' � ' + note : '');
  await notify(db, recipient, loanId, 'event:' + event.insertId, loanLabels[type], message);
  return event.insertId;
}

function validateDuration(maxHours, start, due) {
  requireRule(Number.isFinite(+start) && Number.isFinite(+due) && due > start, 400, 'Return must be after pickup.');
  requireRule(!maxHours || due - start <= maxHours * 3600000, 400, 'Choose a borrowing period of up to ' + maxHours + ' hours.');
}

async function ensureNoPendingAlternative(db, id) {
  const [[proposal]] = await db.execute("SELECT id FROM loan_proposals WHERE borrowing_id = ? AND kind = 'alternate_pickup' AND status = 'pending'", [id]);
  requireRule(!proposal, 409, 'Wait for the borrower to respond to the alternative dates.');
}

async function expireReservations(userId, groupId = null) {
  const [rows] = await pool.execute(
    "SELECT b.id, b.group_id FROM borrowings b JOIN items i ON i.id = b.item_id WHERE b.status = 'approved' AND (b.borrower_id = ? OR i.owner_id = ? OR b.group_id = ?) AND LEAST(b.due_at, b.requested_start_at + INTERVAL 2 HOUR) <= UTC_TIMESTAMP() LIMIT 50", [userId, userId, groupId],
  );
  for (const row of rows) {
    await transaction(async db => {
      await lockGroup(db, row.group_id);
      const [[loan]] = await db.execute(
        "SELECT b.id, b.item_id, b.borrower_id, i.owner_id FROM borrowings b JOIN items i ON i.id = b.item_id WHERE b.id = ? AND b.status = 'approved' AND LEAST(b.due_at, b.requested_start_at + INTERVAL 2 HOUR) <= UTC_TIMESTAMP()",
        [row.id],
      );
      if (!loan) return;
      await db.execute("UPDATE borrowings SET status = 'cancelled' WHERE id = ?", [loan.id]);
      await db.execute("UPDATE items SET status = 'available' WHERE id = ? AND status = 'reserved'", [loan.item_id]);
      const event = await logLoan(db, loan.id, loan.owner_id, 'expired', 'Pickup window ended.', loan.borrower_id);
      await notify(db, loan.owner_id, loan.id, 'event:' + event, 'Reservation expired', 'Pickup window ended.');
    });
  }
}

async function loanFor(db, id, userId) {
  const [[loan]] = await db.execute(
    'SELECT b.*, i.owner_id, i.name AS item_name, i.max_hours, i.status AS item_status, i.restricted_at FROM borrowings b JOIN items i ON i.id = b.item_id WHERE b.id = ? AND (b.borrower_id = ? OR i.owner_id = ?)',
    [id, userId, userId],
  );
  requireRule(loan, 404, 'Borrowing not found.');
  return loan;
}

async function changeLoanTransaction(request, work) {
  const initial = await loanFor(pool, request.params.id, request.user.id);
  return transaction(async db => {
    await lockGroup(db, initial.group_id);
    const loan = await loanFor(db, initial.id, request.user.id);
    return work(db, loan);
  });
}

async function scheduledNotices(userId = null) {
  if (userId) await expireReservations(userId);
  const [loans] = await pool.execute(
    "SELECT b.id, b.status, b.requested_start_at, b.due_at, b.borrower_id, i.owner_id, i.name FROM borrowings b JOIN items i ON i.id = b.item_id WHERE b.status IN ('approved','borrowed','return_requested') AND (? IS NULL OR b.borrower_id = ? OR i.owner_id = ?)",
    [userId, userId, userId],
  );
  for (const loan of loans) {
    const pickup = loan.status === 'approved';
    const deadline = new Date(pickup ? loan.requested_start_at : loan.due_at);
    const hours = (+deadline - Date.now()) / 3600000;
    if (hours <= 0 && !pickup) {
      const key = 'deadline:' + loan.id + ':' + +deadline;
      await pool.execute('INSERT IGNORE INTO loan_events (borrowing_id, event_type, created_at, deadline_key) VALUES (?, ?, ?, ?)', [loan.id, 'deadline', deadline, key]);
      for (const participant of [loan.borrower_id, loan.owner_id]) {
        await notify(pool, participant, loan.id, 'overdue:' + loan.id + ':' + +deadline, 'Return deadline reached', loan.name + ' is overdue.');
      }
    } else if (hours > 0 && hours <= (pickup ? 1 : 24)) {
      for (const participant of [loan.borrower_id, loan.owner_id]) {
        await notify(pool, participant, loan.id, (pickup ? 'pickup:' : 'due:') + loan.id + ':' + +deadline,
          pickup ? 'Upcoming pickup' : 'Equipment due soon', loan.name + (pickup ? ' is ready for pickup soon.' : ' is due within 24 hours.'));
      }
    }
  }
}

setInterval(() => {
  void scheduledNotices().catch(error => console.error('Deadline notifications:', error.code || error.name));
}, 60000).unref();

function excludedNoticeLoans(request) {
  const ids = request.body?.excluded;
  return Array.isArray(ids) ? ids.filter(id => Number.isSafeInteger(id) && id > 0).join(',') : '';
}

async function listNotifications(request, response) {
  await scheduledNotices(request.user.id);
  const params = [request.user.id, excludedNoticeLoans(request)];
  const [entries] = await pool.execute('SELECT n.*, i.name AS item_name FROM notifications n LEFT JOIN borrowings b ON b.id = n.borrowing_id LEFT JOIN items i ON i.id = b.item_id WHERE n.user_id = ? AND (n.borrowing_id IS NULL OR FIND_IN_SET(n.borrowing_id, ?) = 0) ORDER BY n.id DESC LIMIT 100', params);
  const [[count]] = await pool.execute('SELECT COUNT(*) AS unread FROM notifications WHERE user_id = ? AND read_at IS NULL AND (borrowing_id IS NULL OR FIND_IN_SET(borrowing_id, ?) = 0)', params);
  response.json({ entries, unread: Number(count.unread) });
}

router.get('/notifications', listNotifications);
router.post('/notifications/view', listNotifications);

router.patch('/notifications/read', async (request, response) => {
  await pool.execute('UPDATE notifications SET read_at = UTC_TIMESTAMP() WHERE user_id = ? AND read_at IS NULL AND (borrowing_id IS NULL OR FIND_IN_SET(borrowing_id, ?) = 0)', [request.user.id, excludedNoticeLoans(request)]);
  response.sendStatus(204);
});

router.patch('/notifications/:id/read', async (request, response) => {
  await pool.execute('UPDATE notifications SET read_at = UTC_TIMESTAMP() WHERE id = ? AND user_id = ? AND read_at IS NULL', [request.params.id, request.user.id]);
  response.sendStatus(204);
});

router.get('/borrowings/:id/details', async (request, response) => {
  const loan = await loanFor(pool, request.params.id, request.user.id);
  const [events] = await pool.execute('SELECT e.id, e.event_type, e.note, e.created_at, u.display_name FROM loan_events e LEFT JOIN users u ON u.id = e.actor_id WHERE e.borrowing_id = ? ORDER BY e.created_at, e.id', [loan.id]);
  const [proposals] = await pool.execute('SELECT * FROM loan_proposals WHERE borrowing_id = ? ORDER BY id DESC', [loan.id]);
  const [incidents] = await pool.execute('SELECT id, reporter_id, kind, description, created_at, resolved_at, resolution, photo_path IS NOT NULL AS has_photo, audio_path IS NOT NULL AS has_audio FROM loan_incidents WHERE borrowing_id = ? ORDER BY id DESC', [loan.id]);
  let phone = null;
  if (request.user.id === loan.owner_id && ['borrowed','return_requested'].includes(loan.status) && +new Date(loan.due_at) < Date.now()) {
    const [[contact]] = await pool.execute('SELECT phone FROM users WHERE id = ? AND share_phone = TRUE', [loan.borrower_id]);
    phone = contact?.phone || null;
  }
  const [checkins] = await pool.execute(
    'SELECT id, status, sent_at, responded_at, condition_update, explanation, estimated_return, IF(status = "responded", photo_path IS NOT NULL, 0) AS has_photo, IF(status = "responded", audio_path IS NOT NULL, 0) AS has_audio FROM loan_checkins WHERE borrowing_id = ? ORDER BY id DESC', [loan.id]);
  response.json({ events, proposals, incidents, phone, checkins });
});

router.get('/borrowings/:id/item-photo', async (request, response) => {
  const loan = await loanFor(pool, request.params.id, request.user.id);
  const [[item]] = await pool.execute('SELECT photo_path FROM items WHERE id = ?', [loan.item_id]);
  sendMedia(response, item.photo_path);
});

router.post('/borrowings/:id/reminder', async (request, response) => {
  await changeLoanTransaction(request, async (db, loan) => {
    requireRule(request.user.id === loan.owner_id && loan.status === 'borrowed', 403, 'Only the lender can send a reminder for an active loan.');
    const [[recent]] = await db.execute("SELECT id FROM loan_events WHERE borrowing_id = ? AND event_type = 'reminder' AND created_at > UTC_TIMESTAMP() - INTERVAL 1 HOUR LIMIT 1", [loan.id]);
    requireRule(!recent, 429, 'A reminder was already sent in the last hour.');
    const deadline = new Date(loan.due_at).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
    await logLoan(db, loan.id, request.user.id, 'reminder', 'Agreed return deadline: ' + deadline, loan.borrower_id);
  });
  response.sendStatus(204);
});

router.post('/borrowings/:id/proposals', async (request, response) => {
  const { kind } = request.body || {};
  const reason = text(request.body?.reason, 500);
  const due = new Date(request.body?.due);
  requireRule(reason && due > new Date(), 400, 'Enter a reason and future return date.');
  await changeLoanTransaction(request, async (db, loan) => {
    const owner = request.user.id === loan.owner_id;
    const valid = kind === 'extension' ? !owner && loan.status === 'borrowed' && due > new Date(loan.due_at) :
      kind === 'early_return' ? owner && loan.status === 'borrowed' && due < new Date(loan.due_at) :
      kind === 'alternate_pickup' && owner && loan.status === 'pending';
    requireRule(valid, 409, 'This schedule change does not fit the current loan.');
    const start = kind === 'alternate_pickup' ? new Date(request.body?.start) : new Date(loan.requested_start_at);
    if (kind === 'alternate_pickup') requireRule(start > new Date(), 400, 'Choose a future pickup time.');
    validateDuration(loan.max_hours, start, due);
    const [[pending]] = await db.execute("SELECT id FROM loan_proposals WHERE borrowing_id = ? AND status = 'pending' LIMIT 1", [loan.id]);
    requireRule(!pending, 409, 'Resolve the open schedule proposal first.');
    await db.execute('INSERT INTO loan_proposals (borrowing_id, proposer_id, kind, proposed_start, proposed_due, previous_due, reason) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [loan.id, request.user.id, kind, kind === 'alternate_pickup' ? start : null, due, loan.due_at, reason]);
    await logLoan(db, loan.id, request.user.id, kind, reason, owner ? loan.borrower_id : loan.owner_id);
  });
  response.sendStatus(204);
});

router.patch('/borrowings/:id/proposals/:proposalId', async (request, response) => {
  const accepted = request.body?.accept === true;
  requireRule(typeof request.body?.accept === 'boolean', 400, 'Choose accept or decline.');
  await changeLoanTransaction(request, async (db, loan) => {
    const [[proposal]] = await db.execute("SELECT * FROM loan_proposals WHERE id = ? AND borrowing_id = ? AND status = 'pending'", [request.params.proposalId, loan.id]);
    requireRule(proposal && proposal.proposer_id !== request.user.id, 404, 'Open proposal not found.');
    const alternate = proposal.kind === 'alternate_pickup';
    requireRule(loan.status === (alternate ? 'pending' : 'borrowed'), 409, 'This loan can no longer be changed.');
    if (accepted) {
      const due = new Date(proposal.proposed_due);
      const start = new Date(proposal.proposed_start || loan.requested_start_at);
      requireRule(due > new Date(), 409, 'The proposed return date has passed.');
      validateDuration(loan.max_hours, start, due);
      if (alternate) requireRule(start > new Date() && loan.item_status === 'available' && !loan.restricted_at, 409, 'The proposed pickup or equipment is unavailable.');
      await db.execute('UPDATE borrowings SET due_at = ?, requested_start_at = ?, status = ?, approved_at = IF(?, UTC_TIMESTAMP(), approved_at) WHERE id = ?',
        [due, start, alternate ? 'approved' : loan.status, alternate, loan.id]);
      if (alternate) await db.execute("UPDATE items SET status = 'reserved' WHERE id = ?", [loan.item_id]);
    }
    await db.execute('UPDATE loan_proposals SET status = ?, decided_at = UTC_TIMESTAMP() WHERE id = ?',
      [accepted ? 'accepted' : 'declined', proposal.id]);
    await logLoan(db, loan.id, request.user.id, accepted ? 'proposal_accepted' : 'proposal_declined', proposal.reason, proposal.proposer_id);
  });
  response.sendStatus(204);
});

router.post('/borrowings/:id/incidents', async (request, response) => {
  const { kind } = request.body || {};
  const description = text(request.body?.description, 500);
  requireRule(['lost','damaged'].includes(kind) && description, 400, 'Choose an incident type and describe what happened.');
  const incidentId = await changeLoanTransaction(request, async (db, loan) => {
    requireRule(['borrowed','return_requested'].includes(loan.status), 409, 'Report an incident on an active loan.');
    const [insert] = await db.execute('INSERT INTO loan_incidents (borrowing_id, reporter_id, kind, description) VALUES (?, ?, ?, ?)',
      [loan.id, request.user.id, kind, description]);
    await logLoan(db, loan.id, request.user.id, 'incident', kind + ': ' + description, request.user.id === loan.owner_id ? loan.borrower_id : loan.owner_id);
    return insert.insertId;
  });
  response.status(201).json({ id: incidentId });
});

router.patch('/borrowings/:id/incidents/:incidentId', async (request, response) => {
  const resolution = text(request.body?.resolution, 500);
  requireRule(resolution, 400, 'Describe the resolution.');
  await changeLoanTransaction(request, async (db, loan) => {
    requireRule(request.user.id === loan.owner_id, 403, 'Only the equipment owner can resolve an incident.');
    const [info] = await db.execute('UPDATE loan_incidents SET resolved_at = UTC_TIMESTAMP(), resolution = ? WHERE id = ? AND borrowing_id = ? AND resolved_at IS NULL',
      [resolution, request.params.incidentId, loan.id]);
    requireRule(info.affectedRows, 404, 'Open incident not found.');
    await logLoan(db, loan.id, request.user.id, 'incident_resolved', resolution, loan.borrower_id);
  });
  response.sendStatus(204);
});

router.put('/borrowings/:id/incidents/:incidentId/:kind', rawMedia, async (request, response) => {
  const { kind, incidentId } = request.params;
  requireRule(['photo','audio'].includes(kind), 404, 'Unknown media type.');
  await storeMedia(request, kind === 'photo' ? photoTypes : audioTypes, filename => changeLoanTransaction(request, async (db, loan) => {
    const column = kind === 'photo' ? 'photo_path' : 'audio_path';
    const [result] = await db.execute('UPDATE loan_incidents SET ' + column + ' = ? WHERE id = ? AND borrowing_id = ? AND reporter_id = ? AND resolved_at IS NULL',
      [filename, incidentId, loan.id, request.user.id]);
    requireRule(result.affectedRows, 404, 'Open incident not found.');
  }));
  response.sendStatus(204);
});

router.get('/borrowings/:id/incidents/:incidentId/:kind', async (request, response) => {
  const loan = await loanFor(pool, request.params.id, request.user.id);
  const [[incident]] = await pool.execute('SELECT photo_path, audio_path FROM loan_incidents WHERE id = ? AND borrowing_id = ?', [request.params.incidentId, loan.id]);
  sendMedia(response, request.params.kind === 'photo' ? incident?.photo_path : request.params.kind === 'audio' ? incident?.audio_path : null);
});

router.post('/borrowings/:id/checkins', async (request, response) => {
  const id = await changeLoanTransaction(request, async (db, loan) => {
    requireRule(request.user.id === loan.owner_id && loan.status === 'borrowed', 403, 'Only the owner can request an update on a borrowed item.');
    const [[recent]] = await db.execute('SELECT status, sent_at > UTC_TIMESTAMP() - INTERVAL 1 HOUR AS recent FROM loan_checkins WHERE borrowing_id = ? ORDER BY id DESC LIMIT 1', [loan.id]);
    requireRule(recent?.status !== 'pending', 409, 'An update is already awaiting a response.');
    requireRule(!recent?.recent, 429, 'Wait one hour between item update requests.');
    const [result] = await db.execute('INSERT INTO loan_checkins (borrowing_id, requester_id) VALUES (?, ?)', [loan.id, request.user.id]);
    await logLoan(db, loan.id, request.user.id, 'checkin_requested', 'Confirm possession, condition and expected return. Attach a photo or optional audio if available.', loan.borrower_id);
    return result.insertId;
  });
  response.status(201).json({ id });
});

router.patch('/borrowings/:id/checkins/:checkinId', async (request, response) => {
  await changeLoanTransaction(request, async (db, loan) => {
    const [[entry]] = await db.execute('SELECT * FROM loan_checkins WHERE borrowing_id = ? AND id = ? AND status = "pending"', [loan.id, request.params.checkinId]);
    requireRule(entry, 409, 'This update request is already closed.');
    if (request.body?.cancel === true) {
      requireRule(request.user.id === loan.owner_id, 403, 'Only the owner can cancel the request.');
      await db.execute('UPDATE loan_checkins SET status = "cancelled" WHERE id = ?', [entry.id]);
      await logLoan(db, loan.id, request.user.id, 'checkin_cancelled', null, loan.borrower_id);
      return;
    }
    requireRule(request.user.id === loan.borrower_id && ['borrowed','return_requested'].includes(loan.status), 403, 'Only the current borrower can respond.');
    const condition = request.body?.condition;
    const explanation = text(request.body?.explanation, 500);
    const estimated = request.body?.estimated_return ? new Date(request.body.estimated_return) : null;
    requireRule(['good','damaged','lost','ready','need_time'].includes(condition), 400, 'Choose the current condition.');
    requireRule(!['damaged','lost','need_time'].includes(condition) || explanation, 400, 'Explain what happened or why you need more time.');
    requireRule((estimated && +estimated > Date.now()) || (!estimated && !['ready','need_time'].includes(condition)), 400, 'Enter a future estimated return time.');
    await db.execute('UPDATE loan_checkins SET status = "responded", condition_update = ?, explanation = ?, estimated_return = ?, responded_at = UTC_TIMESTAMP() WHERE id = ?', [condition, explanation, estimated, entry.id]);
    await logLoan(db, loan.id, request.user.id, 'checkin_responded', explanation || condition, loan.owner_id);
  });
  response.sendStatus(204);
});

router.put('/borrowings/:id/checkins/:checkinId/:kind', rawMedia, async (request, response) => {
  const { kind, checkinId } = request.params;
  requireRule(['photo','audio'].includes(kind), 404, 'Unknown media type.');
  let previous;
  await storeMedia(request, kind === 'photo' ? photoTypes : audioTypes, filename => changeLoanTransaction(request, async (db, loan) => {
    requireRule(request.user.id === loan.borrower_id && ['borrowed','return_requested'].includes(loan.status), 403, 'Only the current borrower can add evidence.');
    const [[entry]] = await db.execute('SELECT photo_path, audio_path FROM loan_checkins WHERE id = ? AND borrowing_id = ? AND status = "pending"', [checkinId, loan.id]);
    requireRule(entry, 409, 'This update request is already closed.');
    const column = kind === 'photo' ? 'photo_path' : 'audio_path';
    previous = entry[column];
    await db.execute('UPDATE loan_checkins SET ' + column + ' = ? WHERE id = ?', [filename, checkinId]);
  }));
  if (previous) await unlink(join(uploadDirectory, previous)).catch(() => {});
  response.sendStatus(204);
});

router.get('/borrowings/:id/checkins/:checkinId/:kind', async (request, response) => {
  const loan = await loanFor(pool, request.params.id, request.user.id);
  const [[entry]] = await pool.execute('SELECT photo_path, audio_path FROM loan_checkins WHERE id = ? AND borrowing_id = ? AND status = "responded"', [request.params.checkinId, loan.id]);
  sendMedia(response, request.params.kind === 'photo' ? entry?.photo_path : request.params.kind === 'audio' ? entry?.audio_path : null);
});


module.exports = router;
