-- A draft owns its imports and items. Starting it keeps their original IDs.
ALTER TABLE shifts ADD COLUMN auto_close_at TEXT;
ALTER TABLE shifts ADD COLUMN opened_by INTEGER;
UPDATE shifts SET auto_close_at =
  (CASE WHEN correction=1 THEN date('now','+3 hours') ELSE work_date END) || 'T20:59:00.000Z'
  WHERE status='open';
CREATE UNIQUE INDEX one_shift_draft ON shifts(status) WHERE status='draft';

-- Existing accounts created by the permissions form may contain an explicit
-- copy of the old default. Leave all customised permission sets intact.
UPDATE users SET permissions_json=json_insert(permissions_json,'$[#]','start_shift')
 WHERE role='barcode_manager' AND permissions_json='["import","move_supply","delete_supply","assign_department"]';

DROP TRIGGER guard_item_insert;
DROP TRIGGER guard_item_update;
DROP TRIGGER guard_item_delete;
CREATE TRIGGER guard_import_insert BEFORE INSERT ON imports
BEGIN
 SELECT RAISE(ABORT,'kontur_shift_closed') WHERE NOT EXISTS(
   SELECT 1 FROM shifts WHERE id=NEW.shift_id AND
   (status='draft' OR (status='open' AND auto_close_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))));
END;
CREATE TRIGGER guard_item_insert BEFORE INSERT ON items
BEGIN
 SELECT RAISE(ABORT,'kontur_shift_closed') WHERE NOT EXISTS(SELECT 1 FROM shifts WHERE id=NEW.shift_id AND status IN ('draft','open'));
 SELECT RAISE(ABORT,'kontur_duplicate') WHERE EXISTS(SELECT 1 FROM items WHERE shift_id=NEW.shift_id AND shipment=NEW.shipment);
END;
CREATE TRIGGER guard_item_update BEFORE UPDATE OF shipment,shift_id,expected,department ON items
BEGIN
 SELECT RAISE(ABORT,'kontur_shift_closed') WHERE NOT EXISTS(SELECT 1 FROM shifts WHERE id=NEW.shift_id AND status IN ('draft','open'));
 SELECT RAISE(ABORT,'kontur_duplicate') WHERE EXISTS(SELECT 1 FROM items WHERE shift_id=NEW.shift_id AND shipment=NEW.shipment AND id<>NEW.id);
 SELECT RAISE(ABORT,'kontur_already_packed') WHERE (NEW.shipment<>OLD.shipment AND OLD.packed>0) OR NEW.expected<OLD.packed+(SELECT COUNT(*) FROM debt_settlements WHERE item_id=OLD.id);
END;
CREATE TRIGGER guard_item_delete BEFORE DELETE ON items
BEGIN
 SELECT RAISE(ABORT,'kontur_already_packed') WHERE OLD.packed>0 OR EXISTS(SELECT 1 FROM debt_settlements WHERE item_id=OLD.id);
 SELECT RAISE(ABORT,'kontur_shift_closed') WHERE NOT EXISTS(SELECT 1 FROM shifts WHERE id=OLD.shift_id AND status IN ('draft','open'));
END;
