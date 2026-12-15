-- Interactive password login is reserved for managers. Scanner sessions are
-- created internally for one operation and continue to use employee permissions.
DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role != 'manager');
