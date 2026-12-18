-- A binding is temporary, valid only during the shift where the QR was read.
-- Previous versions kept only the calendar date, so don't inherit old bindings.
DELETE FROM scanner_bindings;
CREATE TRIGGER release_shift_scanners AFTER UPDATE OF status ON shifts
WHEN OLD.status='open' AND NEW.status<>'open'
BEGIN
 DELETE FROM scanner_bindings;
END;
CREATE TRIGGER release_employee_scanners AFTER UPDATE OF active,role,permissions_json ON users
WHEN NEW.active<>1 OR NEW.role<>'employee' OR
 (NEW.permissions_json IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM json_each(CASE WHEN json_valid(NEW.permissions_json) THEN NEW.permissions_json ELSE '[]' END)
      WHERE value='scan'))
BEGIN
 DELETE FROM scanner_bindings WHERE user_id=NEW.id;
END;
